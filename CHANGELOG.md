# Changelog

## v0.1.0 – 2026-12-18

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
