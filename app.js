/* Visits vs Migration — every corridor on Earth colored by migrations per
 * 10,000 visits, 1995-2022. Data merged from the sibling maps World Travel
 * Flows (GTMD 2.0 visitor flows) and World Migration Flows (Gaskin & Abel
 * migration estimates). MIT licensed. */

"use strict";

const Y0 = 1995, Y1 = 2022;
const YEAR_IDS = ["all", ...Array.from({ length: Y1 - Y0 + 1 }, (_, i) => String(Y0 + i))];
const YEAR_STEP_MS = 2000;
const MAX_PARTICLES = 7000;
const BASE_ZOOM = 1.6;

/* ratio color scale: log10(migrations per 10k visits)/4 -> 0..1 */
const STOPS = [
  [56, 182, 255], // cold: pure visiting
  [255, 206, 58], // mid
  [255, 45, 120], // hot: migration corridor
];
function ratioT(v, m) {
  const r = (10000 * m) / Math.max(v, 1);
  return Math.max(0, Math.min(1, Math.log10(Math.max(r, 1)) / 4));
}
function tColor(t, alpha) {
  const [a, b] = t < 0.5 ? [STOPS[0], STOPS[1]] : [STOPS[1], STOPS[2]];
  const u = t < 0.5 ? t * 2 : t * 2 - 1;
  const c = a.map((x, i) => Math.round(x + (b[i] - x) * u));
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;
}

const state = {
  year: "all",
  selected: "",
  playing: false,
  playTimer: null,
  data: {}, // yearId -> {A: {B: [visits, migrations]}}
  countries: {},
  routes: [],
  particles: [],
  circles: [],
  hover: null,
};

const map = new maplibregl.Map({
  container: "map",
  style: {
    version: 8,
    sources: { countries: { type: "geojson", data: "assets/countries.geojson" } },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": "#0a0a0c" } },
      { id: "land", type: "fill", source: "countries", paint: { "fill-color": "#212126" } },
      { id: "borders", type: "line", source: "countries", paint: { "line-color": "#37373e", "line-width": 0.6 } },
    ],
  },
  center: [12, 24],
  zoom: BASE_ZOOM,
  minZoom: 0.8,
  maxZoom: 5.5,
  renderWorldCopies: true,
  attributionControl: false,
});
map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
map.dragRotate.disable();
map.touchZoomRotate.disableRotation();

const pCanvas = document.getElementById("particles");
const cCanvas = document.getElementById("circles");
const pCtx = pCanvas.getContext("2d");
const cCtx = cCanvas.getContext("2d");
const tooltip = document.getElementById("tooltip");

