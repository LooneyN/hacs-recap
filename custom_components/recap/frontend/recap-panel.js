// Recap sidebar panel. Plain web component, no build step, no dependencies.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayValue(agg, mode) {
  if (!agg) return null;
  switch (mode) {
    case "last": return agg.l;
    case "mean": return agg.s / agg.n;
    case "count": return agg.n;
    case "max":
    default: return agg.mx;
  }
}

function fmt(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  const abs = Math.abs(v);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  return v.toLocaleString(undefined, { maximumFractionDigits: digits });
}

class RecapPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._data = null;
    this._year = new Date().getFullYear();
    this._loading = false;
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._load();
  }

  set narrow(v) { this._narrow = v; }
  set panel(v) { this._panel = v; }

  async _load() {
    if (this._loading || !this._hass) return;
    this._loading = true;
    try {
      this._data = await this._hass.callWS({ type: "recap/get_data" });
    } catch (err) {
      this._error = err.message || String(err);
    }
    this._loading = false;
    this._render();
  }

  _stats(item) {
    const days = (this._data.days[item.entity_id]) || {};
    const months = Array.from({ length: 12 }, () => ({ sum: 0, n: 0 }));
    let yearSum = 0, yearN = 0, best = null, bestDay = null;
    for (const [key, agg] of Object.entries(days)) {
      if (!key.startsWith(`${this._year}-`)) continue;
      const v = dayValue(agg, item.mode);
      if (v === null) continue;
      const m = Number(key.slice(5, 7)) - 1;
      months[m].sum += v; months[m].n += 1;
      yearSum += v; yearN += 1;
      if (best === null || v > best) { best = v; bestDay = key; }
    }
    const agg = (o) => (o.n === 0 ? null : item.month_agg === "avg" ? o.sum / o.n : o.sum);
    return {
      months: months.map(agg),
      year: agg({ sum: yearSum, n: yearN }),
      days: yearN,
      best, bestDay,
    };
  }

  _years() {
    const ys = new Set([new Date().getFullYear()]);
    for (const per of Object.values(this._data.days)) {
      for (const k of Object.keys(per)) ys.add(Number(k.slice(0, 4)));
    }
    return [...ys].sort();
  }

  _card(item) {
    const s = this._stats(item);
    const max = Math.max(1, ...s.months.filter((v) => v !== null));
    const bars = s.months.map((v, i) => `
      <div class="bar" title="${MONTHS[i]}: ${fmt(v)}">
        <div class="fill" style="height:${v === null ? 0 : (v / max) * 100}%"></div>
        <span>${MONTHS[i][0]}</span>
      </div>`).join("");
    const label = item.month_agg === "avg" ? "Ø per day" : "Total";
    return `
      <div class="card">
        <div class="head">
          <div class="name">${item.name}</div>
          <div class="eid">${item.entity_id}</div>
        </div>
        <div class="kpis">
          <div><b>${fmt(s.year)}</b><small>${label} ${this._year} ${item.unit}</small></div>
          <div><b>${fmt(s.best)}</b><small>Best day${s.bestDay ? " · " + s.bestDay : ""}</small></div>
          <div><b>${s.days}</b><small>Tracked days</small></div>
        </div>
        <div class="bars">${bars}</div>
      </div>`;
  }

  _render() {
    const root = this.shadowRoot;
    let body;
    if (this._error) {
      body = `<div class="empty">Error: ${this._error}</div>`;
    } else if (!this._data) {
      body = `<div class="empty">Loading…</div>`;
    } else if (this._data.tracked.length === 0) {
      body = `<div class="empty">No sensors tracked yet.<br>Settings → Devices &amp; services → Recap → Configure.</div>`;
    } else {
      const opts = this._years().map((y) => `<option ${y === this._year ? "selected" : ""}>${y}</option>`).join("");
      body = `
        <div class="toolbar"><select id="year">${opts}</select></div>
        <div class="grid">${this._data.tracked.map((t) => this._card(t)).join("")}</div>`;
    }
    root.innerHTML = `
      <style>
        :host { display:block; padding:16px; color:var(--primary-text-color); background:var(--primary-background-color); min-height:100%; box-sizing:border-box; font-family:var(--paper-font-body1_-_font-family, sans-serif); }
        h1 { margin:0 0 16px; font-weight:400; }
        .toolbar { margin-bottom:16px; }
        select { background:var(--card-background-color); color:inherit; border:1px solid var(--divider-color); border-radius:6px; padding:6px 10px; font-size:14px; }
        .grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(320px, 1fr)); gap:16px; }
        .card { background:var(--card-background-color); border-radius:var(--ha-card-border-radius, 12px); padding:16px; box-shadow:var(--ha-card-box-shadow, none); border:1px solid var(--divider-color); }
        .name { font-size:18px; }
        .eid { font-size:12px; color:var(--secondary-text-color); }
        .kpis { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin:14px 0; }
        .kpis b { display:block; font-size:20px; font-weight:500; }
        .kpis small { color:var(--secondary-text-color); font-size:11px; }
        .bars { display:flex; align-items:flex-end; gap:4px; height:90px; }
        .bar { flex:1; height:100%; display:flex; flex-direction:column; justify-content:flex-end; align-items:center; }
        .fill { width:100%; background:var(--primary-color); border-radius:3px 3px 0 0; min-height:1px; }
        .bar span { font-size:10px; color:var(--secondary-text-color); margin-top:2px; }
        .empty { color:var(--secondary-text-color); padding:32px 0; }
      </style>
      <h1>Recap</h1>
      ${body}`;
    const sel = root.getElementById("year");
    if (sel) sel.addEventListener("change", (e) => { this._year = Number(e.target.value); this._render(); });
  }

  connectedCallback() {
    this._render();
    if (this._hass) this._load();
  }
}

customElements.define("recap-panel", RecapPanel);
