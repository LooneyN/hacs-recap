# Recap

> [!IMPORTANT]
> **Personal project.** I built Recap for my own Home Assistant setup and my own sensors. It was not designed with other users in mind: there is no support, no guarantee that updates stay compatible, and features change whenever I need something different. You're welcome to look around or fork it, but use it at your own risk.

> [!NOTE]
> **Disclaimer:** This integration was created 100% with Claude (Anthropic's AI assistant), including the design and all code. Commits made with Claude's help say so in a `Co-Authored-By` line.

A lightweight Home Assistant integration that keeps long-term daily values of the sensors I pick and shows them in its own sidebar panel, in a Cyberpunk look, with monthly and yearly recaps in the style of Spotify Wrapped, milestones and a level system.

![Overview](docs/overview.png)

*Screenshots use made-up demo data.*

## What it does

- Stores one small aggregate per tracker and day in its own file (`.storage/recap.data`), independent of the recorder's purge window. Past values are imported once from the recorder (long-term statistics where available, otherwise raw history).
- Creates no automations, helpers or entities.
- Own sidebar panel with a Dashboard and a Milestones tab: tiles, detail views (bars, line, heatmap), weekday and month patterns, top lists, a month heatmap and a hall of records.
- Colour bands per tracker (red / yellow / green), also for "lower is better" values such as screen time.
- Milestones: totals, new records and green-day streaks.
- Level and XP: +10 XP per tracker and day with data, +30 for a green day, +10 for a yellow one, +100 per milestone. Raw amounts give no XP.
- Recap story per month or year: one card per tracker, your weekly rhythm, unlocked milestones, level-ups and a debrief.

![Recap story](docs/recap.png)

![Detail view](docs/detail.png)

![Milestones](docs/milestones.png)

## Trackers

Trackers are set up in the UI: **Settings → Devices & services → Recap → Configure**.

| Daily value | Use for |
|---|---|
| Highest value of the day | daily counters that reset at midnight (steps) |
| Last value of the day | values set once per day (hours slept) |
| Mean of the day | fluctuating values |
| Growth during the day | counters that only go up (odometer, play count) |
| Number of state changes | events |
| Sessions | periods in matching states, counted (an `input_boolean`) |
| Time | hours per day in matching states (a game process in the foreground) |

Per tracker you can also set:

- **Monthly value:** sum of the days or average per tracked day.
- **Attribute:** read an attribute instead of the state (e.g. `play_count`).
- **Unit** and **recap phrase** ("You slept", "You played").
- **States to match** for sessions and time, with `*` wildcards (e.g. `larp, vodka, *gimzzy*`).
- **Labels** for top lists (e.g. `larp=GTA VI, javaw=Minecraft`).
- **Group:** trackers with the same group name are shown as one (e.g. two game sources as "Gaming").
- **Colour band** limits and **lower is better**.

## Installation

Settings → Marketplace → Custom repositories → add this repo as *Integration* → install → restart → add the integration **Recap**.