/* pre-rendered sprites along the ratio gradient */
const SPRITES = Array.from({ length: 25 }, (_, i) => {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 16;
  const g = cv.getContext("2d");
  const grad = g.createRadialGradient(8, 8, 0, 8, 8, 8);
  const t = i / 24;
  grad.addColorStop(0, tColor(t, 1));
  grad.addColorStop(0.4, tColor(t, 0.85));
  grad.addColorStop(1, tColor(t, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 16, 16);
  return cv;
});

function resizeCanvases() {
  const dpr = window.devicePixelRatio || 1;
  for (const cv of [pCanvas, cCanvas]) {
    cv.width = innerWidth * dpr;
    cv.height = innerHeight * dpr;
    cv.style.width = innerWidth + "px";
    cv.style.height = innerHeight + "px";
    cv.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
  }
}

const fmtN = (n) => Math.round(n).toLocaleString("en-US");
const yearLabel = (id) => (id === "all" ? "1995–2022" : id);

async function loadYear(id) {
  if (!state.data[id]) {
    const res = await fetch(`data/ratio_${id}.json`);
    state.data[id] = await res.json();
  }
  return state.data[id];
}

function unwrapLon(fromLon, toLon) {
  const d = toLon - fromLon;
  if (d > 180) return toLon - 360;
  if (d < -180) return toLon + 360;
  return toLon;
}

const KS = [-2, -1, 0, 1, 2];
const worldWidth = () => map.project([180, 0]).x - map.project([-180, 0]).x;

/* routes: volume = visits + migrations; color = ratio */
function rebuildRoutes() {
  const data = state.data[state.year];
  if (!data) return;
  const C = state.countries;
  const sel = state.selected;
  const span = state.year === "all" ? 28 : 1;
  const routes = [];
  let totalMag = 0;
  for (const a in data) {
    if (!C[a]) continue;
    for (const b in data[a]) {
      if (b === a || !C[b]) continue;
      if (sel && a !== sel && b !== sel) continue;
      const [v, m] = data[a][b];
      const mag = v + m;
      if (mag < (sel ? 5000 : 150000) * span) continue;
      const sprite = SPRITES[Math.round(ratioT(v, m) * 24)];
      routes.push({ from: C[b], to: C[a], mag, sprite });
      totalMag += mag;
    }
  }
  const perParticle = Math.max(1000, totalMag / MAX_PARTICLES);
  const particles = [];
  routes.forEach((r, i) => {
    const n = Math.max(1, Math.min(1500, Math.round(r.mag / perParticle)));
    for (let k = 0; k < n; k++) {
      particles.push({ r: i, t: Math.random(), o: (Math.random() - 0.5) * 6, v: 0.85 + Math.random() * 0.3 });
    }
  });
  state.routes = routes;
  state.particles = particles;
  projectRoutes();
  pCtx.clearRect(0, 0, innerWidth, innerHeight);
}

function projectRoutes() {
  state.worldW = worldWidth();
  for (const r of state.routes) {
    const p0 = map.project([r.from.lon, r.from.lat]);
    const p2 = map.project([unwrapLon(r.from.lon, r.to.lon), r.to.lat]);
    r.p0 = p0;
    r.p2 = p2;
    r.len = Math.hypot(p2.x - p0.x, p2.y - p0.y) || 1;
    r.nx = -(p2.y - p0.y) / r.len;
    r.ny = (p2.x - p0.x) / r.len;
  }
}

/* circles: radius = corridor volume, color = migration intensity */
function rebuildCircles(animate) {
  const data = state.data[state.year];
  if (!data) return;
  const C = state.countries;
  const sel = state.selected;
  const entries = []; // [iso2, visits, migs] over the shown corridors
  if (!sel) {
    const agg = {};
    for (const a in data) {
      for (const b in data[a]) {
        if (a === b) continue;
        const [v, m] = data[a][b];
        (agg[a] = agg[a] || [0, 0])[0] += v;
        agg[a][1] += m;
        (agg[b] = agg[b] || [0, 0])[0] += v;
        agg[b][1] += m;
      }
    }
    for (const c in agg) if (C[c]) entries.push([c, agg[c][0], agg[c][1]]);
  } else {
    let sv = 0, sm = 0;
    const partners = {};
    for (const a in data) {
      for (const b in data[a]) {
        if (a === b) continue;
        let p = null;
        if (a === sel) p = b;
        else if (b === sel) p = a;
        else continue;
        const [v, m] = data[a][b];
        (partners[p] = partners[p] || [0, 0])[0] += v;
        partners[p][1] += m;
        sv += v;
        sm += m;
      }
    }
    entries.push([sel, sv, sm]);
    for (const p in partners) if (C[p]) entries.push([p, partners[p][0], partners[p][1]]);
  }
  let maxVol = 1;
  for (const [, v, m] of entries) maxVol = Math.max(maxVol, v + m);
  state.worldW = worldWidth();
  const zoomScale = Math.pow(2, (map.getZoom() - BASE_ZOOM) * 0.6);
  const circles = [];
  for (const [iso2, v, m] of entries) {
    const c = C[iso2];
    if (!c || v + m <= 0) continue;
    const pt = map.project([c.lon, c.lat]);
    circles.push({
      iso2,
      x: pt.x,
      y: pt.y,
      r: (3 + 34 * Math.sqrt((v + m) / maxVol)) * zoomScale,
      v,
      m,
      t: ratioT(v, m),
    });
  }
  circles.sort((a, b) => b.r - a.r);
  state.circles = circles;
  if (animate) startCircleTween();
  else {
    cancelAnimationFrame(state.tweenRaf);
    rememberRadii();
    drawCircles();
  }
}

const TWEEN_MS = 1000;
function rememberRadii() {
  state.prevRadii = Object.fromEntries(state.circles.map((c) => [c.iso2, c.r]));
}
function startCircleTween() {
  cancelAnimationFrame(state.tweenRaf);
  const prev = state.prevRadii || {};
  for (const c of state.circles) {
    c.r0 = prev[c.iso2] || 0;
    c.r1 = c.r;
  }
  let t0 = null;
  const tick = (now) => {
    if (t0 === null) t0 = now;
    const t = Math.min(1, Math.max(0, (now - t0) / TWEEN_MS));
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    for (const c of state.circles) c.r = Math.max(0, c.r0 + (c.r1 - c.r0) * e);
    drawCircles();
    if (t < 1) state.tweenRaf = requestAnimationFrame(tick);
    else rememberRadii();
  };
  state.tweenRaf = requestAnimationFrame(tick);
}

function drawCircles() {
  cCtx.clearRect(0, 0, innerWidth, innerHeight);
  const W = state.worldW || Infinity;
  for (const c of state.circles) {
    const r = Math.max(0, c.r);
    const selectedOne = c.iso2 === state.selected;
    for (const k of KS) {
      const x = c.x + k * W;
      if (x + r < 0 || x - r > innerWidth) continue;
      cCtx.beginPath();
      cCtx.arc(x, c.y, r, 0, Math.PI * 2);
      cCtx.fillStyle = tColor(c.t, 0.5);
      cCtx.fill();
      cCtx.lineWidth = selectedOne ? 2.5 : 1;
      cCtx.strokeStyle = selectedOne ? "rgba(255, 255, 255, 0.95)" : tColor(c.t, 0.9);
      cCtx.stroke();
    }
  }
  if (state.hover) {
    const c = state.hover;
    for (const k of KS) {
      const x = c.x + k * W;
      if (x + c.r < 0 || x - c.r > innerWidth) continue;
      cCtx.beginPath();
      cCtx.arc(x, c.y, Math.max(0, c.r) + 2, 0, Math.PI * 2);
      cCtx.lineWidth = 2;
      cCtx.strokeStyle = "rgba(255,255,255,0.9)";
      cCtx.stroke();
    }
  }
}

function frame() {
  pCtx.clearRect(0, 0, innerWidth, innerHeight);
  pCtx.globalCompositeOperation = "lighter";
  const W = state.worldW || Infinity;
  for (const p of state.particles) {
    const r = state.routes[p.r];
    if (!r || !r.p0) continue;
    p.t += (1.6 * p.v) / r.len;
    if (p.t > 1) p.t -= 1;
    const t = p.t, u = 1 - t;
    const x = u * r.p0.x + t * r.p2.x + r.nx * p.o;
    const y = u * r.p0.y + t * r.p2.y + r.ny * p.o;
    for (const k of KS) {
      const xx = x + k * W;
      if (xx > -10 && xx < innerWidth + 10) pCtx.drawImage(r.sprite, xx - 2.07, y - 2.07, 4.14, 4.14);
    }
  }
  requestAnimationFrame(frame);
}

function hitTest(mx, my) {
  const W = state.worldW || Infinity;
  let best = null;
  for (const c of state.circles) {
    for (const k of KS) {
      const d = Math.hypot(mx - (c.x + k * W), my - c.y);
      if (d <= Math.max(c.r, 6) && (!best || c.r < best.r)) best = c;
    }
  }
  return best;
}

map.getCanvas().parentElement.addEventListener("mousemove", (e) => {
  const c = hitTest(e.clientX, e.clientY);
  if (c !== state.hover) {
    state.hover = c;
    drawCircles();
  }
  if (!c) {
    tooltip.style.display = "none";
    return;
  }
  tooltip.innerHTML = tooltipHtml(c);
  tooltip.style.display = "block";
  tooltip.style.left = Math.min(e.clientX + 14, innerWidth - 280) + "px";
  tooltip.style.top = Math.min(e.clientY + 14, innerHeight - 200) + "px";
});

function tooltipHtml(c) {
  const name = state.countries[c.iso2].name;
  const r = (10000 * c.m) / Math.max(c.v, 1);
  const sel = state.selected;
  const head =
    sel && c.iso2 !== sel
      ? `<div class="name">${name} &harr; ${state.countries[sel].name}</div>`
      : `<div class="name">${name}</div>`;
  return (
    head +
    `<div>Visits ${yearLabel(state.year)}: <b>${fmtN(c.v)}</b></div>` +
    `<div>Migrations: <b>${fmtN(c.m)}</b></div>` +
    `<div>Intensity: <span style="color:${tColor(c.t, 1)}"><b>${r >= 10000 ? "10,000+" : fmtN(r)}</b></span> migrations / 10,000 visits</div>`
  );
}

function syncUrl() {
  if (state.playing) return;
  const q = new URLSearchParams();
  if (state.selected) q.set("c", state.selected);
  if (state.year !== "all") q.set("y", state.year);
  const s = q.toString();
  history.replaceState(null, "", s ? "?" + s : location.pathname);
  document.title = state.selected
    ? `${state.countries[state.selected].name} — Visits vs Migration`
    : "Visits vs Migration";
}

async function setYear(id) {
  await loadYear(id);
  state.year = id;
  document.getElementById("year-select").value = id;
  const lbl = document.getElementById("period-label");
  lbl.textContent = id === "all" ? "" : id;
  lbl.classList.toggle("show", id !== "all");
  rebuildRoutes();
  rebuildCircles(true);
  syncUrl();
}

async function setCountry(iso2) {
  state.selected = iso2;
  document.getElementById("country-select").value = iso2;
  rebuildRoutes();
  rebuildCircles(true);
  syncUrl();
}

function stopPlay() {
  const was = state.playing;
  state.playing = false;
  clearInterval(state.playTimer);
  document.getElementById("play-years").innerHTML = "&#9654;";
  if (was) syncUrl();
}

function startPlay() {
  stopPlay();
  state.playing = true;
  document.getElementById("play-years").innerHTML = "&#9646;&#9646;";
  const ids = YEAR_IDS.slice(1); // years only
  let i = Math.max(0, ids.indexOf(state.year));
  setYear(ids[i]);
  state.playTimer = setInterval(() => {
    i = (i + 1) % ids.length;
    setYear(ids[i]);
  }, YEAR_STEP_MS);
}

async function init() {
  resizeCanvases();

  const ys = document.getElementById("year-select");
  for (const id of YEAR_IDS.slice(1)) {
    const o = document.createElement("option");
    o.value = id;
    o.textContent = id;
    ys.appendChild(o);
  }
  ys.addEventListener("change", () => {
    stopPlay();
    setYear(ys.value);
  });
  document.getElementById("play-years").addEventListener("click", () =>
    state.playing ? stopPlay() : startPlay()
  );
  document.getElementById("mobile-continue").addEventListener("click", () =>
    document.getElementById("mobile-warning").classList.add("dismissed")
  );

  state.countries = await (await fetch("data/countries.json")).json();
  const cs = document.getElementById("country-select");
  Object.entries(state.countries)
    .sort((a, b) => a[1].name.localeCompare(b[1].name))
    .forEach(([iso2, c]) => {
      const o = document.createElement("option");
      o.value = iso2;
      o.textContent = c.name;
      cs.appendChild(o);
    });
  cs.addEventListener("change", () => setCountry(cs.value));

  // click a country to select; click empty space to clear
  let downAt = null;
  const mapEl = map.getCanvas().parentElement;
  mapEl.addEventListener("mousedown", (e) => (downAt = [e.clientX, e.clientY]));
  mapEl.addEventListener("mouseup", (e) => {
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]);
    downAt = null;
    if (moved > 5) return;
    const c = hitTest(e.clientX, e.clientY);
    setCountry(c && c.iso2 !== state.selected ? c.iso2 : "");
  });

  const params = new URLSearchParams(location.search);
  const y = params.get("y");
  const c = (params.get("c") || "").toUpperCase();
  if (c && state.countries[c]) state.selected = c;
  await setYear(y && YEAR_IDS.includes(y) ? y : "all");
  if (state.selected) await setCountry(state.selected);

  map.on("move", () => {
    try {
      projectRoutes();
      rebuildCircles();
    } catch (err) {
      console.error(err);
    }
  });
  window.addEventListener("resize", () => {
    resizeCanvases();
    projectRoutes();
    rebuildCircles();
  });

  requestAnimationFrame(frame);
}

init();
