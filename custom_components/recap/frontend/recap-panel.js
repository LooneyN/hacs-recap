// Recap sidebar panel — Night City look. Plain web component: no build step,
// no dependencies. Colours follow the Cyberpunk theme variables (--cp-*) and
// fall back to the active Home Assistant theme.

const FONT_URL =
  "https://fonts.googleapis.com/css2?family=Rajdhani:wght@500;600;700&family=Share+Tech+Mono&display=swap";

const ACCENTS = ["#00f0ff", "#b266ff", "#7dff6a", "#ff2a6d", "#fcee0a", "#ff2a3a"];
// Same traffic-light colours as the Night City dashboard.
const BAND = { red: "#ff6159", yellow: "#ffd741", green: "#1ded83" };
const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const PERIODS = [
  ["week", "WEEK"],
  ["month", "MONTH"],
  ["year", "YEAR"],
  ["all", "ALL TIME"],
];
const CHARTS = [
  ["bars", "BARS"],
  ["line", "LINE"],
  ["heatmap", "HEATMAP"],
];

// ---------- helpers ----------

const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const shortDate = (key) => `${key.slice(8, 10)}.${key.slice(5, 7)}.`;
const longDate = (key) => `${key.slice(8, 10)}.${key.slice(5, 7)}.${key.slice(0, 4)}`;
const weekdayIdx = (d) => (d.getDay() + 6) % 7;
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function dayValue(agg, mode) {
  if (!agg) return null;
  switch (mode) {
    case "last":
      return agg.l;
    case "mean":
      return agg.s / agg.n;
    case "count":
    case "sessions":
      return agg.n;
    case "time":
      return agg.s / 60; // stored as minutes per period, shown as hours
    default:
      return agg.mx;
  }
}

function fmt(v, digits) {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  const abs = Math.abs(v);
  const d = digits ?? (abs >= 100 ? 0 : abs >= 10 ? 1 : 2);
  return v.toLocaleString("de-DE", { maximumFractionDigits: d });
}

// A tracker's value as text: hours as h:mm (6:17 instead of 6,28), the rest as numbers.
function fmtV(t, v) {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  if ((t.unit || "").toLowerCase() === "h") {
    let h = Math.floor(v);
    let m = Math.round((v - h) * 60);
    if (m === 60) {
      h += 1;
      m = 0;
    }
    return `${h}:${pad(m)}`;
  }
  return fmt(v);
}

function signedPct(change) {
  if (change === null) return "–";
  if (Math.abs(change) < 0.5) return "±0%";
  return `${change >= 0 ? "+" : "−"}${fmt(Math.abs(change), 0)}%`;
}

function pct(now, before) {
  if (now === null || before === null || !before) return null;
  return ((now - before) / Math.abs(before)) * 100;
}

// Days with values for one tracker, as a sorted array of {key, date, v}.
function series(days, mode) {
  const keys = Object.keys(days || {}).sort();
  if (mode === "increase") {
    // Growth of a rising counter: highest value of the day minus the highest value
    // before it. Only when the whole day stays below that (a real reset or a new
    // device) does it count from the day's own low; a brief dip that recovers is a
    // glitch (e.g. the sensor reporting 0 for a moment) and is ignored.
    const out = [];
    let prevHigh = null;
    for (const key of keys) {
      const agg = days[key];
      let v;
      if (prevHigh === null) v = agg.mx - agg.f;
      else if (agg.mx < prevHigh) v = agg.mx - agg.mn;
      else v = agg.mx - prevHigh;
      out.push({ key, date: dateOf(key), v: Math.max(0, v) });
      prevHigh = agg.mx < (prevHigh ?? -Infinity) ? agg.mx : Math.max(prevHigh ?? -Infinity, agg.mx);
    }
    return out;
  }
  return keys
    .map((key) => ({ key, date: dateOf(key), v: dayValue(days[key], mode) }))
    .filter((p) => p.v !== null && Number.isFinite(p.v));
}

// Raw day aggregates of grouped trackers added up (for session counts, minutes, top lists).
function mergeDays(list) {
  const out = {};
  for (const days of list) {
    for (const [key, agg] of Object.entries(days)) {
      const o = (out[key] ||= { s: 0, n: 0, mx: null, b: {} });
      o.s += agg.s || 0;
      o.n += agg.n || 0;
      if (agg.mx != null) o.mx = o.mx === null ? agg.mx : Math.max(o.mx, agg.mx);
      for (const [l, v] of Object.entries(agg.b || {})) o.b[l] = (o.b[l] || 0) + v;
    }
  }
  return out;
}

// Daily values of grouped trackers added up per day.
function sumSeries(lists) {
  const byKey = new Map();
  for (const pts of lists) for (const p of pts) byKey.set(p.key, (byKey.get(p.key) || 0) + p.v);
  return [...byKey.keys()].sort().map((key) => ({ key, date: dateOf(key), v: byKey.get(key) }));
}

function aggregate(points, how) {
  if (!points.length) return null;
  const sum = points.reduce((a, p) => a + p.v, 0);
  return how === "avg" ? sum / points.length : sum;
}

// Best day: the highest value, or the lowest for trackers where less is better.
// For those, today is left out while it runs (a fresh morning would always win).
function best(points, t) {
  const lower = t && t.lower_is_better;
  const todayKey = keyOf(new Date());
  let top = null;
  for (const p of points) {
    if (lower && p.key === todayKey && points.length > 1) continue;
    if (!top || (lower ? p.v < top.v : p.v > top.v)) top = p;
  }
  return top;
}

const isBetter = (t, a, b) => (t.lower_is_better ? a < b : a > b);

// Start (inclusive) of the period containing `today`, and of the one before it.
function periodRange(period, today, firstDate) {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (period === "week") {
    const start = addDays(t, -weekdayIdx(t));
    return { start, end: addDays(start, 7), prevStart: addDays(start, -7), prevEnd: start, label: "THIS WEEK", prevLabel: "LAST WEEK" };
  }
  if (period === "month") {
    const start = new Date(t.getFullYear(), t.getMonth(), 1);
    return {
      start,
      end: new Date(t.getFullYear(), t.getMonth() + 1, 1),
      prevStart: new Date(t.getFullYear(), t.getMonth() - 1, 1),
      prevEnd: start,
      label: MONTHS[t.getMonth()],
      prevLabel: MONTHS[(t.getMonth() + 11) % 12],
    };
  }
  if (period === "year") {
    const start = new Date(t.getFullYear(), 0, 1);
    return {
      start,
      end: new Date(t.getFullYear() + 1, 0, 1),
      prevStart: new Date(t.getFullYear() - 1, 0, 1),
      prevEnd: start,
      label: String(t.getFullYear()),
      prevLabel: String(t.getFullYear() - 1),
    };
  }
  return { start: firstDate || t, end: addDays(t, 1), prevStart: null, prevEnd: null, label: "ALL TIME", prevLabel: null };
}

function isoWeek(d) {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7));
  const y = new Date(Date.UTC(x.getUTCFullYear(), 0, 1));
  return Math.ceil(((x - y) / 86400000 + 1) / 7);
}

// Headline for the period on view, e.g. "DECEMBER 2026" or "WEEK 51 · 14.12. – 20.12.2026".
function periodTitle(period, range) {
  const s = range.start;
  if (period === "week") {
    const last = keyOf(addDays(range.end, -1));
    return `WEEK ${isoWeek(s)} · ${shortDate(keyOf(s))} – ${longDate(last)}`;
  }
  if (period === "month") return `${MONTH_NAMES[s.getMonth()].toUpperCase()} ${s.getFullYear()}`;
  if (period === "year") return String(s.getFullYear());
  return "ALL TIME";
}

const within = (points, start, end) => points.filter((p) => p.date >= start && p.date < end);

// Same-length window before `start`, so a running period compares fairly.
// A finished period compares with the whole previous one.
function comparable(points, range, today) {
  if (!range.prevStart) return null;
  const ref = today < range.end ? today : addDays(range.end, -1);
  const elapsed = Math.round((ref - range.start) / 86400000) + 1;
  const prevEnd = addDays(range.prevStart, elapsed);
  return within(points, range.prevStart, prevEnd < range.prevEnd ? prevEnd : range.prevEnd);
}

// ---------- the element ----------

class RecapPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._data = null;
    this._error = null;
    this._period = "month";
    this._view = "dashboard";
    this._chart = "bars";
    this._detail = null; // key of the tracker shown in detail view
    this._heatEntity = null;
    this._recapPick = null;
    this._anchor = null; // a day inside the period on view; null = today // "YYYY-MM" or "YYYY" chosen for the recap
    this._story = null; // { period, idx } while a recap is playing
    this._onKey = (e) => this._storyKey(e);
    this.shadowRoot.addEventListener("click", (e) => this._onClick(e));
    this.shadowRoot.addEventListener("pointerover", (e) => this._showTip(e));
    this.shadowRoot.addEventListener("pointermove", (e) => this._moveTip(e));
    this.shadowRoot.addEventListener("pointerleave", () => this._hideTip(), true);
    this.shadowRoot.addEventListener("change", (e) => this._onChange(e));
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._load();
  }

  set narrow(v) {
    const changed = this._narrow !== v;
    this._narrow = v;
    if (changed && this.isConnected) this._render();
  }

  set panel(v) {
    this._panel = v;
  }

  disconnectedCallback() {
    window.removeEventListener("keydown", this._onKey);
  }

  _anchorDate() {
    return this._anchor ? new Date(this._anchor) : new Date();
  }

  // Move the period on view back (-1) or forward (+1), never past today.
  _shift(dir) {
    const a = this._anchorDate();
    let d;
    if (this._period === "week") d = addDays(a, 7 * dir);
    else if (this._period === "month") d = new Date(a.getFullYear(), a.getMonth() + dir, 1);
    else if (this._period === "year") d = new Date(a.getFullYear() + dir, 0, 1);
    else return;
    const today = new Date();
    if (d > today) this._anchor = null;
    else this._anchor = d.getTime();
  }

  _storyKey(e) {
    if (!this._story) return;
    if (e.key === "ArrowRight" || e.key === " ") this._storyStep(1);
    else if (e.key === "ArrowLeft") this._storyStep(-1);
    else if (e.key === "Escape") {
      this._story = null;
      this._render();
    } else return;
    e.preventDefault();
  }

  _storyStep(dir) {
    const n = this._storyCards ? this._storyCards.length : 0;
    const next = this._story.idx + dir;
    if (next >= n) this._story = null;
    else this._story.idx = Math.max(0, next);
    this._render();
  }

  connectedCallback() {
    window.addEventListener("keydown", this._onKey);
    if (!document.querySelector(`link[data-recap-font]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = FONT_URL;
      link.dataset.recapFont = "1";
      document.head.appendChild(link);
    }
    this._render();
    if (this._hass) this._load();
  }

  async _load() {
    if (this._loading || !this._hass) return;
    this._loading = true;
    try {
      this._data = await this._hass.callWS({ type: "recap/get_data" });
      this._error = null;
    } catch (err) {
      this._error = err.message || String(err);
    }
    this._loading = false;
    this._render();
  }

  _onClick(e) {
    const el = e.target.closest("[data-act]");
    if (!el) return;
    const { act, val } = el.dataset;
    if (el.tagName === "SELECT") return; // handled on change; re-rendering here would close it
    if (act === "play") {
      this._story = { period: this._recapPick || this._defaultRecap(), idx: 0 };
    } else if (act === "story-next") return this._storyStep(1);
    else if (act === "story-prev") return this._storyStep(-1);
    else if (act === "story-close") this._story = null;
    if (act === "view") {
      this._view = val;
      this._detail = null;
    } else if (act === "period") {
      this._period = val;
      this._anchor = null;
    } else if (act === "shift") this._shift(Number(val));
    else if (act === "now") this._anchor = null;
    else if (act === "chart") this._chart = val;
    else if (act === "open") {
      this._detail = val;
      this.scrollTop = 0;
    } else if (act === "back") this._detail = null;
    else if (act === "menu") {
      this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true }));
      return;
    } else if (act === "reload") {
      this._load();
      return;
    }
    this._render();
  }

  _showTip(e) {
    const el = e.target.closest && e.target.closest("[data-tip]");
    const tip = this.shadowRoot.getElementById("tip");
    if (!tip) return;
    if (!el) {
      tip.hidden = true;
      return;
    }
    tip.textContent = el.dataset.tip;
    tip.hidden = false;
    this._moveTip(e);
  }

  _moveTip(e) {
    const tip = this.shadowRoot.getElementById("tip");
    if (!tip || tip.hidden) return;
    const w = tip.offsetWidth;
    const x = Math.min(window.innerWidth - w - 8, Math.max(8, e.clientX - w / 2));
    tip.style.left = `${x}px`;
    tip.style.top = `${Math.max(8, e.clientY - tip.offsetHeight - 14)}px`;
  }

  _hideTip() {
    const tip = this.shadowRoot.getElementById("tip");
    if (tip) tip.hidden = true;
  }

  _onChange(e) {
    if (e.target.dataset.act === "heat") {
      this._heatEntity = e.target.value;
      this._render();
    } else if (e.target.dataset.act === "recap-pick") {
      this._recapPick = e.target.value;
    }
  }

  // ---------- computed model ----------

  _trackers() {
    const today = new Date();
    // Trackers with the same group (and the same daily value and unit) are shown as one.
    const list = [];
    const groups = new Map();
    for (const raw of this._data.tracked) {
      const t = { ...raw, key: raw.key || raw.entity_id, members: [raw.key || raw.entity_id] };
      const g = (t.group || "").trim();
      const head = g && groups.get(g);
      if (head && head.mode === t.mode && head.unit === t.unit) {
        head.members.push(t.key);
        head.labelled = head.labelled || t.labelled;
        continue;
      }
      if (g && !head) {
        t.key = `group:${g}`;
        t.name = g;
        groups.set(g, t);
      }
      list.push(t);
    }
    return list.map((t, i) => {
      const daysOf = t.members.map((k) => this._data.days[k] || {});
      const rawDays = daysOf.length === 1 ? daysOf[0] : mergeDays(daysOf);
      const points = daysOf.length === 1 ? series(daysOf[0], t.mode) : sumSeries(daysOf.map((d) => series(d, t.mode)));
      const labels = new Set();
      for (const agg of Object.values(rawDays)) for (const l of Object.keys(agg.b || {})) labels.add(l);
      return {
        ...t,
        unit: t.mode === "sessions" ? "sessions" : t.unit,
        hasBands: t.band_low != null || t.band_high != null,
        rawDays,
        showTop: t.labelled || labels.size > 1,
        accent: ACCENTS[i % ACCENTS.length],
        points,
        first: points.length ? points[0].date : null,
        todayPoint: points.find((p) => p.key === keyOf(today)) || null,
        last: points.length ? points[points.length - 1] : null,
      };
    }).map((t) => ({ ...t, ms: milestones(t, today) }));
  }

  _aggLabel(t) {
    return t.month_agg === "avg" ? "Ø / DAY" : "TOTAL";
  }

  // ---------- rendering ----------

  _render() {
    const root = this.shadowRoot;
    let body;
    if (this._error) {
      body = `<div class="empty">CONNECTION LOST // ${esc(this._error)}<br><button class="tab" data-act="reload">RETRY</button></div>`;
    } else if (!this._data) {
      body = `<div class="empty">LOADING…</div>`;
    } else if (!this._data.tracked.length) {
      body = `<div class="empty">NO TRACKERS ONLINE.<br>Settings → Devices &amp; services → Recap → Configure → Track a sensor.</div>`;
    } else {
      const trackers = this._trackers();
      const detail = this._detail && trackers.find((t) => t.key === this._detail);
      body = detail ? this._renderDetail(detail) : this._renderOverview(trackers);
    }
    root.innerHTML = `<style>${STYLE}</style>
      <div class="page">
        ${this._narrow ? `<button class="menu" data-act="menu" aria-label="Open sidebar">☰</button>` : ""}
        <div class="wrap">${body}</div>
      </div>
      <div id="tip" class="tip mono" role="tooltip" hidden></div>
      ${this._story && this._data ? this._renderStory(this._trackers()) : ""}`;
    this._fitBig();
  }

  // Big recap words and numbers stay on one line: shrink them until they fit the card.
  _fitBig() {
    for (const el of this.shadowRoot.querySelectorAll(".story .st-big:not(.st-title)")) {
      let size = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth && size > 28) {
        size -= 2;
        el.style.fontSize = `${size}px`;
      }
    }
  }

  _renderOverview(trackers) {
    const today = new Date();
    const anchor = this._anchorDate();
    const range = periodRange(this._period, anchor, null);
    const isNow = today >= range.start && today < range.end;
    const ms = this._view === "milestones";
    const canNav = !ms && this._period !== "all";
    const online = trackers.filter((t) => t.last).length;
    const tabs = PERIODS.map(
      ([id, label]) => `<button class="tab ${this._period === id ? "on" : ""}" data-act="period" data-val="${id}">${label}</button>`
    ).join("");
    const tiles = trackers.map((t) => this._tile(t, today, anchor)).join("");
    return `
      ${this._recapBanner(trackers)}
      <header class="head">
        <div class="titles">
          <span class="kicker red">NIGHT CITY OS // PERSONAL LOG</span>
          <div class="title-row">
            <h1 class="glitch">RECAP</h1>
            <div class="pnav">
              ${canNav ? `<button class="pbtn" data-act="shift" data-val="-1" aria-label="Previous ${this._period}">◂</button>` : ""}
              <span class="ptitle mono">${ms ? "MILESTONES" : periodTitle(this._period, range)}</span>
              ${canNav ? `<button class="pbtn" data-act="shift" data-val="1" aria-label="Next ${this._period}" ${isNow ? "disabled" : ""}>▸</button>` : ""}
              ${canNav && !isNow ? `<button class="pnow mono" data-act="now">BACK TO NOW</button>` : ""}
            </div>
          </div>
          <span class="mono muted small">${pad(today.getDate())}.${pad(today.getMonth() + 1)}.${today.getFullYear()} · ${online} TRACKER${online === 1 ? "" : "S"} ONLINE</span>
        </div>
        ${ms ? "" : `<nav class="tabs" aria-label="Period">${tabs}</nav>`}
      </header>
      <nav class="views" aria-label="View">
        <button class="view ${ms ? "" : "on"}" data-act="view" data-val="dashboard">DASHBOARD</button>
        <button class="view ${ms ? "on" : ""}" data-act="view" data-val="milestones">MILESTONES <span class="mono">${trackers.reduce((a, t) => a + t.ms.events.length, 0)}</span></button>
      </nav>
      ${this._playerStrip(trackers)}
      ${ms ? this._renderMilestones(trackers) : this._renderDashboard(trackers, tiles, today, anchor)}`;
  }

  _renderDashboard(trackers, tiles, today, anchor) {
    return `
      <h2 class="sec">// TRACKERS</h2>
      <div class="grid">${tiles}</div>
      <h2 class="sec">// ARCHIVE</h2>
      <div class="grid2">
        ${this._heatmapCard(trackers, today, anchor)}
        ${this._recordsCard(trackers)}
      </div>`;
  }

  _tile(t, today, anchor) {
    const range = periodRange(this._period, anchor, t.first);
    const cur = within(t.points, range.start, range.end);
    const prev = comparable(t.points, range, today);
    const value = aggregate(cur, t.month_agg);
    const prevValue = prev ? aggregate(prev, t.month_agg) : null;
    const change = pct(value, prevValue);
    const top = best(cur, t);
    // Current period: today's value only (nothing logged today shows "–", not an old day).
    // Past period: its last logged day.
    const isNow = today >= range.start && today < range.end;
    const lastInRange = cur.length ? cur[cur.length - 1] : null;
    const latest = isNow ? t.todayPoint : lastInRange;
    const latestLabel = isNow ? "TODAY" : latest ? shortDate(latest.key) : "NO DATA";
    const bars = this._sparkBars(t, cur, range, today);
    const changeHtml =
      change === null
        ? `<b class="mono">–</b>`
        : `<b class="mono" style="color:${Math.abs(change) < 0.5 ? "#e8f9ff" : change >= 0 ? "#7dff6a" : "#ff2a3a"}">${signedPct(change)}</b>`;
    return `
      <article class="tile card" style="--accent:${t.accent}">
        <button class="tile-hit" data-act="open" data-val="${esc(t.key)}" aria-label="Open ${esc(t.name)} details"></button>
        <div class="tile-top">
          <span class="kicker" style="color:${t.accent}">${esc(t.name).toUpperCase()}</span>
          <span class="mono muted small">${range.label} ▸</span>
        </div>
        <div class="big-row">
          <span class="big" style="color:${(latest && band(t, latest.v)) || "inherit"}">${fmtV(t, latest ? latest.v : null)}</span>
          <span class="muted small">${esc(t.unit)}${latestLabel ? " · " + latestLabel : ""}</span>
        </div>
        <div class="kpis">
          <div><b class="mono" style="color:${(t.month_agg === "avg" && band(t, value)) || "inherit"}">${fmtV(t, value)}</b><small>${this._aggLabel(t)}</small></div>
          <div><b class="mono" style="color:${(top && band(t, top.v)) || "#fcee0a"}">${fmtV(t, top ? top.v : null)}</b><small>BEST${top ? " · " + shortDate(top.key) : ""}</small></div>
          <div>${changeHtml}<small>${range.prevLabel ? "VS " + range.prevLabel : "DAYS " + cur.length}</small></div>
        </div>
        ${bars}
      </article>`;
  }

  // Small bar chart for a tile: days for week/month, months for year/all.
  _sparkBars(t, cur, range, today) {
    let items;
    if (this._period === "week" || this._period === "month") {
      const byKey = new Map(cur.map((p) => [p.key, p]));
      items = [];
      for (let d = new Date(range.start); d < range.end; d = addDays(d, 1)) {
        const p = byKey.get(keyOf(d));
        items.push({ v: p ? p.v : null, cv: p ? p.v : null, tip: p ? this._tip(p, t) : `${longDate(keyOf(d))} · no data`, future: d > today });
      }
    } else {
      const months = new Map();
      for (const p of cur) {
        const k = p.key.slice(0, 7);
        if (!months.has(k)) months.set(k, []);
        months.get(k).push(p);
      }
      const keys = this._period === "year"
        ? Array.from({ length: 12 }, (_, i) => `${today.getFullYear()}-${pad(i + 1)}`)
        : [...months.keys()].sort().slice(-24);
      items = keys.map((k) => {
        const v = months.has(k) ? aggregate(months.get(k), t.month_agg) : null;
        const perDay = months.has(k) ? aggregate(months.get(k), "avg") : null;
        return { cv: perDay, v, tip: `${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)} · ${fmtV(t, v)} ${t.unit} (${this._aggLabel(t).toLowerCase()})`, future: false };
      });
    }
    const max = Math.max(0, ...items.map((i) => i.v ?? 0));
    const todayTip = longDate(keyOf(today));
    let top = -1;
    items.forEach((i, idx) => {
      if (i.v === null || i.future) return;
      if (t.lower_is_better && i.tip.includes(todayTip)) return;
      if (top < 0 || isBetter(t, i.v, items[top].v)) top = idx;
    });
    if (!max) top = -1;
    const bars = items
      .map((i, idx) => {
        const h = i.v === null || !max ? 0 : Math.max(2, (i.v / max) * 100);
        const rec = idx === top ? (t.hasBands ? "recb" : "rec") : "";
        const cls = `bar ${rec} ${i.future ? "future" : ""}`;
        return `<div class="${cls}" data-tip="${esc(i.tip)}" style="height:${h}%;background:${rec === "rec" ? "" : colorOf(t, i.cv)}"></div>`;
      })
      .join("");
    return `<div class="spark" data-act="open" data-val="${esc(t.key)}">${bars}</div>`;
  }

  // "All trackers": each day coloured by how its colour-banded trackers did
  // (mostly green → green, mostly red → red), with the day's XP in the tooltip.
  // Vital score per day: the average of all trackers with colour bands that have a value that day.
  _heatmapAll(trackers, month, daysIn, today) {
    const vital = trackers.filter(inVital).map((t) => [t, new Map(t.points.map((p) => [p.key, p.v]))]);
    let cells = WEEKDAYS.map((w) => `<span class="wd mono">${w}</span>`).join("");
    for (let i = 0; i < weekdayIdx(month); i++) cells += `<div></div>`;
    for (let d = 1; d <= daysIn; d++) {
      const key = keyOf(new Date(month.getFullYear(), month.getMonth(), d));
      const parts = [];
      for (const [t, m] of vital) {
        const v = m.get(key);
        if (v !== undefined) parts.push([t, v, vitalPoints(t, v)]);
      }
      let style;
      let tip = "no data";
      if (!parts.length) {
        style = `background:rgba(255,255,255,.02);border-color:rgba(122,138,160,.2);color:#7a8aa0`;
      } else {
        const score = parts.reduce((a, p) => a + p[2], 0) / parts.length;
        const b = vitalBand(score);
        style = `background:${hexA(b, 0.8)};border-color:${hexA(b, 0.9)};color:#07070d`;
        tip = `Vital ${fmt(score, 0)} · ` + parts.map(([t, v]) => `${esc(t.name)} ${fmtV(t, v)} ${esc(t.unit)}`).join(" · ");
      }
      if (key === keyOf(today)) style += ";border-color:#fcee0a";
      cells += `<div class="hcell mono" style="${style}" data-tip="${shortDate(key)} · ${tip}">${d}</div>`;
    }
    return cells;
  }

  _heatmapCard(trackers, today, anchor) {
    const all = !this._heatEntity || this._heatEntity === "__all";
    const sel = all ? null : trackers.find((t) => t.key === this._heatEntity) || trackers[0];
    const month = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const daysIn = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
    if (all) {
      const options = [`<option value="__all" selected>Vital score</option>`]
        .concat(trackers.map((t) => `<option value="${esc(t.key)}">${esc(t.name)}</option>`))
        .join("");
      return `
      <section class="card">
        <div class="tile-top">
          <span class="kicker red">${MONTHS[month.getMonth()]} ${month.getFullYear()} · HEATMAP · VITAL SCORE</span>
          <select data-act="heat" aria-label="Tracker for heatmap">${options}</select>
        </div>
        <div class="heat">${this._heatmapAll(trackers, month, daysIn, today)}</div>
      </section>`;
    }
    const byKey = new Map(sel.points.map((p) => [p.key, p.v]));
    const vals = [...byKey.entries()].filter(([k]) => k.startsWith(keyOf(month).slice(0, 7))).map(([, v]) => v);
    const max = Math.max(0, ...vals);
    let cells = WEEKDAYS.map((w) => `<span class="wd mono">${w}</span>`).join("");
    for (let i = 0; i < weekdayIdx(month); i++) cells += `<div></div>`;
    for (let d = 1; d <= daysIn; d++) {
      const date = new Date(month.getFullYear(), month.getMonth(), d);
      const v = byKey.get(keyOf(date));
      const isToday = keyOf(date) === keyOf(today);
      let style;
      if (v === undefined) {
        style = `background:rgba(255,255,255,.02);border-color:rgba(122,138,160,.2);color:#7a8aa0`;
      } else {
        const a = max ? Math.min(1, v / max) : 0;
        const b = band(sel, v);
        style = b
          ? `background:${hexA(b, 0.8)};border-color:${hexA(b, 0.9)};color:#07070d`
          : `background:${hexA(sel.accent, 0.08 + a * 0.82)};border-color:${hexA(sel.accent, 0.3)};color:${a > 0.55 ? "#07070d" : "#e8f9ff"}`;
      }
      if (isToday) style += ";border-color:#fcee0a";
      cells += `<div class="hcell mono" style="${style}" data-tip="${shortDate(keyOf(date))} · ${v === undefined ? "no data" : fmtV(sel, v) + " " + esc(sel.unit)}">${d}</div>`;
    }
    const options = [`<option value="__all">Vital score</option>`]
      .concat(trackers.map((t) => `<option value="${esc(t.key)}" ${t === sel ? "selected" : ""}>${esc(t.name)}</option>`))
      .join("");
    return `
      <section class="card">
        <div class="tile-top">
          <span class="kicker" style="color:${sel.accent}">${MONTHS[month.getMonth()]} ${month.getFullYear()} · HEATMAP</span>
          <select data-act="heat" aria-label="Tracker for heatmap">${options}</select>
        </div>
        <div class="heat">${cells}</div>
      </section>`;
  }

  _msRow(e, t) {
    return `
      <div class="ms-row">
        <span class="ms-ico mono" style="color:${MS_COLOR[e.kind]};border-color:${hexA(MS_COLOR[e.kind], 0.5)}">${MS_ICON[e.kind]}</span>
        <div class="titles"><span class="ms-t">${esc(e.title)}</span><span class="mono muted small">${t ? esc(t.name).toUpperCase() + " · " : ""}${longDate(e.key)}</span></div>
      </div>`;
  }

  _renderMilestones(trackers) {
    return `
      <div class="grid2">
        ${this._xpCard(trackers)}
        ${this._ranksCard(trackers)}
      </div>
      <h2 class="sec">// UNLOCKS</h2>
      <div class="grid2">
        ${this._feedCard(trackers)}
        ${this._nextCard(trackers)}
      </div>`;
  }

  // Where the XP came from, by source.
  _xpCard(trackers) {
    let days = 0, green = 0, yellow = 0, ms = 0;
    for (const t of trackers) {
      days += t.points.length;
      for (const p of t.points) {
        const c = band(t, p.v);
        if (c === BAND.green) green += 1;
        else if (c === BAND.yellow) yellow += 1;
      }
      ms += t.ms.events.length;
    }
    const rows = [
      ["Tracked days", days, XP_DAY, "#00f0ff"],
      ["Green days", green, XP_BAND[BAND.green], BAND.green],
      ["Yellow days", yellow, XP_BAND[BAND.yellow], BAND.yellow],
      ["Milestones", ms, XP_MILESTONE, "#b266ff"],
    ];
    const total = rows.reduce((a, r) => a + r[1] * r[2], 0);
    return `
      <section class="card">
        <span class="kicker red">XP SOURCES</span>
        ${rows
          .map(
            ([label, n, each, color]) => `
          <div class="rec-row">
            <div class="titles"><span class="rec-t">${label}</span><span class="mono muted small">${fmt(n, 0)} × ${each} XP</span></div>
            <span class="mono rec-v" style="color:${color}">${fmt(n * each, 0)} <small>XP</small></span>
          </div>`
          )
          .join("")}
        <div class="rec-row"><span class="rec-t">Total</span><span class="mono rec-v" style="color:#ff2a3a">${fmt(total, 0)} <small>XP</small></span></div>
      </section>`;
  }

  // The rank ladder with the current rank highlighted.
  _ranksCard(trackers) {
    const lv = levelOf(xpItems(trackers).reduce((a, x) => a + x.xp, 0));
    let floor = 0;
    const xpAt = [0];
    for (let n = 1; n < 40; n++) xpAt.push((floor += xpStep(n)));
    const rows = RANKS.map(([from, name], i) => {
      const to = RANKS[i + 1] ? RANKS[i + 1][0] - 1 : null;
      const on = lv.rank === name;
      const done = lv.level > (to || Infinity);
      const color = on ? "#ff2a3a" : done ? "#e8f9ff" : "var(--muted)";
      return `
          <div class="rec-row${on ? " rank-on" : ""}">
            <div class="titles"><span class="rec-t" style="color:${color}">${on ? "▸ " : ""}${name}</span><span class="mono muted small">LVL ${pad(from)}${to ? "–" + pad(to) : "+"}</span></div>
            <span class="mono small ${on ? "" : "muted"}">${done ? "✓" : on ? `LVL ${pad(lv.level)}` : `${fmt(xpAt[from - 1], 0)} XP`}</span>
          </div>`;
    }).join("");
    return `<section class="card"><span class="kicker yellow">RANKS</span>${rows}</section>`;
  }

  _feedCard(trackers) {
    const all = trackers.flatMap((t) => t.ms.events.map((e) => ({ e, t })));
    all.sort((a, b) => (a.e.key < b.e.key ? 1 : a.e.key > b.e.key ? -1 : 0));
    const rows = all.map(({ e, t }) => this._msRow(e, t)).join("");
    return `<section class="card"><span class="kicker yellow">ALL UNLOCKS · ${all.length} · NEWEST FIRST</span><div class="ms-scroll">${rows || '<span class="muted">Nothing unlocked yet.</span>'}</div></section>`;
  }

  _playerStrip(trackers) {
    const items = xpItems(trackers);
    const lv = levelOf(items.reduce((a, x) => a + x.xp, 0));
    const pct = (lv.into / lv.need) * 100;
    const streaks = trackers.filter((t) => t.ms.streak && t.ms.streak.current > 0).sort((a, b) => b.ms.streak.current - a.ms.streak.current);
    const s = streaks[0];
    const latest = trackers.flatMap((t) => t.ms.events.map((e) => ({ e, t }))).sort((a, b) => (a.e.key < b.e.key ? 1 : a.e.key > b.e.key ? -1 : 0))[0];
    const next = trackers.flatMap((t) => t.ms.next.map((n) => ({ n, t }))).sort((a, b) => b.n.current / b.n.target - a.n.current / a.n.target)[0];
    const box = (color, label, value, sub) => `
      <div class="pl-box" style="border-color:${hexA(color, 0.5)}">
        <span class="mono pl-k" style="color:${color}">${label}</span>
        <span class="pl-v">${value}</span>
        ${sub ? `<span class="mono small muted">${sub}</span>` : ""}
      </div>`;
    return `
      <section class="card player">
        <div class="pl-id">
          <div class="pl-lvl cut"><span class="mono">LVL</span><b>${pad(lv.level)}</b></div>
          <div class="pl-xp">
            <span class="pl-rank">${lv.rank}</span>
            <div class="pl-track"><div style="width:${pct}%"></div></div>
            <span class="mono small muted">${fmt(lv.into, 0)} / ${fmt(lv.need, 0)} XP TO LVL ${pad(lv.level + 1)} · ${fmt(lv.xp, 0)} XP TOTAL</span>
          </div>
        </div>
        <div class="pl-boxes">
          ${box("#fcee0a", "ACTIVE STREAK", s ? `${s.ms.streak.current} green day${s.ms.streak.current === 1 ? "" : "s"}` : "–", s ? esc(s.name) : "no streak running")}
          ${box("#00f0ff", "LATEST UNLOCK", latest ? esc(latest.e.title) : "–", latest ? `${esc(latest.t.name)} · ${shortDate(latest.e.key)}` : "")}
          ${box("#b266ff", "NEXT UP", next ? esc(next.n.title) : "–", next ? `${esc(next.t.name)} · ${fmt(Math.min(100, (next.n.current / next.n.target) * 100), 0)}%` : "")}
        </div>
      </section>`;
  }

  _progressRow(n, t) {
    const p = Math.min(100, (n.current / n.target) * 100);
    const left = n.kind === "streak" ? `${n.current} / ${n.target} days` : `${fmtV(t || {}, n.current)} / ${fmtBig(n.target)}`;
    return `
      <div class="nx-row">
        <div class="nx-top"><span class="ms-t">${t ? `<span style="color:${t.accent}">${esc(t.name)}</span> · ` : ""}${esc(n.title)}</span><span class="mono small muted">${fmt(p, 0)}%</span></div>
        <div class="nx-track"><div style="width:${p}%;background:${MS_COLOR[n.kind]}"></div></div>
        <span class="mono small muted">${left}</span>
      </div>`;
  }

  _nextCard(trackers) {
    const all = trackers.flatMap((t) => t.ms.next.map((n) => ({ n, t })));
    all.sort((a, b) => b.n.current / b.n.target - a.n.current / a.n.target);
    const rows = all.map(({ n, t }) => this._progressRow(n, t)).join("");
    return `<section class="card"><span class="kicker" style="color:#00f0ff">NEXT UP</span><div class="ms-scroll">${rows || '<span class="muted">No targets yet.</span>'}</div></section>`;
  }

  // ---------- recap story ----------

  // Periods that have data: months, then years; finished ones first in the list.
  _recapPeriods(trackers) {
    const months = new Set();
    for (const t of trackers) for (const p of t.points) months.add(p.key.slice(0, 7));
    const today = new Date();
    const thisMonth = keyOf(today).slice(0, 7);
    const thisYear = String(today.getFullYear());
    const list = [];
    for (const m of [...months].sort().reverse()) {
      const label = `${MONTH_NAMES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
      list.push({ id: m, label: m === thisMonth ? `${label} (so far)` : label });
    }
    const years = [...new Set([...months].map((m) => m.slice(0, 4)))].sort().reverse();
    for (const y of years) list.push({ id: y, label: y === thisYear ? `Year ${y} (so far)` : `Year ${y}` });
    return list;
  }

  _defaultRecap() {
    const d = new Date();
    const prev = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    return `${prev.getFullYear()}-${pad(prev.getMonth() + 1)}`;
  }

  _periodLabel(id) {
    if (id.length === 4) return id;
    return `${MONTH_NAMES[Number(id.slice(5, 7)) - 1]} ${id.slice(0, 4)}`;
  }

  _recapBanner(trackers) {
    const periods = this._recapPeriods(trackers);
    if (!periods.length) return "";
    const def = this._defaultRecap();
    const pick = this._recapPick || (periods.some((p) => p.id === def) ? def : periods[0].id);
    this._recapPick = pick;
    const options = periods.map((p) => `<option value="${p.id}" ${p.id === pick ? "selected" : ""}>${esc(p.label)}</option>`).join("");
    return `
      <section class="banner cut">
        <div class="titles">
          <span class="kicker">NEW TRANSMISSION</span>
          <span class="banner-t">Your ${esc(this._periodLabel(def))} recap is ready</span>
        </div>
        <div class="banner-ctl">
          <select data-act="recap-pick" aria-label="Recap period">${options}</select>
          <button class="play" data-act="play">PLAY RECAP ▶</button>
        </div>
      </section>`;
  }

  _periodRange(id) {
    if (id.length === 4) {
      const y = Number(id);
      return { start: new Date(y, 0, 1), end: new Date(y + 1, 0, 1), prevStart: new Date(y - 1, 0, 1), prevEnd: new Date(y, 0, 1), prevLabel: String(y - 1), name: id, unit: "year" };
    }
    const y = Number(id.slice(0, 4));
    const m = Number(id.slice(5, 7)) - 1;
    return {
      start: new Date(y, m, 1),
      end: new Date(y, m + 1, 1),
      prevStart: new Date(y, m - 1, 1),
      prevEnd: new Date(y, m, 1),
      prevLabel: MONTH_NAMES[(m + 11) % 12],
      name: MONTH_NAMES[m],
      unit: "month",
    };
  }

  // Story cards as {bg, html}. Built from the stored days only.
  _buildStory(trackers, id) {
    const r = this._periodRange(id);
    const label = this._periodLabel(id).toUpperCase();
    const active = trackers
      .map((t) => {
        const pts = within(t.points, r.start, r.end);
        const prev = within(t.points, r.prevStart, r.prevEnd);
        return { t, pts, prev };
      })
      .filter((x) => x.pts.length);
    const cards = [];
    const days = new Set(active.flatMap((x) => x.pts.map((p) => p.key))).size;

    cards.push({
      bg: "radial-gradient(circle at 80% 15%, rgba(255,42,58,.45), transparent 55%), #07070d",
      html: `
        <span class="kicker red">INCOMING TRANSMISSION</span>
        <div class="st-mid">
          <span class="st-sub">Your recap for</span>
          <span class="st-big st-title glitch">${label.replace(" ", "<br>")}</span>
          <span class="st-sub">${active.length} tracker${active.length === 1 ? "" : "s"} · ${days} days logged</span>
        </div>
        <div class="st-tags">${active.map((x) => `<span style="border-color:${x.t.accent};color:${x.t.accent}">${esc(x.t.name)}</span>`).join("")}</div>`,
    });

    for (const { t, pts, prev } of active) {
      const value = aggregate(pts, t.month_agg);
      const avgNow = aggregate(pts, "avg");
      const avgPrev = prev.length ? aggregate(prev, "avg") : null;
      const change = pct(avgNow, avgPrev);
      const top = best(pts, t);
      const better = t.lower_is_better ? change !== null && change < 0 : change !== null && change > 0;
      let extra = "";
      if (t.hasBands) {
        const count = { green: 0, yellow: 0, red: 0 };
        for (const p of pts) {
          const b = band(t, p.v);
          if (b === BAND.green) count.green += 1;
          else if (b === BAND.yellow) count.yellow += 1;
          else if (b === BAND.red) count.red += 1;
        }
        extra = `<div class="st-bands">${["green", "yellow", "red"]
          .map((k) => `<div style="border-color:${BAND[k]}"><b class="mono" style="color:${BAND[k]}">${count[k]}</b><small>${k.toUpperCase()} DAYS</small></div>`)
          .join("")}</div>`;
      } else if (t.mode === "sessions") {
        let mins = 0;
        let n = 0;
        for (const p of pts) {
          mins += t.rawDays[p.key].s;
          n += t.rawDays[p.key].n;
        }
        extra = `<div class="st-bands"><div style="border-color:${t.accent}"><b class="mono">${fmt(n ? mins / n : null, 0)}</b><small>Ø MIN / SESSION</small></div><div style="border-color:${t.accent}"><b class="mono">${fmtV({ unit: "h" }, mins / 60)}</b><small>HOURS IN TOTAL</small></div></div>`;
      }
      const top3 = topLabels(t, pts, 3);
      if (top3.length) extra = `<div class="st-top3"><span class="kicker" style="color:${t.accent}">TOP ${top3.length}</span>${topHtml(t, top3)}</div>`;
      cards.push({
        cls: "stat",
        bg: `radial-gradient(circle at 20% 85%, ${hexA(t.accent, 0.3)}, transparent 60%), #07070d`,
        html: `
          <span class="kicker" style="color:${t.accent}">${esc(t.name).toUpperCase()} // ${label}</span>
          <div class="st-mid">
            <span class="st-sub">${esc(storyPhrase(t))}</span>
            <span class="st-big" style="color:${(t.month_agg === "avg" && band(t, value)) || "#e8f9ff"}">${fmtV(t, value)}<span class="st-unit">${esc(t.unit)}</span></span>
            <span class="st-sub">${t.month_agg === "avg" ? (storyPhrase(t) === "On average" ? "a day" : "a day on average") : ""}${
              change === null ? "" : `${t.month_agg === "avg" ? " · " : ""}<span style="color:${better ? BAND.green : BAND.red}">${signedPct(change)}</span> vs ${r.prevLabel}`
            }</span>
          </div>
          <div class="st-extra">${extra}</div>
          <div class="st-foot"><span class="muted">Best day</span><span class="mono" style="color:${(top && band(t, top.v)) || "#fcee0a"}">${top ? `${fmtV(t, top.v)} ${esc(t.unit)} · ${shortDate(top.key)}` : "–"}</span></div>`,
      });
    }

    // Rhythm of the tracker with the most days.
    const main = [...active].filter((x) => !x.t.lower_is_better).sort((a, b) => b.pts.length - a.pts.length)[0];
    if (main && main.pts.length >= 7) {
      const sums = Array(7).fill(0);
      const cnt = Array(7).fill(0);
      for (const p of main.pts) {
        sums[weekdayIdx(p.date)] += p.v;
        cnt[weekdayIdx(p.date)] += 1;
      }
      const avg = sums.map((x, i) => (cnt[i] ? x / cnt[i] : 0));
      const top = Math.max(...avg);
      const ti = avg.indexOf(top);
      const theDays = main.pts.filter((p) => weekdayIdx(p.date) === ti);
      const bars = avg
        .map(
          (a, i) => `<div class="st-wd"><span class="mono">${main.t.unit === "h" ? fmtV(main.t, a) : fmtAxis(a)}</span><div style="height:${top ? (a / top) * 100 : 0}%;background:${i === ti ? main.t.accent : hexA(main.t.accent, 0.3)};box-shadow:${i === ti ? `0 0 16px ${main.t.accent}` : "none"}"></div><span class="mono muted">${WEEKDAYS[i]}</span></div>`
        )
        .join("");
      cards.push({
        bg: `radial-gradient(circle at 80% 20%, ${hexA(main.t.accent, 0.25)}, transparent 55%), #07070d`,
        html: `
          <span class="kicker" style="color:${main.t.accent}">YOUR RHYTHM // ${esc(main.t.name).toUpperCase()}</span>
          <div class="st-mid">
            <span class="st-big" style="color:${main.t.accent}">${WEEKDAY_NAMES[ti].toUpperCase()}S</span>
            <span class="st-sub">were your strongest days: Ø ${fmtV(main.t, top)} ${esc(main.t.unit)} over ${theDays.length} ${WEEKDAY_NAMES[ti]}s.</span>
          </div>

          <div class="st-chart">${bars}</div>`,
      });
    }

    // Milestones unlocked in the period.
    const startKey = keyOf(r.start);
    const endKey = keyOf(r.end);
    const unlocked = active.flatMap((x) => x.t.ms.events.filter((e) => e.key >= startKey && e.key < endKey).map((e) => ({ e, t: x.t })));
    if (unlocked.length) {
      unlocked.sort((a, b) => (a.e.key < b.e.key ? -1 : 1));
      cards.push({
        bg: "#fcee0a",
        dark: true,
        html: `
          <span class="kicker">UNLOCKED // ${label}</span>
          <div class="st-mid"><span class="st-big">${unlocked.length}</span><span class="st-sub">milestone${unlocked.length === 1 ? "" : "s"} this ${r.unit}</span></div>
          <div class="st-list">${unlocked
            .slice(0, 6)
            .map(({ e, t }) => `<div><span class="mono">${MS_ICON[e.kind]}</span><span>${esc(e.title)}</span><small class="mono">${esc(t.name)} · ${shortDate(e.key)}</small></div>`)
            .join("")}</div>`,
      });
    }

    // XP of the period, and a level-up card if a new level was reached.
    const xp = xpItems(trackers);
    const before = levelOf(xp.filter((x) => x.key < startKey).reduce((a, x) => a + x.xp, 0));
    const earned = xp.filter((x) => x.key >= startKey && x.key < endKey).reduce((a, x) => a + x.xp, 0);
    const after = levelOf(before.xp + earned);
    if (after.level > before.level) {
      cards.push({
        bg: "radial-gradient(circle at 50% 45%, rgba(255,42,58,.45), transparent 60%), #07070d",
        html: `
          <span class="kicker" style="color:#ff2a3a">LEVEL UP // ${label}</span>
          <div class="st-mid">
            <span class="st-sub">You reached</span>
            <span class="st-big glitch" style="color:#ff2a3a">LVL ${pad(after.level)}</span>
            <span class="st-sub">${after.rank !== before.rank ? `New rank: ${after.rank}` : after.rank} · +${after.level - before.level} level${after.level - before.level === 1 ? "" : "s"}</span>
          </div>
          <div class="st-foot"><span class="muted">XP earned</span><span class="mono" style="color:#fcee0a">+${fmt(earned, 0)} XP</span></div>`,
      });
    }

    // Debrief.
    cards.push({
      bg: "radial-gradient(circle at 50% 40%, rgba(178,102,255,.3), transparent 60%), #07070d",
      html: `
        <span class="kicker" style="color:#b266ff">${label} // DEBRIEF</span>
        <div class="st-rows">${active
          .map(({ t, pts }) => {
            const v = aggregate(pts, t.month_agg);
            return `<div><span class="muted">${esc(t.name)}${t.month_agg === "avg" ? " Ø" : ""}</span><span class="mono" style="color:${(t.month_agg === "avg" && band(t, v)) || t.accent}">${fmtV(t, v)} <small>${esc(t.unit)}</small></span></div>`;
          })
          .join("")}<div><span class="muted">XP earned</span><span class="mono" style="color:#ff2a3a">+${fmt(earned, 0)} <small>XP</small></span></div></div>
        <span class="st-sub">END OF TRANSMISSION<br><span style="color:#ff2a3a">LVL ${pad(after.level)} · ${after.rank}</span></span>`,
    });
    return cards;
  }

  _renderStory(trackers) {
    const cards = this._buildStory(trackers, this._story.period);
    this._storyCards = cards;
    const i = Math.min(this._story.idx, cards.length - 1);
    const c = cards[i];
    const segs = cards.map((_, k) => `<div class="${k <= i ? "on" : ""}"></div>`).join("");
    return `
      <div class="story-back" data-act="story-close"></div>
      <div class="story ${c.dark ? "dark" : ""}" style="background:${c.bg}" role="dialog" aria-label="Recap ${esc(this._periodLabel(this._story.period))}">
        <div class="st-segs">${segs}</div>
        <div class="st-top mono"><span>RECAP // ${esc(this._periodLabel(this._story.period)).toUpperCase()}</span><span>${i + 1} / ${cards.length}</span></div>
        <div class="st-body ${c.cls || ""}">${c.html}</div>
        <button class="st-nav st-prev" data-act="story-prev" aria-label="Previous card"></button>
        <button class="st-nav st-next" data-act="story-next" aria-label="Next card"></button>
        <button class="st-close" data-act="story-close" aria-label="Close recap">✕</button>
      </div>`;
  }

  _recordsCard(trackers) {
    const rows = trackers
      .map((t) => {
        const top = best(t.points, t);
        return `
        <div class="rec-row">
          <div class="titles"><span class="rec-t">${esc(t.name)}</span><span class="mono muted small">${top ? longDate(top.key) : "NO DATA YET"}</span></div>
          <span class="mono rec-v" style="color:${top ? colorOf(t, top.v) : t.accent}">${fmtV(t, top ? top.v : null)} <small class="muted">${esc(t.unit)}</small></span>
        </div>`;
      })
      .join("");
    return `<section class="card"><span class="kicker yellow">HALL OF RECORDS · BEST DAYS</span>${rows}</section>`;
  }

  // ---------- detail view ----------

  _renderDetail(t) {
    const today = new Date();
    const pts = t.points;
    const chartTabs = CHARTS.map(
      ([id, label]) => `<button class="tab ${this._chart === id ? "on" : ""}" data-act="chart" data-val="${id}">${label}</button>`
    ).join("");

    const mRange = periodRange("month", this._anchorDate(), t.first);
    const monthNow = today >= mRange.start && today < mRange.end;
    const thisMonth = within(pts, mRange.start, mRange.end);
    const lastMonth = within(pts, mRange.prevStart, mRange.prevEnd);
    const avg = (a) => (a.length ? a.reduce((s, p) => s + p.v, 0) / a.length : null);
    const change = pct(avg(thisMonth), avg(lastMonth));
    const top = best(pts, t);
    const kpis = [
      [monthNow ? `${mRange.label} SO FAR` : mRange.label, fmtV(t, aggregate(thisMonth, t.month_agg)), `${thisMonth.length} days · Ø ${fmtV(t, avg(thisMonth))}`, (t.month_agg === "avg" && band(t, avg(thisMonth))) || "#e8f9ff"],
      [mRange.prevLabel, fmtV(t, aggregate(lastMonth, t.month_agg)), `Ø ${fmtV(t, avg(lastMonth))} / day`, (t.month_agg === "avg" && band(t, avg(lastMonth))) || "#e8f9ff"],
      ["RECORD DAY", fmtV(t, top ? top.v : null), top ? longDate(top.key) : "–", (top && band(t, top.v)) || "#fcee0a"],
      [`${mRange.label} VS ${mRange.prevLabel}`, signedPct(change), "Ø per day", change === null ? "#e8f9ff" : change >= 0 ? "#7dff6a" : "#ff2a3a"],
      [t.first ? `SINCE ${shortDate(keyOf(t.first))}` : "SINCE", fmtV(t, aggregate(pts, t.month_agg)), `${pts.length} days tracked`, t.accent],
      ...this._sessionKpis(t, thisMonth, mRange),
    ]
      .map(([l, v, s, c]) => `<div class="card kpi"><span class="kicker muted">${l}</span><b class="mono" style="color:${c}">${v}</b><small class="muted">${esc(s)}</small></div>`)
      .join("");

    const recent = pts.slice(-120);
    const chart = this._chart === "heatmap" ? this._weekHeat(recent, t) : this._plot(recent, t, this._chart);
    const span = recent.length ? `${shortDate(recent[0].key)} – ${longDate(recent[recent.length - 1].key)} · ${recent.length} DAYS` : "NO DATA YET";

    return `
      <button class="back mono" data-act="back">◂ BACK TO OVERVIEW</button>
      <header class="head">
        <div class="titles">
          <span class="kicker" style="color:${t.accent}">TRACKER // DAY = ${t.mode.toUpperCase()} · MONTH = ${t.month_agg === "avg" ? "AVERAGE" : "SUM"}</span>
          <h1>${esc(t.name).toUpperCase()}</h1>
          <span class="mono muted small">${t.members.length > 1 ? `GROUP · ${t.members.length} sources` : `${esc(t.entity_id)}${t.attribute ? " · " + esc(t.attribute) : ""}`}</span>
        </div>
        <nav class="tabs" aria-label="Chart type">${chartTabs}</nav>
      </header>
      <div class="kpi-grid">${kpis}</div>
      <section class="card" style="--accent:${t.accent}">
        <span class="kicker" style="color:${t.accent}">${span}</span>
        ${chart}
      </section>
      <h2 class="sec">// MILESTONES</h2>
      <div class="grid2">
        <section class="card"><span class="kicker yellow">UNLOCKED · ${t.ms.events.length}</span>${
          t.ms.events.slice(0, 10).map((e) => this._msRow(e, null)).join("") || '<span class="muted">Nothing unlocked yet.</span>'
        }</section>
        <section class="card"><span class="kicker" style="color:#00f0ff">NEXT UP</span>${
          t.ms.streak
            ? `<div class="streak"><div><b class="mono" style="color:#1ded83">${t.ms.streak.current}</b><small class="muted">CURRENT GREEN STREAK</small></div><div><b class="mono">${t.ms.streak.best}</b><small class="muted">BEST${t.ms.streak.bestEnd ? " · UNTIL " + shortDate(t.ms.streak.bestEnd) : ""}</small></div></div>`
            : ""
        }${t.ms.next.map((n) => this._progressRow(n, null)).join("") || '<span class="muted">No targets yet.</span>'}${
          t.hasBands ? "" : '<span class="muted small">Set colour limits under Configure → Edit a tracker to get green-day streaks.</span>'
        }</section>
      </div>
      ${(() => {
        const items = topLabels(t, within(pts, mRange.start, mRange.end), 5);
        return items.length
          ? `<h2 class="sec">// TOP · ${mRange.label}</h2><section class="card">${topHtml(t, items)}</section>`
          : "";
      })()}
      <h2 class="sec">// PATTERNS</h2>
      <div class="grid2">
        ${this._weekdayCard(pts, t)}
        ${this._monthsCard(pts, t)}
      </div>`;
  }

  // Extra numbers for trackers in sessions mode: average and longest session.
  _sessionKpis(t, monthPoints, mRange) {
    if (t.mode !== "sessions") return [];
    let minutes = 0, count = 0, longest = null;
    for (const p of monthPoints) {
      const agg = t.rawDays[p.key];
      minutes += agg.s;
      count += agg.n;
      if (!longest || agg.mx > longest.v) longest = { v: agg.mx, key: p.key };
    }
    return [
      [`Ø SESSION · ${mRange.label}`, count ? `${fmt(minutes / count, 0)} min` : "–", `${fmt(minutes, 0)} min in total`, "#e8f9ff"],
      [`LONGEST · ${mRange.label}`, longest ? `${fmt(longest.v, 0)} min` : "–", longest ? longDate(longest.key) : "–", "#fcee0a"],
    ];
  }

  // Bar or line chart with a value grid, an average line, month marks and hover tips.
  _plot(points, t, kind) {
    if (!points.length) return `<div class="empty">NO DATA YET</div>`;
    const max = Math.max(...points.map((p) => p.v));
    const lines = bandLines(t);
    const scale = niceScale(Math.max(max, ...lines.map((l) => l.v)));
    const avg = points.reduce((a, p) => a + p.v, 0) / points.length;
    const recKey = best(points, t)?.key;
    const y = (v) => (scale.top ? (v / scale.top) * 100 : 0);
    const grid = scale.ticks
      .map((v) => `<div class="gline" style="bottom:${y(v)}%"></div>`)
      .join("");
    const labels = scale.ticks
      .map((v) => `<span class="ylab" style="bottom:${y(v)}%">${fmtAxis(v)}</span>`)
      .join("");
    const avgLine =
      `<div class="avgline" style="bottom:${y(avg)}%"></div>` +
      lines.map((l) => `<div class="bandline" style="bottom:${y(l.v)}%;border-color:${l.c}"></div>`).join("");
    let marks = "";
    if (kind === "line" && points.length > 1) {
      const X = (i) => ((i / (points.length - 1)) * 1000).toFixed(1);
      const Y = (v) => (260 - (y(v) / 100) * 260).toFixed(1);
      const raw = points.map((p, i) => `${X(i)},${Y(p.v)}`).join(" ");
      const smooth = points
        .map((_, i) => {
          const w = points.slice(Math.max(0, i - 6), i + 1);
          return `${X(i)},${Y(w.reduce((a, p) => a + p.v, 0) / w.length)}`;
        })
        .join(" ");
      // Invisible hover strips, one per day, on top of the lines.
      const strips = points
        .map((p) => `<div class="strip" data-tip="${esc(this._tip(p, t))}"></div>`)
        .join("");
      marks = `
        <svg class="lines" viewBox="0 0 1000 260" preserveAspectRatio="none" aria-hidden="true">
          <polyline points="${raw}" fill="none" stroke="${hexA(t.accent, 0.4)}" stroke-width="1.5" vector-effect="non-scaling-stroke"></polyline>
          <polyline points="${smooth}" fill="none" stroke="${t.accent}" stroke-width="3" vector-effect="non-scaling-stroke"></polyline>
        </svg>
        <div class="bars strips">${strips}</div>`;
    } else {
      const bars = points
        .map((p) => {
          const rec = p.key === recKey ? (t.hasBands ? "recb" : "rec") : "";
          return `<div class="bar ${rec}" data-tip="${esc(this._tip(p, t))}" style="height:${Math.max(0.5, y(p.v))}%;background:${rec === "rec" ? "" : colorOf(t, p.v)}"></div>`;
        })
        .join("");
      marks = `<div class="bars">${bars}</div>`;
    }
    const legend = `<div class="legend mono muted small">${
      kind === "line" ? `<span style="color:${t.accent}">━ 7-DAY AVERAGE</span><span>─ DAILY</span>` : ""
    }<span style="color:#e8f9ff">┄ Ø ${fmtV(t, avg)} ${esc(t.unit)} OVER THESE ${points.length} DAYS</span>${lines
      .map((l) => `<span style="color:${l.c}">┄ ${fmtV(t, l.v)}</span>`)
      .join("")}</div>`;
    return `
      <div class="plot" role="img" aria-label="${esc(t.name)} per day, ${points.length} days, average ${fmtV(t, avg)}">
        <div class="yaxis mono">${labels}</div>
        <div class="area">${grid}${avgLine}${marks}</div>
      </div>
      ${this._xAxis(points)}
      ${legend}`;
  }

  _tip(p, t) {
    const day = WEEKDAY_NAMES[weekdayIdx(p.date)].slice(0, 3);
    let text = `${day} ${longDate(p.key)} · ${fmtV(t, p.v)} ${t.unit}`;
    if (t.mode === "sessions") {
      const agg = t.rawDays[p.key];
      if (agg) text += ` · ${fmt(agg.s, 0)} min`;
    }
    return text.trim();
  }

  // Date marks under a chart: first day, the 1st of every month, last day.
  _xAxis(points) {
    const n = points.length;
    const pos = (i) => (n > 1 ? ((i + 0.5) / n) * 100 : 50);
    const marks = [];
    points.forEach((p, i) => {
      if (p.date.getDate() === 1) marks.push(`<span class="xlab" style="left:${pos(i)}%">${MONTHS[p.date.getMonth()]}</span>`);
    });
    return `
      <div class="xaxis mono muted small">
        <span class="xend">${shortDate(points[0].key)}</span>
        <div class="xmarks">${marks.join("")}</div>
        <span class="xend">${shortDate(points[n - 1].key)}</span>
      </div>`;
  }

  _weekHeat(points, t) {
    if (!points.length) return `<div class="empty">NO DATA YET</div>`;
    const byKey = new Map(points.map((p) => [p.key, p.v]));
    const max = Math.max(...points.map((p) => p.v)) || 1;
    const start = addDays(points[0].date, -weekdayIdx(points[0].date));
    const end = points[points.length - 1].date;
    let cols = "";
    for (let w = new Date(start); w <= end; w = addDays(w, 7)) {
      let col = "";
      for (let i = 0; i < 7; i++) {
        const d = addDays(w, i);
        const v = byKey.get(keyOf(d));
        const b = band(t, v);
        const style =
          v === undefined
            ? "background:rgba(255,255,255,.02)"
            : b
              ? `background:${hexA(b, 0.8)}`
              : `background:${hexA(t.accent, 0.08 + (v / max) * 0.82)}`;
        col += `<div class="wcell" style="${style}" data-tip="${WEEKDAY_NAMES[i].slice(0, 3)} ${longDate(keyOf(d))} · ${v === undefined ? "no data" : fmtV(t, v) + " " + esc(t.unit)}"></div>`;
      }
      cols += `<div class="wcol">${col}</div>`;
    }
    const labels = WEEKDAYS.map((w) => `<span>${w}</span>`).join("");
    return `<div class="wheat"><div class="wlabels mono muted small">${labels}</div><div class="wcols">${cols}</div></div>`;
  }

  _weekdayCard(points, t) {
    const sums = Array(7).fill(0);
    const cnt = Array(7).fill(0);
    for (const p of points) {
      const w = weekdayIdx(p.date);
      sums[w] += p.v;
      cnt[w] += 1;
    }
    const avg = sums.map((s, i) => (cnt[i] ? s / cnt[i] : null));
    const valid = avg.filter((a) => a !== null);
    const max = valid.length ? Math.max(...valid) : 0;
    const min = valid.length ? Math.min(...valid) : 0;
    const bars = avg
      .map(
        (a, i) => `
        <div class="wd-col">
          <span class="mono small">${fmtV(t, a)}</span>
          <div class="wd-bar" data-tip="${WEEKDAY_NAMES[i]} · Ø ${fmtV(t, a)} ${esc(t.unit)} over ${cnt[i]} days" style="height:${a === null || !max ? 0 : (a / max) * 100}%;background:${t.hasBands ? band(t, a) || "transparent" : a === max ? "#fcee0a" : hexA(t.accent, 0.55)}"></div>
          <span class="mono small muted">${WEEKDAYS[i]}</span>
        </div>`
      )
      .join("");
    const note =
      valid.length < 2
        ? "Not enough data yet."
        : t.lower_is_better
          ? `${WEEKDAY_NAMES[avg.indexOf(min)]} is your best day (lowest), ${WEEKDAY_NAMES[avg.indexOf(max)]} your worst.`
          : `${WEEKDAY_NAMES[avg.indexOf(max)]} is your strongest day, ${WEEKDAY_NAMES[avg.indexOf(min)]} your weakest.`;
    return `<section class="card"><span class="kicker" style="color:${t.accent}">Ø BY WEEKDAY</span><div class="wd-chart">${bars}</div><span class="muted">${note}</span></section>`;
  }

  _monthsCard(points, t) {
    const months = new Map();
    for (const p of points) {
      const k = p.key.slice(0, 7);
      if (!months.has(k)) months.set(k, []);
      months.get(k).push(p);
    }
    const keys = [...months.keys()].sort().reverse().slice(0, 12);
    const vals = keys.map((k) => aggregate(months.get(k), t.month_agg));
    const perDay = keys.map((k) => aggregate(months.get(k), "avg"));
    const max = Math.max(0, ...vals);
    const rows = keys
      .map(
        (k, i) => `
        <div class="m-row">
          <span class="mono small m-l">${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}</span>
          <div class="m-track"><div style="width:${max ? (vals[i] / max) * 100 : 0}%;background:${t.hasBands ? band(t, perDay[i]) : vals[i] === max ? "#fcee0a" : t.accent}"></div></div>
          <span class="mono m-v">${fmtV(t, vals[i])}</span>
          <span class="mono small muted m-d">${months.get(k).length} d</span>
        </div>`
      )
      .join("");
    return `<section class="card"><span class="kicker" style="color:${t.accent}">MONTHS · ${t.month_agg === "avg" ? "AVERAGE" : "TOTAL"}</span>${rows || '<span class="muted">No data yet.</span>'}</section>`;
  }
}

// Colour of a value by the tracker's limits, or null when it has none.
function band(t, v) {
  if (v === null || v === undefined || !t.hasBands) return null;
  const lo = t.band_low ?? -Infinity;
  const hi = t.band_high ?? Infinity;
  if (t.lower_is_better) return v < lo ? BAND.green : v < hi ? BAND.yellow : BAND.red;
  return v < lo ? BAND.red : v < hi ? BAND.yellow : BAND.green;
}

const colorOf = (t, v) => band(t, v) || t.accent;

// ---------- vital score ----------
// Trackers with both colour limits count: red gives 0–33 points, yellow 33–66, green 66–100,
// sliding within each band. Above the green limit, full points are reached one band-width further.
const inVital = (t) => t.band_low != null && t.band_high != null && t.band_high > t.band_low;

function vitalPoints(t, v) {
  const lo = t.band_low;
  const hi = t.band_high;
  const w = hi - lo;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  if (t.lower_is_better) {
    if (v < lo) return 66 + 34 * clamp((lo - v) / w);
    if (v < hi) return 66 - 33 * ((v - lo) / w);
    return 33 - 33 * clamp((v - hi) / w);
  }
  if (v < lo) return 33 * clamp(v / lo);
  if (v < hi) return 33 + 33 * ((v - lo) / w);
  return 66 + 34 * clamp((v - hi) / w);
}

const vitalBand = (score) => (score >= 70 ? BAND.green : score >= 40 ? BAND.yellow : BAND.red);

// Breakdown by label (e.g. hours per game) over some days, biggest first.
function topLabels(t, points, n = 3) {
  if (!t.showTop) return []; // a single raw state ("playing") is no list
  const sums = new Map();
  for (const p of points) {
    const b = (t.rawDays[p.key] || {}).b;
    if (!b) continue;
    for (const [label, v] of Object.entries(b)) sums.set(label, (sums.get(label) || 0) + v);
  }
  const unit = t.mode === "time" ? 60 : 1; // time is stored in minutes, shown in hours
  return [...sums.entries()]
    .map(([label, v]) => ({ label, v: v / unit }))
    .sort((a, b) => b.v - a.v)
    .slice(0, n);
}

function topHtml(t, items) {
  if (!items.length) return "";
  const max = items[0].v || 1;
  const fmtItem = (v) => (t.mode === "time" ? `${fmtV({ unit: "h" }, v)} h` : `${fmt(v, 0)} min`);
  return `<div class="top3">${items
    .map(
      (x, i) => `
      <div class="top-row">
        <span class="mono top-n" style="color:${t.accent}">${i + 1}</span>
        <div class="top-main"><span class="top-l">${esc(x.label)}</span><div class="top-bar"><div style="width:${(x.v / max) * 100}%;background:${t.accent}"></div></div></div>
        <span class="mono top-v">${fmtItem(x.v)}</span>
      </div>`
    )
    .join("")}</div>`;
}

// Words before the big number on a tracker's recap card.
function storyPhrase(t) {
  if (t.phrase) return t.phrase;
  const unit = (t.unit || "").toLowerCase();
  if (t.mode === "sessions") return "You had";
  if (unit === "steps") return "You walked";
  if (unit === "km") return "You drove";
  if (unit === "scrobbles") return "You scrobbled";
  return t.month_agg === "avg" ? "On average" : "In total";
}

// The limits as chart lines, each in the colour of the zone that starts there.
function bandLines(t) {
  const out = [];
  if (t.band_low != null) out.push({ v: t.band_low, c: BAND.yellow });
  if (t.band_high != null) out.push({ v: t.band_high, c: t.lower_is_better ? BAND.red : BAND.green });
  return out;
}

// ---------- milestones ----------

const STREAK_TIERS = [3, 7, 14, 30, 60, 100, 200, 365];
const MIN_DAYS_FOR_RECORDS = 7; // no "new record" noise while the history is still short

// Round totals (1, 2, 5 × 10^n) starting at roughly ten typical days.
function totalTiers(points, upTo) {
  const sorted = points.map((p) => p.v).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] || 1;
  const base = Math.max(1, median * 10);
  const tiers = [];
  for (let mag = 10 ** Math.floor(Math.log10(base)); tiers.length < 60; mag *= 10) {
    for (const m of [1, 2, 5]) {
      const v = m * mag;
      if (v < base) continue;
      tiers.push(v);
      if (v > upTo) return tiers;
    }
  }
  return tiers;
}

// Walk the cumulative sum and note the day each tier was passed.
function totalEvents(points, tiers, label, t) {
  const events = [];
  let sum = 0;
  let i = 0;
  for (const p of points) {
    sum += p.v;
    while (i < tiers.length && sum >= tiers[i]) {
      events.push({ key: p.key, kind: "total", title: `${label}${fmtBig(tiers[i])} ${t.unit}`, value: tiers[i] });
      i += 1;
    }
  }
  const next = i < tiers.length ? { target: tiers[i], current: sum, title: `${label}${fmtBig(tiers[i])} ${t.unit}` } : null;
  return { events, next, sum };
}

const isGreen = (t, v) => t.hasBands && band(t, v) === BAND.green;

function milestones(t, today) {
  const pts = t.points;
  const events = [];
  const next = [];
  if (!pts.length) return { events, next, streak: null };
  const todayKey = keyOf(today);

  // 1. Totals, all time and (once there is history from earlier years) this year.
  //    Not for trackers where less is better (piling up screen time is no milestone),
  //    nor for averaged ones (2.000 hours of sleep in total says nothing).
  if (!t.lower_is_better && t.month_agg !== "avg") {
  const allTime = totalEvents(pts, totalTiers(pts, pts.reduce((a, p) => a + p.v, 0)), "", t);
  events.push(...allTime.events);
  if (allTime.next) next.push({ ...allTime.next, kind: "total" });
  const year = today.getFullYear();
  if (pts[0].date.getFullYear() < year) {
    const yearPts = pts.filter((p) => p.date.getFullYear() === year);
    if (yearPts.length) {
      const yr = totalEvents(yearPts, totalTiers(pts, yearPts.reduce((a, p) => a + p.v, 0)), `${year}: `, t);
      events.push(...yr.events);
      if (yr.next) next.push({ ...yr.next, kind: "total" });
    }
  }
  }

  // 2. Records: a new best day, a new best (finished) month.
  let bestDay = null;
  pts.forEach((p, i) => {
    if (t.lower_is_better && p.key === todayKey) return; // today is still running
    if (bestDay !== null && i >= MIN_DAYS_FOR_RECORDS && isBetter(t, p.v, bestDay)) {
      events.push({ key: p.key, kind: "record", title: `New best day: ${fmtV(t, p.v)} ${t.unit}`, value: p.v });
    }
    if (bestDay === null || isBetter(t, p.v, bestDay)) bestDay = p.v;
  });
  const months = new Map();
  for (const p of pts) {
    const k = p.key.slice(0, 7);
    if (!months.has(k)) months.set(k, []);
    months.get(k).push(p);
  }
  const thisMonth = todayKey.slice(0, 7);
  let bestMonth = null;
  [...months.keys()].sort().forEach((k, i) => {
    if (k === thisMonth) return;
    const v = aggregate(months.get(k), t.month_agg);
    if (bestMonth !== null && i >= 1 && isBetter(t, v, bestMonth)) {
      const last = months.get(k)[months.get(k).length - 1].key;
      events.push({ key: last, kind: "record", title: `Best month yet: ${MONTHS[Number(k.slice(5, 7)) - 1]} · ${fmtV(t, v)} ${t.unit}`, value: v });
    }
    if (bestMonth === null || isBetter(t, v, bestMonth)) bestMonth = v;
  });

  // 3. Streaks of green days in a row (needs colour limits). Days without data break a streak.
  let streak = null;
  if (t.hasBands) {
    let run = 0;
    let bestRun = 0;
    let bestEnd = null;
    let prev = null;
    for (const p of pts) {
      const consecutive = prev && Math.round((p.date - prev) / 86400000) === 1;
      if (isGreen(t, p.v)) {
        run = consecutive || run === 0 ? run + 1 : 1;
        if (STREAK_TIERS.includes(run)) events.push({ key: p.key, kind: "streak", title: `${run} green days in a row`, value: run });
        if (run > bestRun) {
          bestRun = run;
          bestEnd = p.key;
        }
      } else if (p.key !== todayKey) {
        run = 0; // today still counts as open
      }
      prev = p.date;
    }
    // A streak is still alive if it reaches yesterday (today may still turn green).
    const lastGreen = [...pts].reverse().find((p) => isGreen(t, p.v));
    const gap = lastGreen ? Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()) - lastGreen.date) / 86400000) : 99;
    const current = gap <= 1 ? run : 0;
    streak = { current, best: bestRun, bestEnd };
    const target = STREAK_TIERS.find((x) => x > current);
    if (target) next.push({ kind: "streak", target, current, title: `${target} green days in a row` });
  }

  events.sort((a, b) => (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
  return { events, next, streak };
}

// ---------- level & XP ----------
// XP come from showing up and from good days, never from raw amounts:
// +10 per tracker and day with data, +30 for a green day, +10 for a yellow one,
// +100 per unlocked milestone.
const XP_DAY = 10;
const XP_BAND = { [BAND.green]: 30, [BAND.yellow]: 10 };
const XP_MILESTONE = 100;
const RANKS = [[1, "STREET KID"], [5, "PUNK"], [10, "MERC"], [15, "SOLO"], [20, "NETRUNNER"], [25, "FIXER"], [30, "LEGEND"]];

function xpItems(trackers) {
  const items = [];
  for (const t of trackers) {
    for (const p of t.points) items.push({ key: p.key, xp: XP_DAY + (XP_BAND[band(t, p.v)] || 0) });
    for (const e of t.ms.events) items.push({ key: e.key, xp: XP_MILESTONE });
  }
  return items;
}

// XP needed to get from level n to n+1 grows with every level.
const xpStep = (n) => 200 + 50 * n * n;

function levelOf(xp) {
  let level = 1;
  let floor = 0;
  while (xp >= floor + xpStep(level)) {
    floor += xpStep(level);
    level += 1;
  }
  const rank = [...RANKS].reverse().find(([from]) => level >= from)[1];
  return { level, rank, xp, into: xp - floor, need: xpStep(level) };
}

function fmtBig(v) {
  if (v >= 1e6) return `${fmt(v / 1e6, 1)} Mio.`;
  return fmt(v, 0);
}

const MS_ICON = { total: "Σ", record: "▲", streak: "≫" };
const MS_COLOR = { total: "#00f0ff", record: "#fcee0a", streak: "#1ded83" };

// Round axis steps (1, 2, 2.5, 5 × 10^n) with 3–5 grid lines above zero.
function niceScale(max) {
  if (!max || max <= 0) return { top: 1, ticks: [0, 1] };
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { top, ticks };
}

function fmtAxis(v) {
  if (v >= 10000) return `${fmt(v / 1000, 0)}k`;
  if (v >= 1000) return `${fmt(v / 1000, 1)}k`;
  return fmt(v);
}

function hexA(hex, a) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a.toFixed(2)})`;
}

