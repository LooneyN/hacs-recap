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


def add_label(day: dict[str, Any], label: str | None, value: float) -> dict[str, Any]:
    """Also keep the value per label (key b), e.g. minutes per game."""
    if label:
        b = day.setdefault("b", {})
        b[label] = round(b.get(label, 0) + value, 2)
    return day


class RecapStore:
    """Holds {entity_id: {"YYYY-MM-DD": aggregate}} and persists it."""

    def __init__(self, hass: HomeAssistant) -> None:
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self.days: dict[str, dict[str, dict[str, Any]]] = {}
        self.imported: set[str] = set()

    async def async_load(self) -> None:
        data = await self._store.async_load()
        if data:
            self.days = data.get("days", {})
            self.imported = set(data.get("imported", []))

    def record(self, entity_id: str, day_key: str, value: float, label: str | None = None) -> None:
        per_entity = self.days.setdefault(entity_id, {})
        per_entity[day_key] = add_label(update_day(per_entity.get(day_key), value), label, value)
        self._store.async_delay_save(self._data_to_save, SAVE_DELAY)

    def merge_import(self, entity_id: str, days: dict[str, dict[str, Any]]) -> int:
        """Add imported days; days already stored are never overwritten."""
        per_entity = self.days.setdefault(entity_id, {})
        added = 0
        for key, agg in days.items():
            if key not in per_entity:
                per_entity[key] = agg
                added += 1
        self.imported.add(entity_id)
        self._store.async_delay_save(self._data_to_save, SAVE_DELAY)
        return added

    def reset_for_reimport(self, entity_id: str, keep_day: str) -> None:
        """Drop all stored days except keep_day and mark the entity for import."""
        per_entity = self.days.get(entity_id, {})
        self.days[entity_id] = {k: v for k, v in per_entity.items() if k == keep_day}
        self.imported.discard(entity_id)
        self._store.async_delay_save(self._data_to_save, SAVE_DELAY)

    def _data_to_save(self) -> dict[str, Any]:
        return {"days": self.days, "imported": sorted(self.imported)}

    async def async_save_now(self) -> None:
        await self._store.async_save(self._data_to_save())
