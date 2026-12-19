# Changelog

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
