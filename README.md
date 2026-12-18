# Recap

A private, lightweight Home Assistant integration that keeps long-term daily values of the sensors I choose and shows them in its own sidebar panel — as the base for monthly and yearly recaps.

- Stores one small aggregate per sensor per day in its own storage file (`.storage/recap.data`), independent of the recorder's purge window.
- Creates no automations, helpers or entities.
- Sensors are picked in the UI: **Settings → Devices & services → Recap → Configure**.

## Daily value modes

| Mode | Use for |
|---|---|
| Highest value of the day | daily counters that reset at midnight (steps) |
| Last value of the day | values set once per day (hours slept) |
| Mean of the day | fluctuating values |
| Number of state changes | events (sessions) |

Per sensor you also choose whether a month is the **sum** of its days or the **average** per tracked day.

## Installation

HACS → Custom repositories → add this repo as *Integration* → install → restart Home Assistant → add the integration **Recap**.

---

Built together with Claude (Anthropic).
