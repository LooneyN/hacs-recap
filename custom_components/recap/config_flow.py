"""Config and options flow for Recap."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.core import callback
from homeassistant.util import dt as dt_util
from homeassistant.helpers.selector import (
    BooleanSelector,
    NumberSelector,
    NumberSelectorConfig,
    NumberSelectorMode,
    EntitySelector,
    EntitySelectorConfig,
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
    TextSelector,
)

from .const import (
    CONF_BAND_HIGH,
    CONF_BAND_LOW,
    CONF_EDIT,
    CONF_ENTITY_ID,
    CONF_LOWER_BETTER,
    CONF_MODE,
    CONF_MONTH_AGG,
    CONF_NAME,
    CONF_REIMPORT,
    CONF_REMOVE,
    CONF_TRACKED,
    DEFAULT_MODE,
    DEFAULT_MONTH_AGG,
    DOMAIN,
    MODE_COUNT,
    MODES,
    MONTH_AGGS,
)

_TRACKABLE_DOMAINS = ["sensor", "input_number", "number", "counter", "input_boolean", "binary_sensor"]


class RecapConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        if user_input is not None:
            return self.async_create_entry(
                title="Recap", data={}, options={CONF_TRACKED: []}
            )
        return self.async_show_form(step_id="user")

    @staticmethod
    @callback
    def async_get_options_flow(config_entry) -> OptionsFlow:
        return RecapOptionsFlow()


class RecapOptionsFlow(OptionsFlow):
    """Add or remove tracked entities."""

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        return self.async_show_menu(
            step_id="init", menu_options=["add", "edit", "remove", "reimport"]
        )

    def _save_tracker(self, entity_id: str, user_input: dict[str, Any]) -> ConfigFlowResult:
        """Insert or replace one tracker, keeping the order of the others."""
        item = {
            CONF_ENTITY_ID: entity_id,
            CONF_NAME: user_input.get(CONF_NAME, "").strip(),
            CONF_MODE: user_input.get(CONF_MODE, DEFAULT_MODE),
            CONF_MONTH_AGG: user_input.get(CONF_MONTH_AGG, DEFAULT_MONTH_AGG),
            CONF_LOWER_BETTER: bool(user_input.get(CONF_LOWER_BETTER, False)),
        }
        for key in (CONF_BAND_LOW, CONF_BAND_HIGH):
            if user_input.get(key) is not None:
                item[key] = float(user_input[key])
        tracked = list(self.config_entry.options.get(CONF_TRACKED, []))
        for i, t in enumerate(tracked):
            if t[CONF_ENTITY_ID] == entity_id:
                tracked[i] = item
                break
        else:
            tracked.append(item)
        return self.async_create_entry(
            data={**self.config_entry.options, CONF_TRACKED: tracked}
        )

    @staticmethod
    def _tracker_fields(current: dict[str, Any]) -> dict[Any, Any]:
        """Form fields shared by add and edit, prefilled with current values."""

        def opt(key: str) -> vol.Optional:
            if current.get(key) is None:
                return vol.Optional(key)
            return vol.Optional(key, description={"suggested_value": current[key]})

        number = NumberSelector(NumberSelectorConfig(mode=NumberSelectorMode.BOX, step="any"))
        return {
            vol.Optional(CONF_NAME, default=current.get(CONF_NAME, "")): TextSelector(),
            vol.Required(CONF_MODE, default=current.get(CONF_MODE, DEFAULT_MODE)): SelectSelector(
                SelectSelectorConfig(
                    options=MODES, mode=SelectSelectorMode.DROPDOWN, translation_key="mode"
                )
            ),
            vol.Required(
                CONF_MONTH_AGG, default=current.get(CONF_MONTH_AGG, DEFAULT_MONTH_AGG)
            ): SelectSelector(
                SelectSelectorConfig(
                    options=MONTH_AGGS, mode=SelectSelectorMode.DROPDOWN, translation_key="month_agg"
                )
            ),
            opt(CONF_BAND_LOW): number,
            opt(CONF_BAND_HIGH): number,
            vol.Optional(
                CONF_LOWER_BETTER, default=bool(current.get(CONF_LOWER_BETTER, False))
            ): BooleanSelector(),
        }

    async def async_step_add(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        if user_input is not None:
            return self._save_tracker(user_input[CONF_ENTITY_ID], user_input)
        schema = vol.Schema(
            {
                vol.Required(CONF_ENTITY_ID): EntitySelector(
                    EntitySelectorConfig(domain=_TRACKABLE_DOMAINS)
                ),
                **self._tracker_fields({}),
            }
        )
        return self.async_show_form(step_id="add", data_schema=schema)

    async def async_step_edit(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Pick the tracker to change."""
        tracked = self.config_entry.options.get(CONF_TRACKED, [])
        if not tracked:
            return self.async_abort(reason="nothing_tracked")
        if user_input is not None:
            self._edit_entity = user_input[CONF_EDIT]
            return await self.async_step_edit_tracker()
        schema = vol.Schema(
            {
                vol.Required(CONF_EDIT): SelectSelector(
                    SelectSelectorConfig(
                        options=[t[CONF_ENTITY_ID] for t in tracked],
                        mode=SelectSelectorMode.LIST,
                    )
                )
            }
        )
        return self.async_show_form(step_id="edit", data_schema=schema)

    async def async_step_edit_tracker(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Change name, modes and colour bands of one tracker."""
        if user_input is not None:
            return self._save_tracker(self._edit_entity, user_input)
        current = next(
            (t for t in self.config_entry.options.get(CONF_TRACKED, []) if t[CONF_ENTITY_ID] == self._edit_entity),
            {},
        )
        return self.async_show_form(
            step_id="edit_tracker",
            data_schema=vol.Schema(self._tracker_fields(current)),
            description_placeholders={"entity_id": self._edit_entity},
        )

    async def async_step_remove(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        tracked = self.config_entry.options.get(CONF_TRACKED, [])
        if not tracked:
            return self.async_abort(reason="nothing_tracked")
        if user_input is not None:
            drop = set(user_input.get(CONF_REMOVE, []))
            kept = [t for t in tracked if t[CONF_ENTITY_ID] not in drop]
            return self.async_create_entry(
                data={**self.config_entry.options, CONF_TRACKED: kept}
            )
        schema = vol.Schema(
            {
                vol.Required(CONF_REMOVE): SelectSelector(
                    SelectSelectorConfig(
                        options=[t[CONF_ENTITY_ID] for t in tracked],
                        multiple=True,
                        mode=SelectSelectorMode.LIST,
                    )
                )
            }
        )
        return self.async_show_form(step_id="remove", data_schema=schema)

    async def async_step_reimport(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Throw away stored past days and import them again from the recorder."""
        tracked = self.config_entry.options.get(CONF_TRACKED, [])
        if not tracked:
            return self.async_abort(reason="nothing_tracked")
        if user_input is not None:
            runtime = self.hass.data.get(DOMAIN)
            if runtime:
                today = dt_util.now().date().isoformat()
                for entity_id in user_input.get(CONF_REIMPORT, []):
                    runtime["store"].reset_for_reimport(entity_id, today)
                await runtime["store"].async_save_now()
            self.hass.config_entries.async_schedule_reload(self.config_entry.entry_id)
            return self.async_create_entry(data=dict(self.config_entry.options))
        schema = vol.Schema(
            {
                vol.Required(CONF_REIMPORT): SelectSelector(
                    SelectSelectorConfig(
                        options=[t[CONF_ENTITY_ID] for t in tracked],
                        multiple=True,
                        mode=SelectSelectorMode.LIST,
                    )
                )
            }
        )
        return self.async_show_form(step_id="reimport", data_schema=schema)
