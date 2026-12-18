"""Lightweight persistent storage for daily aggregates."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .const import SAVE_DELAY, STORAGE_KEY, STORAGE_VERSION


def update_day(day: dict[str, Any] | None, value: float) -> dict[str, Any]:
    """Fold one sample into the aggregate of a day.

    Keys: f=first, l=last, mn=min, mx=max, s=sum of samples, n=number of samples.
    """
    if not day:
        return {"f": value, "l": value, "mn": value, "mx": value, "s": value, "n": 1}
    day["l"] = value
    day["mn"] = min(day["mn"], value)
    day["mx"] = max(day["mx"], value)
    day["s"] = day["s"] + value
    day["n"] = day["n"] + 1
    return day


class RecapStore:
    """Holds {entity_id: {"YYYY-MM-DD": aggregate}} and persists it."""

    def __init__(self, hass: HomeAssistant) -> None:
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self.days: dict[str, dict[str, dict[str, Any]]] = {}

    async def async_load(self) -> None:
        data = await self._store.async_load()
        if data:
            self.days = data.get("days", {})

    def record(self, entity_id: str, day_key: str, value: float) -> None:
        per_entity = self.days.setdefault(entity_id, {})
        per_entity[day_key] = update_day(per_entity.get(day_key), value)
        self._store.async_delay_save(self._data_to_save, SAVE_DELAY)

    def _data_to_save(self) -> dict[str, Any]:
        return {"days": self.days}

    async def async_save_now(self) -> None:
        await self._store.async_save(self._data_to_save())
