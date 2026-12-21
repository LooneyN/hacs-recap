# Changelog

## v0.8.2 – 2026-12-21

### Fixed
- "Highest value of the day" trackers whose sensor resets a few hours after midnight (e.g. screen time synced from a phone app): until 06:00, values that have not dropped below the previous day's last value still count for the previous day, as long as the new day has nothing yet. Before, yesterday's total showed up as today's value. Applies to live tracking and history import.
- "Re-import history" now also rebuilds today, so a wrong value for today is corrected too (not for sessions and time trackers, where a running period would be counted twice).

## v0.8.1 – 2026-12-20

### Changed
- Archive heatmap: "All trackers" is replaced by a **Vital score** (still the default). Every tracker with both colour limits counts (e.g. steps, sleep, screen time). Each gives 0–100 points per day, sliding within its band (red 0–33, yellow 33–66, green 66–100; for "lower is better" the other way round). The day's score is the average of the trackers with data that day; below 40 is red, 40–70 yellow, from 70 green. The tooltip shows the score and the values behind it.

## v0.8.0 – 2026-12-20

### Added
- Two views at the top of the panel: **Dashboard** (trackers and archive) and **Milestones**. The Milestones tab shows your level, where your XP came from (tracked days, green and yellow days, milestones), the rank ladder with the XP needed for each rank, all unlocks (newest first) and every next target with its progress. The tab label shows how many milestones you have unlocked.

### Changed
- Tiles of the current period only show today's value. If nothing was logged today yet (e.g. no drive, no movie), the big number shows "–" instead of an older day.

## v0.7.3 – 2026-12-19

### Changed
- Levels need more XP the higher you get (steeper curve), so a year of history no longer lands you near the top rank.
- The yellow "recap is ready" banner sits at the very top of the panel, above the header.
- README: notes that this is a personal project, the Claude disclaimer, all features and modes, and screenshots with demo data.

### Fixed
- No total milestones for averaged trackers (e.g. "2.000 h" of sleep in total).

## v0.7.2 – 2026-12-19

### Added
- Level and XP: a player strip on top of the panel shows level, rank (Street Kid → Punk → Merc → Solo → Netrunner → Fixer → Legend), XP bar, the longest running green streak, the latest unlock and the closest next milestone. XP come from showing up and good days, not from raw amounts: +10 per tracker and day with data, +30 for a green day, +10 for a yellow one, +100 per milestone. Calculated from all stored days, so existing history counts.
- Recap: XP earned in the debrief, plus a level-up card when the period brought a new level.
- Optional "Group" per tracker: trackers with the same group name are shown as one tracker under that name (tiles, detail view, heatmap, milestones and recap). Their days are added up, top lists combined; colour and phrase come from the first tracker of the group. Only trackers with the same daily value and unit are combined. Data stays stored per tracker, so removing the group loses nothing.

### Fixed
- Big words and numbers on recap cards (e.g. "SATURDAYS") are no longer cut in the middle: they stay on one line and shrink to fit the card.
- Hours are shown as h:mm everywhere, also in milestones ("New best day: 14:27 h"), the weekday and month charts, heatmap tooltips, chart legends and the rhythm card.
- Hall of records: "best day" is said once in the heading ("HALL OF RECORDS · BEST DAYS") instead of after every tracker name.
- No top list when a tracker only knows one raw state and has no labels (e.g. "playing" for a media player).

## v0.7.1 – 2026-12-19

