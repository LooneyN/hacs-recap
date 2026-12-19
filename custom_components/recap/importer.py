"""One-time import of past values from the recorder."""

from __future__ import annotations

from datetime import timedelta
from functools import partial
import logging
from typing import Any

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from .const import MODE_COUNT, MODE_SESSIONS, MODE_TIME, RAW_ONLY_MODES, state_matches
from .store import update_day

_LOGGER = logging.getLogger(__name__)

# How far back the long-term statistics are read.
STATISTICS_LOOKBACK = timedelta(days=3650)
# Raw states are only kept for the recorder's purge window (10 days by default);
# reading a bit more does no harm.
HISTORY_LOOKBACK = timedelta(days=30)


def _to_float(value: Any) -> float | None:
    if value in (None, STATE_UNAVAILABLE, STATE_UNKNOWN, ""):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _day_key(start: Any) -> str:
    if isinstance(start, (int, float)):
        start = dt_util.utc_from_timestamp(start)
    return dt_util.as_local(start).date().isoformat()


def days_from_statistics(rows: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """Build day aggregates from hourly long-term statistics rows."""
    days: dict[str, dict[str, Any]] = {}
    for row in rows:
        value = _to_float(row.get("state"))
        if value is None:
            value = _to_float(row.get("mean"))
        if value is None:
            continue
        key = _day_key(row["start"])
        day = update_day(days.get(key), value)
        hi, lo = _to_float(row.get("max")), _to_float(row.get("min"))
        if hi is not None:
            day["mx"] = max(day["mx"], hi)
        if lo is not None:
            day["mn"] = min(day["mn"], lo)
        days[key] = day
    return days


def split_by_day(start: Any, end: Any) -> list[tuple[str, float]]:
    """Minutes between start and end, cut at local midnights: [(day, minutes)]."""
    out = []
    cur = dt_util.as_local(start)
    end = dt_util.as_local(end)
    while cur < end:
        midnight = dt_util.start_of_local_day(cur.date() + timedelta(days=1))
        stop = min(end, midnight)
        out.append((cur.date().isoformat(), (stop - cur).total_seconds() / 60))
        cur = stop
    return out


def days_from_states(
    states: list[Any], mode: str, attribute: str | None = None, match: list[str] | None = None
) -> dict[str, dict[str, Any]]:
    """Build day aggregates from raw state changes (or one attribute of them)."""
    days: dict[str, dict[str, Any]] = {}

    def val(state: Any) -> Any:
        return state.attributes.get(attribute) if attribute else state.state

    if mode in (MODE_SESSIONS, MODE_TIME):
        # Periods while the value matches. Sessions: one sample per period, on its
        # start day. Time: the minutes, split at midnight. A period still running
        # at the end is left to live tracking.
        patterns = match or ["on"]
        start = None
        for state in states:
            inside = state_matches(val(state), patterns)
            if inside and start is None:
                start = state.last_changed
            elif not inside and start is not None:
                if mode == MODE_SESSIONS:
                    minutes = (state.last_changed - start).total_seconds() / 60
                    key = dt_util.as_local(start).date().isoformat()
                    days[key] = update_day(days.get(key), round(minutes, 1))
                else:
                    for key, minutes in split_by_day(start, state.last_changed):
                        days[key] = update_day(days.get(key), round(minutes, 2))
                start = None
        return days
    previous = object()
    for state in states:
        current = val(state)
        if current == previous:
            continue
        previous = current
        if mode == MODE_COUNT:
            if current in (None, STATE_UNAVAILABLE, STATE_UNKNOWN):
                continue
            value = 1.0
        else:
            value = _to_float(current)
            if value is None:
                continue
        key = dt_util.as_local(state.last_changed).date().isoformat()
        days[key] = update_day(days.get(key), value)
    return days


async def async_import_history(
    hass: HomeAssistant,
    entity_id: str,
    mode: str,
    attribute: str | None = None,
    match: list[str] | None = None,
) -> dict[str, dict[str, Any]]:
    """Return day aggregates for everything the recorder still knows.

    Long-term statistics (hourly, kept forever) cover the past; raw history
    (more exact) wins for the days it still holds. Count and sessions modes
    only use raw history, as statistics do not record state changes.
    """
    from homeassistant.components.recorder import get_instance, history, statistics

    instance = get_instance(hass)
    now = dt_util.utcnow()
    days: dict[str, dict[str, Any]] = {}

    # Statistics only cover the state itself, not attributes.
    if mode not in RAW_ONLY_MODES and not attribute:
        stats = await instance.async_add_executor_job(
            statistics.statistics_during_period,
            hass,
            now - STATISTICS_LOOKBACK,
            None,
            {entity_id},
            "hour",
            None,
            {"state", "mean", "min", "max"},
        )
        days.update(days_from_statistics(stats.get(entity_id, [])))

    if attribute:
        # Attribute-only updates are not state changes, so read every recorded row.
        states = await instance.async_add_executor_job(
            partial(
                history.get_significant_states,
                hass,
                now - HISTORY_LOOKBACK,
                now,
                [entity_id],
                significant_changes_only=False,
                minimal_response=False,
                no_attributes=False,
                include_start_time_state=False,
            )
        )
    else:
        states = await instance.async_add_executor_job(
            partial(
                history.state_changes_during_period,
                hass,
                now - HISTORY_LOOKBACK,
                now,
                entity_id,
                no_attributes=True,
                include_start_time_state=False,
            )
        )
    days.update(days_from_states(states.get(entity_id, []), mode, attribute, match))

    _LOGGER.debug("Imported %s days for %s", len(days), entity_id)
    return days
