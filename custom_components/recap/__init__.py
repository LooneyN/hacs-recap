"""Recap: long-term daily statistics and recaps for selected sensors."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from homeassistant.components import panel_custom
from homeassistant.components.frontend import async_remove_panel
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EVENT_HOMEASSISTANT_STOP, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import Event, EventStateChangedData, HomeAssistant, State, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.typing import ConfigType
from homeassistant.util import dt as dt_util

from . import websocket
from .const import (
    CONF_ATTRIBUTE,
    CONF_ENTITY_ID,
    CONF_MODE,
    CONF_LABELS,
    CONF_STATES,
    CONF_TRACKED,
    DEFAULT_MODE,
    DOMAIN,
    MODE_COUNT,
    MODE_MAX,
    MODE_SESSIONS,
    PERIOD_MODES,
    RAW_ONLY_MODES,
    PANEL_COMPONENT,
    PANEL_ICON,
    PANEL_TITLE,
    PANEL_URL,
    STATIC_URL,
    label_for,
    parse_labels,
    parse_states,
    state_matches,
    tracker_key,
)
from .importer import async_import_history, split_by_day
from .store import RecapStore, day_for_value

_LOGGER = logging.getLogger(__name__)

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

_STATIC_KEY = f"{DOMAIN}_static_registered"


def _to_float(value: str | None) -> float | None:
    if value in (None, STATE_UNAVAILABLE, STATE_UNKNOWN, ""):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    websocket.async_register(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    store = RecapStore(hass)
    await store.async_load()
    hass.data[DOMAIN] = {"entry": entry, "store": store}

    tracked: list[dict[str, Any]] = entry.options.get(CONF_TRACKED, [])
    trackers = [
        {
            "key": tracker_key(t),
            "entity_id": t[CONF_ENTITY_ID],
            "attribute": (t.get(CONF_ATTRIBUTE) or "").strip() or None,
            "mode": t.get(CONF_MODE, DEFAULT_MODE),
            "match": parse_states(t.get(CONF_STATES)),
            "labels": parse_labels(t.get(CONF_LABELS)),
        }
        for t in tracked
    ]
    by_entity: dict[str, list[dict[str, Any]]] = {}
    for t in trackers:
        by_entity.setdefault(t["entity_id"], []).append(t)

    def _source(t: dict[str, Any], state: State | None) -> Any:
        if state is None:
            return None
        return state.attributes.get(t["attribute"]) if t["attribute"] else state.state

    @callback
    def _record(t: dict[str, Any], raw: Any) -> None:
        day_key = dt_util.now().date().isoformat()
        if t["mode"] in PERIOD_MODES:
            return  # periods are recorded when they end, see _state_changed
        if t["mode"] == MODE_COUNT:
            # Count every change; the actual value does not matter.
            store.record(t["key"], day_key, 1.0)
            return
        value = _to_float(raw)
        if value is None:
            return
        if t["mode"] == MODE_MAX:
            # A daily counter that has not reset yet still belongs to yesterday.
            day_key = day_for_value(store.days.get(t["key"], {}), dt_util.now(), value)
        store.record(t["key"], day_key, value)

    @callback
    def _state_changed(event: Event[EventStateChangedData]) -> None:
        new_state = event.data["new_state"]
        old_state = event.data["old_state"]
        if new_state is None:
            return
        for t in by_entity.get(event.data["entity_id"], []):
            new_val, old_val = _source(t, new_state), _source(t, old_state)
            if old_state is not None and new_val == old_val:
                continue  # nothing this tracker reads has changed
            if t["mode"] in PERIOD_MODES:
                # A period ends when the value stops matching (or changes to another
                # matching one); it started when the old value was set.
                if old_state is not None and state_matches(old_val, t["match"]):
                    if t["attribute"]:  # attribute-only updates keep last_changed
                        start, end = old_state.last_updated, new_state.last_updated
                    else:
                        start, end = old_state.last_changed, new_state.last_changed
                    label = label_for(old_val, t["labels"]) if t["match"] != ["on"] else None
                    if t["mode"] == MODE_SESSIONS:
                        minutes = round((end - start).total_seconds() / 60, 1)
                        day_key = dt_util.as_local(start).date().isoformat()
                        store.record(t["key"], day_key, minutes, label)
                    else:
                        for day_key, minutes in split_by_day(start, end):
                            store.record(t["key"], day_key, round(minutes, 2), label)
                continue
            _record(t, new_val)

    if trackers:
        # Take the current value once so a day is never empty after a restart.
        for t in trackers:
            state = hass.states.get(t["entity_id"])
            if state is not None and t["mode"] not in RAW_ONLY_MODES:
                _record(t, _source(t, state))
        entry.async_on_unload(
            async_track_state_change_event(hass, list(by_entity), _state_changed)
        )

    async def _import_missing() -> None:
        for t in trackers:
            if t["key"] in store.imported:
                continue
            try:
                days = await async_import_history(
                    hass, t["entity_id"], t["mode"], t["attribute"], t["match"], t["labels"]
                )
            except Exception:  # noqa: BLE001 - never break setup over an import
                _LOGGER.exception("History import failed for %s", t["key"])
                continue
            added = store.merge_import(t["key"], days)
            _LOGGER.info("Recap imported %s past days for %s", added, t["key"])

    @callback
    def _start_import(_: HomeAssistant) -> None:
        entry.async_create_background_task(
            hass, _import_missing(), f"{DOMAIN}_history_import"
        )

    entry.async_on_unload(async_at_started(hass, _start_import))

    async def _save_on_stop(_: Event) -> None:
        await store.async_save_now()

    entry.async_on_unload(
        hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, _save_on_stop)
    )
    entry.async_on_unload(entry.add_update_listener(_async_reload))

    await _async_register_panel(hass)
    return True


async def _async_register_panel(hass: HomeAssistant) -> None:
    if not hass.data.get(_STATIC_KEY):
        await hass.http.async_register_static_paths(
            [
                StaticPathConfig(
                    STATIC_URL, str(Path(__file__).parent / "frontend"), cache_headers=False
                )
            ]
        )
        hass.data[_STATIC_KEY] = True

    await panel_custom.async_register_panel(
        hass,
        webcomponent_name=PANEL_COMPONENT,
        frontend_url_path=PANEL_URL,
        sidebar_title=PANEL_TITLE,
        sidebar_icon=PANEL_ICON,
        module_url=f"{STATIC_URL}/recap-panel.js",
        require_admin=False,
        embed_iframe=False,
    )


async def _async_reload(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    runtime = hass.data.pop(DOMAIN, None)
    if runtime:
        await runtime["store"].async_save_now()
    async_remove_panel(hass, PANEL_URL)
    return True