const STYLE = `
:host{display:block;min-height:100%;background:var(--cp-dark,var(--primary-background-color,#07070d));color:var(--primary-text-color,#e8f9ff);
  --red:var(--cp-red,var(--primary-color,#ff2a3a));--cyan:var(--cp-cyan,var(--accent-color,#00f0ff));--yellow:var(--cp-yellow,#fcee0a);
  --card:var(--secondary-background-color,#0d0d16);--line:rgba(0,240,255,.25);--muted:var(--secondary-text-color,#7a8aa0);
  font-family:Rajdhani,var(--ha-font-family-body,sans-serif)}
*{box-sizing:border-box}
.page{padding:32px 40px 56px;position:relative}
.wrap{max-width:1344px;margin:0 auto;display:flex;flex-direction:column;gap:24px}
.menu{position:absolute;top:12px;left:12px;width:44px;height:44px;background:transparent;border:1px solid var(--line);color:var(--cyan);font-size:22px;cursor:pointer}
.mono{font-family:'Share Tech Mono',ui-monospace,monospace}
.muted{color:var(--muted)}
.small{font-size:13px}
.red{color:var(--red)}.yellow{color:var(--yellow)}
.kicker{font-family:'Share Tech Mono',ui-monospace,monospace;font-size:13px;letter-spacing:.2em}
.titles{display:flex;flex-direction:column;gap:4px;min-width:0}
.head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:20px;border-bottom:1px solid rgba(0,240,255,.18);padding-bottom:20px}
h1{margin:0;font-size:60px;line-height:1;font-weight:700;letter-spacing:.08em}
.glitch{text-shadow:3px 0 0 rgba(255,42,58,.75),-3px 0 0 rgba(0,240,255,.6)}
.tabs{display:flex;flex-wrap:wrap;gap:8px}
.title-row{display:flex;align-items:center;flex-wrap:wrap;gap:12px 24px}
.pnav{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ptitle{font-size:24px;letter-spacing:.12em;color:var(--cyan)}
.pbtn{width:40px;height:40px;background:transparent;border:1px solid var(--line);color:var(--cyan);font-size:18px;cursor:pointer}
.pbtn:hover:not([disabled]){border-color:var(--cyan)}
.pbtn[disabled]{opacity:.25;cursor:default}
.pnow{background:transparent;border:1px solid var(--yellow);color:var(--yellow);font-size:12px;letter-spacing:.15em;padding:0 12px;height:40px;cursor:pointer}
.tab{background:transparent;border:1px solid var(--line);color:var(--muted);font:600 15px Rajdhani,sans-serif;letter-spacing:.12em;padding:10px 18px;min-height:44px;cursor:pointer}
.tab:hover{color:var(--cyan)}
.tab.on{background:rgba(0,240,255,.12);color:var(--cyan);border-color:var(--cyan)}
.sec{display:flex;align-items:center;gap:16px;margin:8px 0 0;color:var(--red);font:700 16px Rajdhani,sans-serif;letter-spacing:.32em}
.sec::after{content:'';flex:1;height:1px;background:linear-gradient(90deg,rgba(255,42,58,.8),transparent)}
.card{position:relative;background-color:var(--card);border:1px solid var(--line);padding:22px;display:flex;flex-direction:column;gap:14px;
  clip-path:polygon(0 0,100% 0,100% calc(100% - 16px),calc(100% - 16px) 100%,0 100%);
  background-image:linear-gradient(-45deg,transparent 46%,rgba(0,240,255,.55) 46%,rgba(0,240,255,.55) 54%,transparent 54%),linear-gradient(180deg,rgba(0,240,255,.05),transparent 40%);
  background-repeat:no-repeat;background-position:right bottom,0 0;background-size:16px 16px,100% 100%}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:20px}
.tile{transition:border-color .15s;padding:16px 18px;gap:10px}
.tile:hover{border-color:var(--accent)}
.tile-hit{position:absolute;inset:0;background:transparent;border:0;cursor:pointer;z-index:1}
.tile-hit:focus-visible{outline:2px solid var(--cyan);outline-offset:-4px}
.tile-top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
.big-row{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.big{font-family:Rajdhani,sans-serif;font-weight:700;font-size:38px;line-height:1;font-variant-numeric:tabular-nums}
.kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.kpis b{display:block;font-size:17px;font-weight:400}
.kpis small{color:var(--muted);font-size:11px;letter-spacing:.06em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.spark{position:relative;z-index:2;height:44px;display:flex;align-items:flex-end;gap:3px;border-bottom:1px solid var(--line)}
.bar{flex:1;min-width:1px;background:var(--accent,var(--cyan));opacity:.6}
.bar.rec{background:var(--yellow);opacity:1;box-shadow:0 0 10px var(--yellow)}
.bar.recb{opacity:1;box-shadow:0 0 0 1px #fff,0 0 12px rgba(255,255,255,.6)}
.bar.future{opacity:.15}
.heat{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
.wd{font-size:11px;color:var(--muted);text-align:center}
.hcell{cursor:crosshair;height:40px;border:1px solid;display:flex;align-items:flex-start;justify-content:flex-end;padding:3px;font-size:10px}
select{background:var(--card);color:var(--primary-text-color,#e8f9ff);border:1px solid var(--line);padding:8px 10px;font:500 14px Rajdhani,sans-serif;min-height:40px;max-width:100%}
.rec-row{display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid rgba(0,240,255,.12);padding:6px 0}
.rec-t{font-size:18px;font-weight:600}
.rec-v{font-size:24px;white-space:nowrap}
.back{align-self:flex-start;background:transparent;border:0;color:var(--cyan);letter-spacing:.2em;font-size:14px;padding:10px 0;cursor:pointer;min-height:44px}
.kpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px}
.kpi{gap:4px;padding:18px 20px}
.kpi b{font-size:32px;font-weight:400}
.plot{display:flex;gap:10px;height:280px}
.yaxis{position:relative;width:44px;flex:none;font-size:11px;color:var(--muted)}
.ylab{position:absolute;right:0;transform:translateY(50%)}
.area{position:relative;flex:1;border-bottom:1px solid var(--line);border-left:1px solid var(--line)}
.gline{position:absolute;left:0;right:0;border-top:1px solid rgba(0,240,255,.08)}
.avgline{position:absolute;left:0;right:0;border-top:1px dashed rgba(232,249,255,.55);z-index:2;pointer-events:none}
.bars{position:absolute;inset:0 0 0 2px;display:flex;align-items:flex-end;gap:2px}
.bars .bar{opacity:.7;cursor:crosshair}
.bars .bar:hover{opacity:1;filter:brightness(1.3)}
.bars .bar.rec,.bars .bar.recb{opacity:1}
.bandline{position:absolute;left:0;right:0;border-top:1px dashed;opacity:1;z-index:2;pointer-events:none}
.strips{align-items:stretch;gap:0;z-index:3}
.strip{flex:1;cursor:crosshair}
.strip:hover{background:rgba(255,255,255,.06)}
.lines{position:absolute;inset:0;width:100%;height:100%}
.legend{display:flex;gap:20px;flex-wrap:wrap;padding-left:54px}
.xaxis{display:flex;align-items:center;gap:8px;padding-left:54px}
.xmarks{position:relative;flex:1;height:16px}
.xlab{position:absolute;transform:translateX(-50%);color:var(--cyan)}
.xlab::before{content:'';position:absolute;left:50%;top:-6px;height:5px;border-left:1px solid var(--line)}
.tip{position:fixed;z-index:10;pointer-events:none;background:#07070d;color:var(--cyan);border:1px solid var(--cyan);padding:6px 10px;font-size:13px;white-space:nowrap;box-shadow:0 0 12px rgba(0,240,255,.25)}
.spark .bar{cursor:crosshair}
.spark .bar:hover{opacity:1}
.wheat{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px}
.wlabels{display:flex;flex-direction:column;gap:4px}
.wlabels span{height:22px;line-height:22px}
.wcols{display:flex;gap:4px}
.wcol{display:flex;flex-direction:column;gap:4px}
.wcell{width:22px;height:22px;border:1px solid rgba(0,240,255,.15)}
.wd-chart{height:160px;display:flex;align-items:flex-end;gap:10px}
.wd-col{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:6px;min-width:0}
.wd-bar{width:100%;cursor:crosshair}
.m-row{display:grid;grid-template-columns:84px 1fr 96px 44px;align-items:center;gap:12px}
.m-track{height:10px;background:rgba(255,255,255,.05)}
.m-track div{height:100%}
.m-v{font-size:18px;text-align:right}
.m-d{text-align:right}
.ms-row{display:flex;align-items:center;gap:14px;border-bottom:1px solid rgba(0,240,255,.12);padding:6px 0}
.ms-ico{width:34px;height:34px;flex:none;display:flex;align-items:center;justify-content:center;border:1px solid;font-size:17px}
.ms-t{font-size:17px;font-weight:600}
.nx-row{display:flex;flex-direction:column;gap:4px;padding:4px 0}
.nx-top{display:flex;justify-content:space-between;gap:12px}
.nx-track{height:6px;background:rgba(255,255,255,.06)}
.nx-track div{height:100%}
.streak{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.streak b{display:block;font-size:30px;font-weight:400}
.streak small{font-size:11px;letter-spacing:.08em}
.card.player{flex-direction:row;flex-wrap:wrap;gap:24px 32px;align-items:center;padding:20px 26px;margin-bottom:22px;
  background:linear-gradient(90deg,rgba(255,42,58,.14),rgba(13,13,22,.95) 45%);border-color:rgba(255,42,58,.45)}
.pl-id{display:flex;align-items:center;gap:18px}
.pl-lvl{width:76px;height:76px;background:var(--red);color:#07070d;display:flex;flex-direction:column;align-items:center;justify-content:center}
.pl-lvl span{font-size:11px;letter-spacing:.2em}
.pl-lvl b{font-family:Rajdhani,sans-serif;font-size:36px;line-height:1}
.pl-xp{display:flex;flex-direction:column;gap:6px;min-width:260px}
.pl-rank{font-size:24px;font-weight:700;letter-spacing:.08em}
.pl-track{height:10px;background:rgba(255,255,255,.06);border:1px solid rgba(255,42,58,.4)}
.pl-track div{height:100%;background:var(--red);box-shadow:0 0 12px var(--red)}
.pl-boxes{display:flex;flex-wrap:wrap;gap:12px;flex:1;justify-content:flex-end}
.pl-box{border:1px solid;padding:10px 16px;display:flex;flex-direction:column;gap:2px;min-width:180px;max-width:280px}
.pl-k{font-size:12px;letter-spacing:.15em}
.pl-v{font-size:18px;font-weight:700}
.views{display:flex;gap:0;margin:0 0 22px;border-bottom:1px solid var(--line)}
.view{background:transparent;border:0;border-bottom:3px solid transparent;color:var(--muted);font:700 17px Rajdhani,sans-serif;letter-spacing:.2em;padding:12px 22px 10px;min-height:44px;cursor:pointer}
.view span{font-size:13px;margin-left:6px;color:var(--yellow,#fcee0a)}
.view.on{color:#e8f9ff;border-bottom-color:var(--red)}
.view:hover{color:#e8f9ff}
.ms-scroll{max-height:640px;overflow-y:auto;display:flex;flex-direction:column;gap:inherit;padding-right:6px;scrollbar-width:thin;scrollbar-color:rgba(0,240,255,.4) transparent}
.rank-on{background:rgba(255,42,58,.08)}
.cut{clip-path:polygon(0 0,100% 0,100% calc(100% - 16px),calc(100% - 16px) 100%,0 100%)}
.banner{background:var(--yellow);color:#07070d;padding:18px 26px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:16px}
.banner .kicker{color:#07070d}
.banner-t{font-size:28px;font-weight:700;letter-spacing:.03em}
.banner-ctl{display:flex;gap:10px;flex-wrap:wrap}
.banner select{background:#07070d;color:var(--yellow);border-color:#07070d}
.play{background:transparent;border:2px solid #07070d;color:#07070d;font:700 18px Rajdhani,sans-serif;letter-spacing:.12em;padding:8px 18px;min-height:44px;cursor:pointer}
.play:hover{background:#07070d;color:var(--yellow)}
.story-back{position:fixed;inset:0;background:rgba(0,0,0,.78);backdrop-filter:blur(6px);z-index:20}
.story{position:fixed;z-index:21;top:50%;left:50%;transform:translate(-50%,-50%);width:min(430px,94vw);height:min(780px,92vh);color:#e8f9ff;overflow:hidden;
  clip-path:polygon(0 0,100% 0,100% calc(100% - 24px),calc(100% - 24px) 100%,0 100%);border:1px solid rgba(0,240,255,.3)}
.story.dark{color:#07070d}
.story.dark .kicker,.story.dark .st-sub,.story.dark .st-top{color:#07070d}
.st-segs{position:absolute;top:16px;left:20px;right:20px;display:flex;gap:5px;z-index:3}
.st-segs div{flex:1;height:3px;background:rgba(122,138,160,.35)}
.st-segs div.on{background:currentColor}
.st-top{position:absolute;top:28px;left:20px;right:20px;display:flex;justify-content:space-between;font-size:12px;letter-spacing:.2em;color:var(--muted);z-index:3}
.st-body{position:absolute;inset:0;padding:86px 30px 44px;display:flex;flex-direction:column;justify-content:space-between;gap:18px}
.st-mid{display:flex;flex-direction:column;gap:10px}
.st-body.stat{justify-content:flex-start;gap:0}
.st-body.stat .st-mid{margin-top:110px;min-height:190px;justify-content:flex-start}
.st-body.stat .st-extra{margin-top:24px}
.st-body.stat .st-foot{margin-top:auto}
.st-big{font-family:Rajdhani,sans-serif;font-size:80px;line-height:.95;font-weight:700;letter-spacing:.01em;white-space:nowrap;overflow:hidden;font-variant-numeric:tabular-nums}
.st-unit{font-size:30px;font-weight:600;margin-left:10px;opacity:.85;white-space:nowrap;word-break:normal}
.st-chips{display:flex;flex-wrap:wrap;gap:6px}
.st-chips span{border:1px solid;padding:4px 8px;font:500 14px 'Share Tech Mono',monospace}
.st-chips span b{font-weight:400;margin-left:4px}
.st-chips span.on{background:var(--yellow);color:#07070d;border-color:var(--yellow)}
.st-sub{font-size:22px;font-weight:600}
.st-title{font-size:58px;white-space:normal}
.st-tags{display:flex;flex-wrap:wrap;gap:8px}
.st-tags span{border:1px solid;padding:4px 10px;font:600 14px Rajdhani,sans-serif;letter-spacing:.1em}
.st-bands{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:10px}
.st-bands div{border:1px solid;padding:10px 12px;display:flex;flex-direction:column}
.st-bands b{font-size:30px;font-weight:400}
.st-bands small{font-size:11px;letter-spacing:.1em;opacity:.8}
.st-foot{display:flex;justify-content:space-between;font-size:18px;border-top:1px solid rgba(0,240,255,.2);padding-top:12px}
.st-chart{height:190px;display:flex;align-items:flex-end;gap:8px}
.st-wd{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:6px;font-size:12px}
.st-wd div{width:100%}
.st-list{display:flex;flex-direction:column;gap:8px}
.st-list div{display:grid;grid-template-columns:22px 1fr;column-gap:8px;font-size:17px;font-weight:600}
.st-list small{grid-column:2;font-size:12px;opacity:.75}
.st-rows{display:flex;flex-direction:column;gap:14px}
.st-rows div{display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid rgba(0,240,255,.18);padding-bottom:8px;font-size:20px}
.st-rows .mono{font-size:30px}
.st-rows small{font-size:14px;color:var(--muted)}
.st-nav{position:absolute;top:60px;bottom:0;width:50%;background:transparent;border:0;cursor:pointer;z-index:2}
.st-prev{left:0}.st-next{right:0}
.st-close{position:absolute;top:44px;right:14px;z-index:4;background:transparent;border:0;color:inherit;font-size:20px;cursor:pointer;width:44px;height:44px}
.top3{display:flex;flex-direction:column;gap:10px}
.top-row{display:grid;grid-template-columns:22px 1fr auto;align-items:center;gap:12px}
.top-n{font-size:20px}
.top-main{display:flex;flex-direction:column;gap:4px;min-width:0}
.top-l{font-size:18px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.top-bar{height:4px;background:rgba(255,255,255,.06)}
.top-bar div{height:100%}
.top-v{font-size:16px;white-space:nowrap}
.st-top3{display:flex;flex-direction:column;gap:10px}
.empty{color:var(--muted);padding:48px 0;font-family:'Share Tech Mono',monospace;letter-spacing:.1em;line-height:2}
@media (max-width:600px){.page{padding:64px 14px 40px}h1{font-size:44px}.grid,.grid2{grid-template-columns:1fr}.big{font-size:40px}}
`;

customElements.define("recap-panel", RecapPanel);
