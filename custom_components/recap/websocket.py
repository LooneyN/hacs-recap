"""Websocket API used by the Recap panel."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback

from .const import (
    CONF_ATTRIBUTE,
    CONF_GROUP,
    CONF_LABELS,
    CONF_PHRASE,
    CONF_UNIT,
    CONF_BAND_HIGH,
    CONF_BAND_LOW,
    CONF_LOWER_BETTER,
    CONF_ENTITY_ID,
    CONF_MODE,
    CONF_MONTH_AGG,
    CONF_NAME,
    CONF_TRACKED,
    DEFAULT_MODE,
    DEFAULT_MONTH_AGG,
    DOMAIN,
    MODE_TIME,
    tracker_key,
)


@callback
def async_register(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, ws_get_data)


@websocket_api.websocket_command({vol.Required("type"): "recap/get_data"})
@callback
def ws_get_data(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return tracked sensors and all stored daily aggregates."""
    runtime = hass.data.get(DOMAIN)
    if not runtime:
        connection.send_result(msg["id"], {"tracked": [], "days": {}})
        return

    tracked = []
    for item in runtime["entry"].options.get(CONF_TRACKED, []):
        entity_id = item[CONF_ENTITY_ID]
        attribute = item.get(CONF_ATTRIBUTE)
        state = hass.states.get(entity_id)
        attrs = state.attributes if state else {}
        tracked.append(
            {
                "key": tracker_key(item),
                "phrase": item.get(CONF_PHRASE) or "",
                "entity_id": entity_id,
                "attribute": attribute,
                "name": item.get(CONF_NAME) or attrs.get("friendly_name") or entity_id,
                "unit": item.get(CONF_UNIT)
                or ("h" if item.get(CONF_MODE) == MODE_TIME else "" if attribute else attrs.get("unit_of_measurement", "")),
                "mode": item.get(CONF_MODE, DEFAULT_MODE),
                "month_agg": item.get(CONF_MONTH_AGG, DEFAULT_MONTH_AGG),
                "band_low": item.get(CONF_BAND_LOW),
                "band_high": item.get(CONF_BAND_HIGH),
                "lower_is_better": item.get(CONF_LOWER_BETTER, False),
                "group": (item.get(CONF_GROUP) or "").strip(),
                "labelled": bool(item.get(CONF_LABELS)),
            }
        )

    connection.send_result(
        msg["id"], {"tracked": tracked, "days": runtime["store"].days}
    )
