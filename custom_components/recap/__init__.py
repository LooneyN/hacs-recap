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
from homeassistant.core import Event, EventStateChangedData, HomeAssistant, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.typing import ConfigType
from homeassistant.util import dt as dt_util

from . import websocket
from .const import (
    CONF_ENTITY_ID,
    CONF_MODE,
    CONF_TRACKED,
    DEFAULT_MODE,
    DOMAIN,
    MODE_COUNT,
    MODE_SESSIONS,
    RAW_ONLY_MODES,
    PANEL_COMPONENT,
    PANEL_ICON,
    PANEL_TITLE,
    PANEL_URL,
    STATIC_URL,
)
from .importer import async_import_history
from .store import RecapStore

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
    modes = {t[CONF_ENTITY_ID]: t.get(CONF_MODE, DEFAULT_MODE) for t in tracked}

    @callback
    def _record(entity_id: str, raw: str | None) -> None:
        day_key = dt_util.now().date().isoformat()
        if modes[entity_id] == MODE_SESSIONS:
            return  # sessions are recorded when they end, see _state_changed
        if modes[entity_id] == MODE_COUNT:
            # Count every state change; the actual value does not matter.
            store.record(entity_id, day_key, 1.0)
            return
        value = _to_float(raw)
        if value is not None:
            store.record(entity_id, day_key, value)

    @callback
    def _state_changed(event: Event[EventStateChangedData]) -> None:
        new_state = event.data["new_state"]
        old_state = event.data["old_state"]
        if new_state is None:
            return
        if old_state is not None and old_state.state == new_state.state:
            return  # attribute-only change
        entity_id = event.data["entity_id"]
        if modes[entity_id] == MODE_SESSIONS:
            # A session ends when the entity leaves "on"; it started when it got there.
            if old_state is not None and old_state.state == "on":
                minutes = (new_state.last_changed - old_state.last_changed).total_seconds() / 60
                day_key = dt_util.as_local(old_state.last_changed).date().isoformat()
                store.record(entity_id, day_key, round(minutes, 1))
            return
        _record(entity_id, new_state.state)

    if modes:
        # Take the current value once so a day is never empty after a restart.
        for entity_id, mode in modes.items():
            state = hass.states.get(entity_id)
            if state is not None and mode not in RAW_ONLY_MODES:
                _record(entity_id, state.state)
        entry.async_on_unload(
            async_track_state_change_event(hass, list(modes), _state_changed)
        )

    async def _import_missing() -> None:
        for entity_id, mode in modes.items():
            if entity_id in store.imported:
                continue
            try:
                days = await async_import_history(hass, entity_id, mode)
            except Exception:  # noqa: BLE001 - never break setup over an import
                _LOGGER.exception("History import failed for %s", entity_id)
                continue
            added = store.merge_import(entity_id, days)
            _LOGGER.info("Recap imported %s past days for %s", added, entity_id)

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