### Added
- Top lists: trackers in time or sessions mode with their own "States to match" also store the minutes per matched value (e.g. per game process, or per game name from Steam's `game` attribute). Recap cards show the top 3, the detail view the top 5 of the month.
- Optional "Labels" per tracker to name matched values in those lists, e.g. `larp=GTA VI, vodka=GTA VI, javaw=Minecraft` (values with the same label are added up).

### Fixed
- Trackers that read an attribute now use the time of the attribute update (`last_updated`), not of the last state change, both live and in the import. Before, attribute-only updates could land on the wrong day.
- One entity can now feed several trackers with different "States to match" (e.g. GTA VI and Minecraft both on the active-process sensor). Before, the second one replaced the first. Trackers with states other than "on" get a new storage key (`entity#states`) and import their history again once.

### Changed
- Recap story: all tracker cards share one fixed layout. Phrase, number, extra boxes and "Best day" sit at the same height on every card, so nothing jumps up and down while clicking through.
- Debrief: the Ø mark now sits right after the tracker name instead of after the value.

## v0.7.0 – 2026-12-19

### Added
- New daily mode "Time": hours per day an entity spends in matching states, e.g. a game process in the foreground (`sensor.<pc>_active_process`). Periods running past midnight are split between the days. Imported from the recorder history like sessions.
- "States to match" per tracker for the time and sessions modes: comma-separated, case-insensitive, `*` and `?` as wildcards (e.g. `larp, vodka, *gimzzy*`). Empty means "on", as before.
- More entity types can be tracked: switch, media_player, input_select, select.

### Changed
- Values in hours are shown as h:mm (6:17 h instead of 6,28 h) in tiles, detail view, records, tooltips and the recap.
- Big numbers use Rajdhani instead of the monospace font, so a comma or colon no longer takes the width of a digit; on recap cards the unit sits right after the number.
- The rhythm card says what it means: "FRIDAYS were your strongest days: Ø 5.792 steps over 3 Fridays".

## v0.6.0 – 2026-12-19

The first recap.

### Added
- Recap story, Wrapped style: an intro card, one card per tracker (total or daily average, change against the previous month or year, best day, green / yellow / red days for trackers with colour limits, average and total time for sessions), your strongest weekday, the milestones unlocked in the period, and a debrief.
- The period on view is shown next to the RECAP title (e.g. "DECEMBER 2026", "WEEK 51 · 14.12. – 20.12.2026", "2026"), with ◂ / ▸ to step through past weeks, months or years and "Back to now". Tiles, comparisons, the heatmap and the detail view's month figures follow it; for a past period a tile shows its last logged day.
- Optional "Recap phrase" per tracker, the words before the big number on its card (e.g. "You slept", "You played"). Without one, Recap picks a fitting default: "You walked" for steps, "You drove" for km, "You scrobbled" for scrobbles, "You had" for sessions, otherwise "In total" or "On average".
- Banner on the overview announcing the latest finished month, with a picker for any month or year that has data (the running month and year included, marked "so far") to play a recap at any time.
- Click the right half for the next card, the left half for the previous one; arrow keys, space and Escape work too.

### Changed
- Trackers where lower values are better (e.g. screen time) now treat the lowest value as the best: best day in tiles, detail view, hall of records and recap; "new best day" and "best month" records. Today is left out while it runs. They get no total milestones (piling up screen time is no achievement); green streaks stay. The weekday note names the lowest day as the best.

### Fixed
- Growth mode: a brief dip of the counter that recovers the same day (e.g. Last.fm reporting 0 for a moment) no longer counts as a reset and no longer produces a huge day.

## v0.5.0 – 2026-12-19

### Added
- New daily mode "Growth during the day" for counters that only go up (odometer, play count, energy meters): the day's value is how much the counter rose that day. A drop (reset, new device) counts from zero.
- A tracker can read an attribute instead of the state (e.g. Last.fm `play_count`); attribute-only updates are recorded live, and the import reads every recorded row for it. The same entity can be tracked several times with different attributes.
- Optional unit per tracker, shown instead of the entity's unit.

### Changed
- Trackers are identified by entity plus attribute (`sensor.x|attr`) in the options menus and in storage; trackers without an attribute keep their old key, so stored data stays.

## v0.4.0 – 2026-12-19

Same red / yellow / green logic as the Night City dashboard.

### Added
- Colour bands per tracker: two optional limits and a "lower values are better" switch. Values are red, yellow or green by those limits, in the dashboard's colours (#ff6159, #ffd741, #1ded83).
- The bands colour today's value, best days, averages, every bar (tiles and detail), the heatmaps, the weekday chart and the month list (months by their per-day average). Detail charts draw the limits as dashed lines.
- Milestones, computed from the stored days (so imported history counts too):
  - totals at round steps (1, 2, 5 × 10ⁿ, starting at about ten typical days), all time and — once there is history from earlier years — per year;
  - records: a new best day (after the first 7 days) and a new best finished month;
  - streaks of green days in a row (3, 7, 14, 30, 60, 100, 200, 365) for trackers with colour limits; today does not break a streak while it is still running.
- Overview section "Milestones": latest unlocks across all trackers and the closest next targets with progress bars. Detail view: the tracker's unlocks, current and best green streak, and its next targets.
- Options menu entry "Edit a tracker" to change name, modes and colour bands of a tracker that is already tracked; the form is prefilled.

### Changed
- Fixed: the tracker dropdown of the archive heatmap closed right after opening.
- With colour bands the record bar is marked with a white outline instead of yellow; the average line is white so it does not read as a limit.

## v0.3.0 – 2026-12-19

### Added
- New daily mode "Sessions" for on/off entities (e.g. `input_boolean.venty_session`): every on → off period counts as one session, its duration is stored with it. Imported from the recorder history like the other modes.
- Detail view shows the average and longest session of the month for trackers in sessions mode.
- Hover tooltips on every bar, heatmap cell and weekday bar: weekday, date and value (sessions also show their minutes).
- Detail charts get a value axis with round steps and grid lines, a dashed average line (value in the legend) and month marks on the date axis; the line chart has invisible per-day hover strips.

### Changed
- Overview tiles are much more compact; the whole tile opens the detail view.

## v0.2.0 – 2026-12-19

The panel gets the Night City look.

### Changed
- Panel redesigned to match the Cyberpunk theme (Rajdhani / Share Tech Mono, cut corners, neon accents); colours follow the theme's `--cp-*` variables and fall back to the active theme.
- Overview: period tabs (week, month, year, all time); one tile per tracker with today's value, period total or average, best day, change against the same stretch of the previous period, and a bar chart (days, or months for year and all time).
- Archive: heatmap of the current month for a selectable tracker, and a hall of records with each tracker's best day.

### Added
- Detail view per tracker (click a tile): this month, last month, record day, month-over-month change and all-time value; chart as bars, line with 7-day average, or weekly heatmap (last 120 days); average by weekday; the last 12 months.
- Sidebar menu button on narrow screens.

## v0.1.0 – 2026-12-19

First version.

### Added
- Sidebar panel "Recap" with one card per tracked sensor: yearly total or average, best day, tracked days and a monthly bar chart; year switcher.
- Options flow to add and remove tracked sensors, with daily mode (max / last / mean / count) and monthly aggregation (sum / average).
- Own persistent storage of daily aggregates (`.storage/recap.data`), saved with a delay and on shutdown.
- Websocket command `recap/get_data` for the panel.
- History import: when a sensor is added, its past days are imported once from the recorder — hourly long-term statistics (kept indefinitely) where the sensor has them, raw history (last days, more exact) where it still exists. Days already stored are never overwritten. Runs in the background after Home Assistant has started.
- Options menu entry "Re-import history" to drop a sensor's stored past days (today is kept) and import them again.
- Integration icon (`brand/icon.png`, `brand/icon@2x.png`).

### Docs
- Installation steps use the Home Assistant Marketplace (former HACS).
