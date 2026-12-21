"""Constants for Recap."""

from __future__ import annotations

DOMAIN = "recap"

STORAGE_KEY = "recap.data"
STORAGE_VERSION = 1
SAVE_DELAY = 60  # seconds

PANEL_URL = "recap"
PANEL_TITLE = "Recap"
PANEL_ICON = "mdi:chart-timeline-variant"
PANEL_COMPONENT = "recap-panel"
STATIC_URL = "/recap_static"

CONF_TRACKED = "tracked"
CONF_ENTITY_ID = "entity_id"
CONF_NAME = "name"
CONF_MODE = "mode"
CONF_MONTH_AGG = "month_agg"
CONF_REMOVE = "remove"
CONF_REIMPORT = "reimport"
CONF_EDIT = "edit"
CONF_BAND_LOW = "band_low"
CONF_BAND_HIGH = "band_high"
CONF_LOWER_BETTER = "lower_is_better"
CONF_ATTRIBUTE = "attribute"
CONF_UNIT = "unit"
CONF_PHRASE = "recap_phrase"
CONF_STATES = "states"
CONF_LABELS = "labels"
CONF_GROUP = "group"

# Daily counters that reset late: samples before this hour may still belong to the day before.
LATE_RESET_HOUR = 6

# How the value of one day is derived from the samples of that day.
MODE_MAX = "max"  # highest value of the day (daily counters, e.g. steps)
MODE_LAST = "last"  # last value of the day (e.g. hours slept)
MODE_MEAN = "mean"  # mean of all samples of the day
MODE_COUNT = "count"  # number of state changes on that day
MODE_SESSIONS = "sessions"  # on -> off periods of an on/off entity, with their minutes
MODE_INCREASE = "increase"  # growth of an ever-rising counter (odometer, play count)
MODE_TIME = "time"  # hours per day spent in matching states (e.g. a game in the foreground)
MODES = [MODE_MAX, MODE_LAST, MODE_MEAN, MODE_INCREASE, MODE_COUNT, MODE_SESSIONS, MODE_TIME]
RAW_ONLY_MODES = (MODE_COUNT, MODE_SESSIONS, MODE_TIME)
PERIOD_MODES = (MODE_SESSIONS, MODE_TIME)  # cannot come from long-term statistics

# How the days of a month are combined.
AGG_SUM = "sum"
AGG_AVG = "avg"
MONTH_AGGS = [AGG_SUM, AGG_AVG]

DEFAULT_MODE = MODE_MAX
DEFAULT_MONTH_AGG = AGG_SUM


def tracker_key(item: dict) -> str:
    """Storage key of a tracker.

    The entity, plus the attribute when one is read, plus the matched states for
    the time and sessions modes when they are not the default "on" — so one
    entity can feed several trackers (e.g. one per game on the active process).
    """
    key = item[CONF_ENTITY_ID]
    attr = (item.get(CONF_ATTRIBUTE) or "").strip()
    if attr:
        key = f"{key}|{attr}"
    states = parse_states(item.get(CONF_STATES))
    if states != ["on"]:
        key = f"{key}#{','.join(sorted(states))}"
    return key


def parse_states(raw: str | None) -> list[str]:
    """Comma-separated states to match; empty means "on"."""
    items = [x.strip().lower() for x in (raw or "").split(",") if x.strip()]
    return items or ["on"]


def state_matches(value: object, patterns: list[str]) -> bool:
    """Case-insensitive match against the patterns; * and ? work as wildcards."""
    from fnmatch import fnmatchcase

    if value is None:
        return False
    text = str(value).lower()
    return any(fnmatchcase(text, pat) for pat in patterns)


def parse_labels(raw: str | None) -> dict[str, str]:
    """"larp=GTA VI, javaw=Minecraft" -> {"larp": "GTA VI", "javaw": "Minecraft"}."""
    out = {}
    for part in (raw or "").split(","):
        if "=" in part:
            k, v = part.split("=", 1)
            if k.strip() and v.strip():
                out[k.strip().lower()] = v.strip()
    return out


def label_for(value: object, labels: dict[str, str]) -> str:
    text = str(value)
    return labels.get(text.lower(), text)
