# Changelog

## v0.1.0 – 2026-12-18

First version.

### Added
- Sidebar panel "Recap" with one card per tracked sensor: yearly total or average, best day, tracked days and a monthly bar chart; year switcher.
- Options flow to add and remove tracked sensors, with daily mode (max / last / mean / count) and monthly aggregation (sum / average).
- Own persistent storage of daily aggregates (`.storage/recap.data`), saved with a delay and on shutdown.
- Websocket command `recap/get_data` for the panel.

### Docs
- Installation steps use the Home Assistant Marketplace (former HACS).
