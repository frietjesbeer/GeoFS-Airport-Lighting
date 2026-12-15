// ==UserScript==
// @name         GeoFS Apron Floodlights Dev
// @namespace    geofs-apron-floodlights-dev
// @version      1.0.2
// @description  Apron floodlight masts at the stands of real airports in GeoFS, lighting the ground at night. Placed automatically clear of taxiways and aircraft wingspans; dev mode lets you move, turn, add or remove masts (they follow the terrain). Settings: FLOODLIGHTS button in the bottom bar or Alt+J.
// @match        https://www.geo-fs.com/geofs.php*
// @match        https://geo-fs.com/geofs.php*
// @match        https://beta.geo-fs.com/geofs.php*
// @match        https://*.geo-fs.com/geofs.php*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=geo-fs.com
// @grant        none
// @run-at       document-idle
// @noframes
// @license      MIT
// ==/UserScript==

/*  GeoFS Apron Floodlights Dev
 *  - Stands from the GeoFS Charts data set (X-Plane ramp starts: position, heading, ICAO size A-F),
 *    otherwise from OpenStreetMap (aeroway=parking_position).
 *  - Masts stand at the head of the stands, clear of every stand envelope (wingspan + ICAO wingtip
 *    clearance), taxiways / taxilanes (ICAO distance to objects) and the runway strip.
 *  - At night the nearest masts light the ground (post-process spot lights through the depth buffer).
 *  - Dev mode: drag masts over the terrain, turn them, add or remove them. Changes are kept per airport.
 *  - "Copy settings" puts all settings and your mast changes on the clipboard, to share them.
 *  Data: OpenStreetMap contributors (ODbL), GeoFS Charts data set (machpoint82/geofs-aero-deck).
 */

(function () {
  'use strict';
  if (window.__geofsApronFloodlights) return;
  window.__geofsApronFloodlights = true;

  const VERSION = '1.0.2';
  const DEG = Math.PI / 180, EARTH_R = 6378137;
  const log = (...a) => console.log('[Floodlights]', ...a);

  // ---------------------------------------------------------------- small helpers
  function makeProj(lat0, lon0) {
    const cos0 = Math.cos(lat0 * DEG);
    return {
      fwd: (lat, lon) => [(lon - lon0) * DEG * EARTH_R * cos0, (lat - lat0) * DEG * EARTH_R],
      inv: (x, y) => [lat0 + y / (DEG * EARTH_R), lon0 + x / (DEG * EARTH_R * cos0)],
    };
  }
  function removePrimitive(p) {
    if (p && !p.isDestroyed()) try { geofs.api.viewer.scene.primitives.remove(p); } catch (e) { /* gone */ }
  }
  async function sampleHeights(points) {
    const viewer = geofs.api.viewer;
    const provider = viewer.terrainProvider || viewer.scene.globe.terrainProvider;
    if (!provider || (Cesium.EllipsoidTerrainProvider && provider instanceof Cesium.EllipsoidTerrainProvider)) return false;
    const cartos = points.map(p => Cesium.Cartographic.fromDegrees(p.lon, p.lat));
    const allOk = () => cartos.every(c => Number.isFinite(c.height));
    let ok = false;
    try { await Cesium.sampleTerrainMostDetailed(provider, cartos); ok = allOk(); } catch (e) { /* fall back */ }
    if (!ok) {
      for (const lvl of [15, 14, 13, 12]) {
        cartos.forEach(c => { c.height = undefined; });
        try { await Cesium.sampleTerrain(provider, lvl, cartos); if (allOk()) { ok = true; break; } } catch (e) { /* next */ }
      }
    }
    if (!ok) return false;
    points.forEach((p, i) => { p.h = cartos[i].height; });
    return true;
  }
  function toLatLon(v) {
    if (!v) return null;
    if (Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number') return [v[0], v[1]];
    if (typeof v === 'object') {
      if (typeof v.x === 'number' && typeof v.z === 'number' && Math.abs(v.x) > 1000) {
        const c = Cesium.Cartographic.fromCartesian(v);
        return c ? [c.latitude / DEG, c.longitude / DEG] : null;
      }
      const lat = v.lat ?? v.latitude, lon = v.lon ?? v.lng ?? v.longitude;
      if (typeof lat === 'number' && typeof lon === 'number') return [lat, lon];
    }
    return null;
  }
  function runwayGeo(r) {
    const t1 = toLatLon(r.threshold1) || toLatLon(r.threshold1Cartesian);
    const t2 = toLatLon(r.threshold2) || toLatLon(r.threshold2Cartesian);
    return t1 && t2 ? { t1, t2 } : null;
  }
  function aircraftLatLon() {
    try {
      const lla = geofs.aircraft.instance.llaLocation;
      if (lla && typeof lla[0] === 'number') return [lla[0], lla[1]];
    } catch (e) { /* camera */ }
    const c = geofs.api.viewer.scene.camera.positionCartographic;
    return [c.latitude / DEG, c.longitude / DEG];
  }

  // OpenStreetMap (Overpass): fastest mirror wins and is remembered
  const OSM_ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ];
  const OSM_EP_KEY = 'kxfl.osmEndpoint';
  let osmEndpoint = null;
  try { osmEndpoint = localStorage.getItem(OSM_EP_KEY); } catch (e) { /* none */ }
  async function overpassGet(url, q, ms) {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), ms);
    try {
      const res = await fetch(url + '?data=' + encodeURIComponent(q), { signal: ctl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally { clearTimeout(to); }
  }
  async function overpassQuery(q) {
    if (osmEndpoint) { try { return await overpassGet(osmEndpoint, q, 60000); } catch (e) { /* race below */ } }
    try {
      const { url, js } = await Promise.any(OSM_ENDPOINTS.map(url => overpassGet(url, q, 60000).then(js => ({ url, js }))));
      osmEndpoint = url;
      try { localStorage.setItem(OSM_EP_KEY, url); } catch (e) { /* ignore */ }
      return js;
    } catch (e) { return null; }
  }
  let osmQueue = Promise.resolve();
  const CONFIG = { osm: { enabled: true, cacheDays: 14 } };

  // dusk / dawn: lamp heads fade like airport lights (ground light uses the sun in the shader)
  let fadeFactor = 1;
  function computeFade() {
    try {
      const time = geofs.api.viewer.clock.currentTime;
      const sunI = Cesium.Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(time);
      const m = Cesium.Transforms.computeTemeToPseudoFixedMatrix(time);
      const sun = Cesium.Matrix3.multiplyByVector(m, sunI, new Cesium.Cartesian3());
      const obs = geofs.api.viewer.scene.camera.positionWC;
      const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(obs, new Cesium.Cartesian3());
      const dir = Cesium.Cartesian3.normalize(Cesium.Cartesian3.subtract(sun, obs, new Cesium.Cartesian3()), new Cesium.Cartesian3());
      const el = Math.asin(Cesium.Cartesian3.dot(up, dir)) / DEG;
      return Math.max(0, Math.min(1, (2 - el) / 7));
    } catch (e) { return 1; }
  }

  // ---------------------------------------------------------------- settings
  const FL_KEY = 'kxfl.settings.v1';
  const FL_DEF = {
    enabled: true, zones: false, spacing: 70, headDist: 18, extraClear: 0, height: 1,
    brightness: 0.1, lampSize: 0.8, fovComp: true,
    ground: true, gStrength: 0.4, gRange: 400, gAim: 52, gBeam: 121, gSoft: 0.73, gFalloff: 0, gWarm: 0.35,
    gFill: 0.45, gTexture: 0.13, gPaint: 0.9, gSoftLimit: 0, gMax: 20, gVert: 0.15,
  };
  const FL = Object.assign({}, FL_DEF, (() => { try { return JSON.parse(localStorage.getItem(FL_KEY) || '{}') || {}; } catch (e) { return {}; } })());
  const flSave = () => { try { localStorage.setItem(FL_KEY, JSON.stringify(FL)); } catch (e) { /* ignore */ } };
  const UI_KEY = 'kxfl.ui.v1';
  const UI = Object.assign({ x: null, y: null, open: {} }, (() => { try { return JSON.parse(localStorage.getItem(UI_KEY) || '{}') || {}; } catch (e) { return {}; } })());
  const uiSave = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(UI)); } catch (e) { /* ignore */ } };

  const FL_CHARTS = 'https://cdn.jsdelivr.net/gh/machpoint82/geofs-aero-deck@main/charts/';
  // ICAO code letter: max wingspan, wingtip clearance on a stand, taxiway / stand-taxilane centreline to object (Annex 14)
  const FL_CODE = {
    A: { span: 15, clr: 3, tw: 16.25, tl: 12 },
    B: { span: 24, clr: 3, tw: 21.5, tl: 16.5 },
    C: { span: 36, clr: 4.5, tw: 26, tl: 22.5 },
    D: { span: 52, clr: 7.5, tw: 37, tl: 33.5 },
    E: { span: 65, clr: 7.5, tw: 43.5, tl: 42 },
    F: { span: 80, clr: 7.5, tw: 51, tl: 50.5 },
  };
  const FL_ORDER = 'ABCDEF';
  const flMaxCode = (a, b) => (FL_ORDER.indexOf(a) >= FL_ORDER.indexOf(b) ? a : b);
  const FL_STRIP = 150;        // m either side of the runway centreline
  const FL_NOSE = 8;           // m the aircraft sticks out in front of the stand point (nose gear)

  // ---------------------------------------------------------------- data
  function flCodeFromCats(cats) {
    const c = String(cats || '');
    if (/heavy/.test(c)) return 'E';
    if (/jets/.test(c)) return 'C';
    if (/turboprops/.test(c)) return 'C';
    return 'B';
  }
  function flFromCharts(js) {
    const stands = [];
    for (const g of js.gates || []) {
      if (!Number.isFinite(g.lat) || !Number.isFinite(g.lon) || !Number.isFinite(g.heading)) continue;
      if (g.type !== 'gate' && g.type !== 'tie_down') continue;      // 'misc' = run-up / de-icing pads, 'hangar'
      const cats = String(g.aircraft_categories || '');
      if (!cats || /^helos$/.test(cats)) continue;
      const code = /^[A-F]$/.test(g.operation_type || '') ? g.operation_type : flCodeFromCats(cats);   // apt.dat: ICAO width code
      stands.push({ lat: +g.lat.toFixed(7), lon: +g.lon.toFixed(7), hdg: ((g.heading % 360) + 360) % 360, code,
        name: g.name || '', kind: g.type, cargo: g.airline_category === 'cargo' });
    }
    const net = [];
    const t = js.taxi_network || {}, nodes = t.nodes || {};
    for (const e of t.edges || []) {
      const a = nodes[e.n1], b = nodes[e.n2];
      if (a && b) net.push([[+a.lat.toFixed(6), +a.lon.toFixed(6)], [+b.lat.toFixed(6), +b.lon.toFixed(6)]]);
    }
    return { stands, net };
  }
  // -> { stands: [...], net: [...] } (empty when Charts has no data for this airport) or null (not reachable)
  async function flCharts(icao) {
    const key = 'alf.flc.' + icao;
    try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && Date.now() - c.t < 14 * 864e5) return c.d; } catch (e) { /* none */ }
    let d;
    try {
      const res = await fetch(FL_CHARTS + encodeURIComponent(icao) + '.json');
      if (res.status === 404) d = { stands: [], net: [] };
      else if (!res.ok) return null;
      else d = flFromCharts(await res.json());
    } catch (e) { return null; }
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d })); } catch (e) { /* quota */ }
    return d;
  }
  // OSM: taxiways, taxilanes, runways, aprons, parking positions, buildings near the aprons
  const flOsmMem = new Map();
  function flOsm(bbox) {
    const key = bbox.map(v => v.toFixed(3)).join(',');
    if (flOsmMem.has(key)) return flOsmMem.get(key);
    const p = (async () => {
      const ls = 'alf.flo.' + key;
      try { const c = JSON.parse(localStorage.getItem(ls) || 'null'); if (c && Date.now() - c.t < CONFIG.osm.cacheDays * 864e5) return c.w; } catch (e) { /* none */ }
      const q = `[out:json][timeout:60];(way["aeroway"~"^(taxiway|taxilane|runway|apron|parking_position|terminal|hangar)$"](${key});node["aeroway"="parking_position"](${key}););out tags geom;`
        + `way["aeroway"="apron"](${key})->.ap;way["building"](around.ap:80);out tags geom;`;
      const run = async () => {
        const js = await overpassQuery(q);
        if (!js) return null;
        const out = [], seen = new Set();
        for (const e of js.elements || []) {
          const t = e.tags || {};
          if (seen.has(e.type + e.id)) continue;
          seen.add(e.type + e.id);
          let k = t.aeroway || '';
          if (k === 'terminal' || k === 'hangar' || (!k && t.building)) k = 'building';
          if (k === 'parking_position') k = 'stand';
          if (!/^(taxiway|taxilane|runway|apron|stand|building)$/.test(k)) continue;
          if (e.type === 'way' && e.geometry && e.geometry.length >= 2) out.push({ k, p: e.geometry.map(g => [+g.lat.toFixed(6), +g.lon.toFixed(6)]) });
          else if (e.type === 'node' && k === 'stand' && Number.isFinite(e.lat)) out.push({ k, p: [[+e.lat.toFixed(6), +e.lon.toFixed(6)]] });
        }
        return out;
      };
      const job = osmQueue.then(run, run);
      osmQueue = job.then(() => new Promise(r => setTimeout(r, 300)), () => {});
      const w = await job;
      if (w) { try { localStorage.setItem(ls, JSON.stringify({ t: Date.now(), w })); } catch (e) { /* quota: memory only */ } }
      else flOsmMem.delete(key);
      return w;
    })();
    flOsmMem.set(key, p);
    return p;
  }

  // ---------------------------------------------------------------- geometry (local metres)
  function flSegDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  }
  function flInPoly(x, y, pts) {
    let ins = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) ins = !ins;
    }
    return ins;
  }
  // stand envelope: from the tail (back) to the nose (front), wingspan + clearance either side
  function flInEnv(s, x, y, m) {
    const dx = x - s.x, dy = y - s.y;
    const u = dx * s.fx + dy * s.fy, v = dx * s.fy - dy * s.fx;
    return u > -s.back - m && u < s.front + m && Math.abs(v) < s.half + m;
  }
  function flEnvCorners(s) {
    const c = [];
    for (const [u, v] of [[s.front, -s.half], [s.front, s.half], [-s.back, s.half], [-s.back, -s.half]]) c.push([s.x + s.fx * u + s.fy * v, s.y + s.fy * u - s.fx * v]);
    return c;
  }

  // OSM parking positions -> stands (heading from the lead-in line, size from the spacing to the neighbours)
  function flStandsFromOsm(ways, proj) {
    const lanes = [];
    for (const w of ways) if (w.k === 'taxiway' || w.k === 'taxilane') {
      const P = w.p.map(q => proj.fwd(q[0], q[1]));
      for (let i = 1; i < P.length; i++) lanes.push([P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]]);
    }
    const near = (x, y) => {
      let best = Infinity, seg = null;
      for (const s of lanes) { const d = flSegDist(x, y, s[0], s[1], s[2], s[3]); if (d < best) { best = d; seg = s; } }
      return { d: best, seg };
    };
    const raw = [];
    for (const w of ways) {
      if (w.k !== 'stand') continue;
      const P = w.p.map(q => proj.fwd(q[0], q[1]));
      let x, y, hx, hy;
      if (P.length >= 2) {
        // the stop point is the end furthest from the taxi lanes
        const a = P[0], b = P[P.length - 1];
        const fwd = near(b[0], b[1]).d >= near(a[0], a[1]).d;
        const end = fwd ? b : a, prev = fwd ? P[P.length - 2] : P[1];
        x = end[0]; y = end[1]; hx = end[0] - prev[0]; hy = end[1] - prev[1];
      } else {
        [x, y] = P[0];
        const n = near(x, y);
        if (!n.seg) continue;
        const s = n.seg, dx = s[2] - s[0], dy = s[3] - s[1], L = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (y - s[1]) * dy) / L));
        hx = x - (s[0] + t * dx); hy = y - (s[1] + t * dy);    // nose points away from the lane
      }
      const l = Math.hypot(hx, hy);
      if (!(l > 0.1)) continue;
      raw.push({ x, y, fx: hx / l, fy: hy / l });
    }
    const out = [];
    for (const s of raw) {
      let nn = Infinity;
      for (const o of raw) if (o !== s) nn = Math.min(nn, Math.hypot(o.x - s.x, o.y - s.y));
      const span = Number.isFinite(nn) && nn < 120 ? nn - 7.5 : 36;
      const code = span > 66 ? 'F' : span > 53 ? 'E' : span > 37 ? 'D' : span > 25 ? 'C' : span > 16 ? 'B' : 'A';
      const [lat, lon] = proj.inv(s.x, s.y);
      out.push({ lat, lon, hdg: ((Math.atan2(s.fx, s.fy) / DEG) + 360) % 360, code, name: '', kind: 'osm' });
    }
    return out;
  }

  // The placement itself. Returns stands (local), masts, rejected candidates, keep-out lines.
  function flPlan(stands, ways, net, proj, opt) {
    const S = stands.map(s => {
      const C = FL_CODE[s.code] || FL_CODE.C, a = s.hdg * DEG;
      const [x, y] = proj.fwd(s.lat, s.lon);
      return Object.assign({}, s, { x, y, fx: Math.sin(a), fy: Math.cos(a), C,
        half: C.span / 2 + C.clr + opt.extraClear, front: FL_NOSE, back: C.span + 2 });
    });
    const lines = [];
    let hasTaxi = false;
    for (const w of ways || []) {
      if (!/^(taxiway|taxilane|runway)$/.test(w.k)) continue;
      if (w.k !== 'runway') hasTaxi = true;
      lines.push({ kind: w.k, pts: w.p.map(q => proj.fwd(q[0], q[1])) });
    }
    if (!hasTaxi) for (const e of net || []) lines.push({ kind: 'taxilane', pts: e.map(q => proj.fwd(q[0], q[1])), net: true });
    const segs = [];
    for (const l of lines) {
      for (let i = 1; i < l.pts.length; i++) {
        const [ax, ay] = l.pts[i - 1], [bx, by] = l.pts[i];
        segs.push({ ax, ay, bx, by, kind: l.kind, x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: Math.min(ay, by), y1: Math.max(ay, by) });
      }
    }
    const builds = [];
    for (const w of ways || []) {
      if (w.k !== 'building' || w.p.length < 4) continue;
      const pts = w.p.map(q => proj.fwd(q[0], q[1]));
      builds.push({ pts, x0: Math.min(...pts.map(p => p[0])), x1: Math.max(...pts.map(p => p[0])), y0: Math.min(...pts.map(p => p[1])), y1: Math.max(...pts.map(p => p[1])) });
    }
    // largest aircraft code within 150 m: decides the taxiway / taxilane clearance there
    const codeAt = (x, y) => {
      let c = 'A';
      for (const s of S) if (Math.abs(s.x - x) < 150 && Math.abs(s.y - y) < 150 && Math.hypot(s.x - x, s.y - y) < 150) c = flMaxCode(c, s.code);
      return c === 'A' ? 'C' : c;
    };
    const inBuilding = (x, y) => builds.some(b => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && flInPoly(x, y, b.pts));
    const check = (x, y) => {
      for (const s of S) if (flInEnv(s, x, y, 1.5)) return 'stand';
      const C = FL_CODE[codeAt(x, y)];
      for (const g of segs) {
        const lim = g.kind === 'runway' ? FL_STRIP : (g.kind === 'taxiway' ? C.tw : C.tl) + opt.extraClear;
        if (x < g.x0 - lim || x > g.x1 + lim || y < g.y0 - lim || y > g.y1 + lim) continue;
        if (flSegDist(x, y, g.ax, g.ay, g.bx, g.by) < lim) return g.kind === 'runway' ? 'runway' : 'taxi';
      }
      return null;
    };

    // candidates: head of every stand, on its centre line and on both corners (= between two stands)
    let cands = [];
    for (const s of S) {
      for (const side of [-1, 0, 1]) {
        const v = side * s.half;
        const u = s.front + opt.headDist;
        cands.push({ x: s.x + s.fx * u + s.fy * v, y: s.y + s.fy * u - s.fx * v, src: [s], corner: side !== 0 });
      }
    }
    // corners of neighbouring stands meet: merge them into one "between two stands" spot
    const merged = [];
    for (const c of cands) {
      const s0 = c.src[0];
      const m = c.corner && merged.find(o => o.corner && Math.hypot(o.x - c.x, o.y - c.y) < 14 && o.src[0].fx * s0.fx + o.src[0].fy * s0.fy > 0.7);
      if (m) { const n = m.src.length; m.x = (m.x * n + c.x) / (n + 1); m.y = (m.y * n + c.y) / (n + 1); m.src.push(c.src[0]); }
      else merged.push(c);
    }
    cands = merged;
    for (const c of cands) {
      c.reason = check(c.x, c.y);
      if (c.reason || !inBuilding(c.x, c.y)) continue;
      // inside a terminal / hangar: move it out in front of the building (towards the stand) if there is room
      const s = c.src[0];
      let moved = false;
      for (let k = 2; k <= 40; k += 2) {
        const x = c.x - s.fx * k, y = c.y - s.fy * k;
        if (inBuilding(x, y)) continue;
        const x2 = x - s.fx * 2, y2 = y - s.fy * 2;
        if (!check(x2, y2)) { c.x = x2; c.y = y2; moved = true; }
        break;
      }
      if (!moved) c.roof = true;
    }
    const ok = cands.filter(c => !c.reason);
    ok.sort((a, b) => (b.src.length - a.src.length) || ((b.corner ? 1 : 0) - (a.corner ? 1 : 0)) || (a.roof ? 1 : 0) - (b.roof ? 1 : 0));
    const masts = [];
    for (const c of ok) {
      // spacing counts within one row of stands (a pier has its own masts on both sides)
      const f = c.src[0];
      if (masts.some(m => Math.hypot(m.x - c.x, m.y - c.y) < (m.src[0].fx * f.fx + m.src[0].fy * f.fy > 0.5 ? opt.spacing : 25))) { c.reason = 'spacing'; continue; }
      masts.push(c);
    }
    // aim each mast at the stands around it; height follows the biggest aircraft it lights
    for (const m of masts) {
      let ax = 0, ay = 0, code = 'A', n = 0;
      const s0 = m.src[0];
      for (const s of m.src) code = flMaxCode(code, s.code);
      for (const s of S) {
        if (s.fx * s0.fx + s.fy * s0.fy < 0.5) continue;          // only the row this mast belongs to
        const cx = s.x - s.fx * s.back * 0.4, cy = s.y - s.fy * s.back * 0.4;
        const d = Math.hypot(cx - m.x, cy - m.y);
        if (d > 120 || d < 1 || (cx - m.x) * -s0.fx + (cy - m.y) * -s0.fy <= 0) continue;
        const w = 1 / (1 + d / 40);
        ax += (cx - m.x) / d * w; ay += (cy - m.y) / d * w; n++;
        if (d < 70) code = flMaxCode(code, s.code);
      }
      if (!n) { const s = m.src[0]; ax = -s.fx; ay = -s.fy; code = s.code; }
      const l = Math.hypot(ax, ay) || 1;
      m.ax = ax / l; m.ay = ay / l; m.code = code; m.n = n;
      m.h = ({ A: 16, B: 18, C: 22, D: 26, E: 30, F: 32 }[code] || 24) * opt.height;
      m.lamps = code >= 'D' ? 4 : 3;
    }
    return { S, masts, rejected: cands.filter(c => c.reason), lines };
  }

  // ---------------------------------------------------------------- mast edits (dev mode), per airport
  const ED_KEY = 'kxfl.edits.v1';
  let EDITS = (() => { try { return JSON.parse(localStorage.getItem(ED_KEY) || '{}') || {}; } catch (e) { return {}; } })();
  const edSave = () => { try { localStorage.setItem(ED_KEY, JSON.stringify(EDITS)); } catch (e) { /* ignore */ } };
  function editsFor(icao, create) {
    let E = EDITS[icao];
    if (!E && create) E = EDITS[icao] = { moved: {}, removed: [], added: [] };
    return E || { moved: {}, removed: [], added: [] };
  }
  const r6 = v => +(+v).toFixed(6);
  function setAim(m, deg) {
    m.aim = ((deg % 360) + 360) % 360;
    m.ax = Math.sin(m.aim * DEG); m.ay = Math.cos(m.aim * DEG);
  }
  // auto masts get a stable key from their computed position; then the saved changes are applied
  function applyEdits(plan, proj, icao) {
    const E = editsFor(icao);
    const out = [];
    let uid = 0;
    for (const m of plan.masts) {
      const [lat, lon] = proj.inv(m.x, m.y);
      m.key = lat.toFixed(5) + ',' + lon.toFixed(5);
      m.aim = ((Math.atan2(m.ax, m.ay) / DEG) + 360) % 360;
      if (E.removed.includes(m.key)) continue;
      const mv = E.moved[m.key];
      if (mv) { [m.x, m.y] = proj.fwd(mv.lat, mv.lon); setAim(m, mv.aim); m.roof = false; m.edited = true; }
      m.uid = ++uid;
      out.push(m);
    }
    for (const a of E.added) {
      const [x, y] = proj.fwd(a.lat, a.lon);
      const m = { x, y, src: [], code: a.code || 'D', h: (a.h || 26) * FL.height, lamps: a.lamps || 3, key: a.key, added: true, edited: true, uid: ++uid };
      setAim(m, a.aim);
      out.push(m);
    }
    plan.masts = out;
  }
  function recordEdit(m) {
    const E = editsFor(fl.icao, true);
    if (m.added) {
      const a = E.added.find(x => x.key === m.key);
      if (a) Object.assign(a, { lat: r6(m.lat), lon: r6(m.lon), aim: Math.round(m.aim * 10) / 10 });
    } else {
      E.moved[m.key] = { lat: r6(m.lat), lon: r6(m.lon), aim: Math.round(m.aim * 10) / 10 };
    }
    m.edited = true;
    edSave();
  }

  // ---------------------------------------------------------------- rendering: every mast (pole + lamp bar) is one model
  const fl = { icao: null, busy: false, status: 'idle', msg: '', data: null, plan: null, prims: [], mastPrims: new Set(),
    lampColl: null, lastTry: 0, renderId: 0, beamsReady: false, gMsg: '' };

  function flClearPrims() {
    fl.renderId++;
    for (const p of fl.prims) removePrimitive(p);
    for (const p of fl.mastPrims) removePrimitive(p);
    fl.prims = []; fl.mastPrims.clear(); fl.lampColl = null; fl.beamsReady = false;
    dev.sel = null;
  }
  function flClear() { flClearPrims(); fl.icao = null; fl.plan = null; fl.data = null; fl.status = 'idle'; fl.msg = ''; }
  function flLampAlpha() { return Math.min(1, Math.max(0, fadeFactor) * FL.brightness); }

  let GEO = null;
  function geoms() {
    if (GEO) return GEO;
    const VF = Cesium.PerInstanceColorAppearance.VERTEX_FORMAT;
    GEO = {
      poles: {},
      pole: (h) => GEO.poles[h] || (GEO.poles[h] = new Cesium.CylinderGeometry({ length: h, topRadius: 0.22, bottomRadius: 0.45, slices: 10, vertexFormat: VF })),
      bar: Cesium.BoxGeometry.fromDimensions({ dimensions: new Cesium.Cartesian3(4.6, 0.9, 1.3), vertexFormat: VF }),
      poleCol: new Cesium.Color(0.55, 0.57, 0.6, 1), barCol: new Cesium.Color(0.3, 0.31, 0.33, 1),
      selCol: new Cesium.Color(1, 0.78, 0.1, 1), editCol: new Cesium.Color(0.35, 0.75, 1, 1),
      app: new Cesium.PerInstanceColorAppearance({ closed: true, translucent: false }),
    };
    return GEO;
  }
  function enuAt(lat, lon, h, hdg) {
    const m = Cesium.Transforms.eastNorthUpToFixedFrame(Cesium.Cartesian3.fromDegrees(lon, lat, h));
    if (hdg) Cesium.Matrix4.multiplyByMatrix3(m, Cesium.Matrix3.fromRotationZ(-hdg * DEG), m);
    return m;
  }
  function mastBeam(m) {
    const t = FL.gAim * DEG;
    const local = new Cesium.Cartesian3(m.ax * Math.cos(t), m.ay * Math.cos(t), -Math.sin(t));
    m.wd = Cesium.Cartesian3.normalize(Cesium.Matrix4.multiplyByPointAsVector(m.enu, local, new Cesium.Cartesian3()), new Cesium.Cartesian3());
  }
  // (re)build one mast: pole + bar primitive, its lamp points and its light beam
  function buildMast(m, sync) {
    const scene = geofs.api.viewer.scene, G = geoms(), proj = fl.data.proj;
    if (m.prim) { fl.mastPrims.delete(m.prim); removePrimitive(m.prim); m.prim = null; }
    [m.lat, m.lon] = proj.inv(m.x, m.y);
    const h = Math.max(6, Math.round(m.h));
    const sel = dev.on && dev.sel === m;
    const shade = 1 - 0.85 * Math.max(0, Math.min(1, fadeFactor));   // GeoFS's night light made the poles glow white
    const col = (c) => Cesium.ColorGeometryInstanceAttribute.fromColor(sel ? G.selCol : (dev.on && m.edited ? G.editCol : new Cesium.Color(c.red * shade, c.green * shade, c.blue * shade, 1)));
    m.shade = shade;
    const inst = [];
    m.ids = [{ kxfl: m, part: 'pole' }, { kxfl: m, part: 'bar' }];
    if (!m.roof) inst.push(new Cesium.GeometryInstance({ id: m.ids[0], geometry: G.pole(h), modelMatrix: enuAt(m.lat, m.lon, m.gh + h / 2), attributes: { color: col(G.poleCol) } }));
    inst.push(new Cesium.GeometryInstance({ id: m.ids[1], geometry: G.bar, modelMatrix: enuAt(m.lat, m.lon, m.gh + h + 0.4, m.aim), attributes: { color: col(G.barCol) } }));
    m.prim = scene.primitives.add(new Cesium.Primitive({ geometryInstances: inst, appearance: G.app, asynchronous: !sync, shadows: Cesium.ShadowMode.DISABLED }));
    fl.mastPrims.add(m.prim);
    // lamps
    const c = fl.lampColl;
    if (c && !c.isDestroyed()) {
      const a = flLampAlpha();
      if (!m.pts) m.pts = [];
      const n = m.lamps;
      for (let i = 0; i < n; i++) {
        const o = (i - (n - 1) / 2) * (4 / n);
        const [lat, lon] = proj.inv(m.x + m.ax * 0.6 + m.ay * o, m.y + m.ay * 0.6 - m.ax * o);
        const pos = Cesium.Cartesian3.fromDegrees(lon, lat, m.gh + h);
        if (m.pts[i]) { m.pts[i].core.position = pos; m.pts[i].halo.position = pos; continue; }
        const core = c.add({ position: pos, pixelSize: 4 * flFovK * FL.lampSize, color: new Cesium.Color(1, 0.97, 0.9, a),
          scaleByDistance: new Cesium.NearFarScalar(30, 2.2, 8000, 0.55), distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 15000) });
        core._flBase = 1; core._flRGB = [1, 0.97, 0.9]; core._flPx = 4;
        const halo = c.add({ position: pos, pixelSize: 12 * flFovK * FL.lampSize, color: new Cesium.Color(1, 0.85, 0.62, a * 0.22),
          scaleByDistance: new Cesium.NearFarScalar(30, 2.6, 8000, 0.5), distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 15000) });
        halo._flBase = 0.22; halo._flRGB = [1, 0.85, 0.62]; halo._flPx = 12;
        m.pts[i] = { core, halo };
      }
    }
    m.enu = enuAt(m.lat, m.lon, m.gh + h);
    m.wp = Cesium.Cartesian3.fromDegrees(m.lon, m.lat, m.gh + h - 0.3);
    mastBeam(m);
    flG.lastSel = 0;
  }
  function removeMastVisual(m) {
    if (m.prim) { fl.mastPrims.delete(m.prim); removePrimitive(m.prim); m.prim = null; }
    const c = fl.lampColl;
    if (m.pts && c && !c.isDestroyed()) for (const p of m.pts) { c.remove(p.core); c.remove(p.halo); }
    m.pts = null; m.wp = null;
    flG.lastSel = 0;
  }

  async function flRender() {
    flClearPrims();
    const token = ++fl.renderId;
    const d = fl.data, plan = fl.plan;
    if (!d || !plan) return;
    const scene = geofs.api.viewer.scene;
    const pts = plan.masts.map(m => { const [lat, lon] = d.proj.inv(m.x, m.y); return { lat, lon, m }; });
    const ref = { lat: d.center[0], lon: d.center[1] };
    const ok = await sampleHeights(pts.concat([ref]));
    if (fl.plan !== plan || token !== fl.renderId) return;
    const elev = ok && Number.isFinite(ref.h) ? ref.h : 0;
    for (const p of pts) p.m.gh = ok && Number.isFinite(p.h) ? p.h : elev;
    d.elev = elev;
    fl.lampColl = scene.primitives.add(new Cesium.PointPrimitiveCollection());
    fl.prims.push(fl.lampColl);
    for (const m of plan.masts) buildMast(m, false);
    fl.lampColl.show = flLampAlpha() > 0.01;
    fl.beamsReady = true;
    flEnsureStage();
    if (FL.zones) flRenderZones(plan, d.proj, elev + 0.4);
  }
  function flFadeTick() {
    fadeFactor = computeFade();
    // re-shade the masts when the light changed noticeably (selected / edited masts keep their colour)
    const shade = 1 - 0.85 * Math.max(0, Math.min(1, fadeFactor));
    if (fl.plan) for (const m of fl.plan.masts) {
      if (!m.prim || Math.abs((m.shade ?? -1) - shade) < 0.03 || (dev.on && (dev.sel === m || m.edited))) continue;
      m.shade = shade;
      const p = m.prim;
      if (!p.ready) continue;
      for (const id of m.ids || []) {
        let a = null;
        try { a = p.getGeometryInstanceAttributes(id); } catch (e) { a = null; }
        if (!a) continue;
        const b = id.part === 'pole' ? geoms().poleCol : geoms().barCol;
        a.color = Cesium.ColorGeometryInstanceAttribute.toValue(new Cesium.Color(b.red * shade, b.green * shade, b.blue * shade, 1), a.color);
      }
    }
    const c = fl.lampColl;
    if (!c || c.isDestroyed()) return;
    const a = flLampAlpha();
    c.show = a > 0.01;
    if (!c.show) return;
    for (let i = 0; i < c.length; i++) {
      const p = c.get(i);
      if (p._flRGB) p.color = new Cesium.Color(p._flRGB[0], p._flRGB[1], p._flRGB[2], a * p._flBase);
    }
  }

  // "Show placement zones": keep-out areas and every candidate spot, drawn over the ground
  function flRenderZones(plan, proj, h) {
    const scene = geofs.api.viewer.scene;
    const toCart = (pts) => Cesium.Cartesian3.fromDegreesArrayHeights([].concat(...pts.map(([x, y]) => { const [lat, lon] = proj.inv(x, y); return [lon, lat, h]; })));
    const FVF = Cesium.PerInstanceColorAppearance.FLAT_VERTEX_FORMAT;
    const inst = [];
    const col = (r, g, b, a) => ({ color: Cesium.ColorGeometryInstanceAttribute.fromColor(new Cesium.Color(r, g, b, a)) });
    for (const l of plan.lines) {
      const clean = l.pts.filter((p, i) => i === 0 || Math.hypot(p[0] - l.pts[i - 1][0], p[1] - l.pts[i - 1][1]) > 0.5);
      if (clean.length < 2) continue;
      let width, c;
      if (l.kind === 'runway') { width = FL_STRIP * 2; c = col(1, 0.1, 0.4, 0.13); }
      else {
        const mid = clean[Math.floor(clean.length / 2)];
        let code = 'A';
        for (const s of plan.S) if (Math.hypot(s.x - mid[0], s.y - mid[1]) < 150) code = flMaxCode(code, s.code);
        const C = FL_CODE[code === 'A' ? 'C' : code];
        width = 2 * ((l.kind === 'taxiway' ? C.tw : C.tl) + FL.extraClear);
        c = l.kind === 'taxiway' ? col(1, 0.2, 0.15, 0.2) : col(1, 0.5, 0.1, 0.18);
      }
      try {
        inst.push(new Cesium.GeometryInstance({ geometry: new Cesium.CorridorGeometry({ positions: toCart(clean), width, height: h, vertexFormat: FVF, cornerType: Cesium.CornerType.ROUNDED }), attributes: c }));
      } catch (e) { /* degenerate line */ }
    }
    for (const s of plan.S) {
      try {
        inst.push(new Cesium.GeometryInstance({ geometry: new Cesium.PolygonGeometry({ polygonHierarchy: new Cesium.PolygonHierarchy(toCart(flEnvCorners(s))), height: h, perPositionHeight: false, vertexFormat: FVF }),
          attributes: col(1, 0.85, 0.1, 0.22) }));
      } catch (e) { /* skip */ }
    }
    if (inst.length) {
      fl.prims.push(scene.primitives.add(new Cesium.Primitive({
        geometryInstances: inst, asynchronous: true, shadows: Cesium.ShadowMode.DISABLED,
        appearance: new Cesium.PerInstanceColorAppearance({ flat: true, translucent: true,
          renderState: { depthTest: { enabled: false }, depthMask: false, blending: Cesium.BlendingState.ALPHA_BLEND } }),
      })));
    }
    // outlines of the envelopes + nose direction (always on top), and the candidate spots
    const lineInst = [];
    const LVF = Cesium.PolylineColorAppearance.VERTEX_FORMAT;
    for (const s of plan.S) {
      const c = flEnvCorners(s);
      lineInst.push(new Cesium.GeometryInstance({ geometry: new Cesium.PolylineGeometry({ positions: toCart(c.concat([c[0]])), width: 1.5, vertexFormat: LVF, arcType: Cesium.ArcType.NONE }), attributes: col(1, 0.85, 0.1, 0.9) }));
      lineInst.push(new Cesium.GeometryInstance({ geometry: new Cesium.PolylineGeometry({ positions: toCart([[s.x, s.y], [s.x + s.fx * 14, s.y + s.fy * 14]]), width: 2.5, vertexFormat: LVF, arcType: Cesium.ArcType.NONE }), attributes: col(1, 1, 1, 0.95) }));
    }
    if (lineInst.length) {
      fl.prims.push(scene.primitives.add(new Cesium.Primitive({
        geometryInstances: lineInst, asynchronous: true, shadows: Cesium.ShadowMode.DISABLED,
        appearance: new Cesium.PolylineColorAppearance({ translucent: true, renderState: { depthTest: { enabled: false }, depthMask: false, blending: Cesium.BlendingState.ALPHA_BLEND } }),
      })));
    }
    const dots = scene.primitives.add(new Cesium.PointPrimitiveCollection());
    fl.prims.push(dots);
    const RC = { stand: [1, 0.85, 0.1], taxi: [1, 0.25, 0.2], runway: [1, 0.1, 0.6], spacing: [0.6, 0.6, 0.6] };
    const dot = (x, y, rgb, size) => {
      const [lat, lon] = proj.inv(x, y);
      dots.add({ position: Cesium.Cartesian3.fromDegrees(lon, lat, h + 1), pixelSize: size, color: new Cesium.Color(rgb[0], rgb[1], rgb[2], 1),
        outlineColor: Cesium.Color.BLACK, outlineWidth: 1, disableDepthTestDistance: Number.POSITIVE_INFINITY });
    };
    for (const c of plan.rejected) dot(c.x, c.y, RC[c.reason] || RC.spacing, 6);
    for (const m of plan.masts) dot(m.x, m.y, m.roof ? [0.3, 0.75, 1] : [0.2, 1, 0.35], 11);
    for (const s of plan.S) dot(s.x, s.y, [1, 1, 1], 4);
  }

  // ---------------------------------------------------------------- ground light (post-process spot lights)
  // The nearest masts (up to FL_MAXG) light the ground through the depth buffer, like the headlights in
  // Lights Lite. Only at night (same dusk/dawn fade as the other airport lights).
  const FL_MAXG = 32;
  const FL_SHADER = `
    uniform sampler2D colorTexture;
    uniform sampler2D depthTexture;
    in vec2 v_textureCoordinates;
    #define MAXF ${FL_MAXG}
    uniform vec4 u_flPos[MAXF];     // xyz eye position, w strength
    uniform vec4 u_flDir[MAXF];     // xyz eye direction
    uniform int u_flN;
    uniform vec4 u_flCone;          // x cos(inner), y cos(outer), z range, w falloff
    uniform vec3 u_flCol;
    uniform vec4 u_flSurf;          // x fill, y texture detail, z paint boost, w soft limit
    uniform float u_flLogDepth;
    uniform float u_flVert;         // light on walls / aircraft sides compared with the ground

    vec3 flRay(vec2 uv) {
      vec4 n = czm_inverseProjection * vec4(uv * 2.0 - 1.0, -1.0, 1.0);
      return normalize(n.xyz / n.w);
    }
    vec4 flSurface(vec2 uv) {
      float raw = czm_unpackDepth(texture(depthTexture, uv));
      if (raw >= 0.9999999) return vec4(0.0);
      vec3 p;
      if (u_flLogDepth > 0.5) {
        float zLin = pow(2.0, raw * czm_log2FarDepthFromNearPlusOne) - 1.0 + czm_currentFrustum.x;
        vec3 r = flRay(uv);
        p = r * (zLin / max(-r.z, 1e-4));
      } else {
        float d = czm_readDepth(depthTexture, uv);
        vec4 e = czm_windowToEyeCoordinates(uv * czm_viewport.zw + czm_viewport.xy, d);
        p = e.xyz / e.w;
      }
      if (length(p) > 200000.0) return vec4(0.0);
      return vec4(p, 1.0);
    }
    vec3 flNormal(vec2 uv, vec3 p) {
      vec2 px = 1.0 / czm_viewport.zw;
      vec4 r = flSurface(uv + vec2(px.x, 0.0));
      vec4 l = flSurface(uv - vec2(px.x, 0.0));
      vec4 t = flSurface(uv + vec2(0.0, px.y));
      vec4 b = flSurface(uv - vec2(0.0, px.y));
      vec3 dx1 = r.xyz - p, dx2 = p - l.xyz, dy1 = t.xyz - p, dy2 = p - b.xyz;
      vec3 dx = (r.w < 0.5) ? dx2 : (l.w < 0.5) ? dx1 : (dot(dx1, dx1) < dot(dx2, dx2) ? dx1 : dx2);
      vec3 dy = (t.w < 0.5) ? dy2 : (b.w < 0.5) ? dy1 : (dot(dy1, dy1) < dot(dy2, dy2) ? dy1 : dy2);
      vec3 n = cross(dx, dy);
      float len = length(n);
      if (len < 1e-8) return -normalize(p);
      n /= len;
      if (dot(n, -p) < 0.0) n = -n;
      return n;
    }
    void main() {
      vec4 color = texture(colorTexture, v_textureCoordinates);
      if (u_flN <= 0) { out_FragColor = color; return; }
      vec4 s = flSurface(v_textureCoordinates);
      if (s.w < 0.5) { out_FragColor = color; return; }
      vec3 p = s.xyz;
      vec3 n = flNormal(v_textureCoordinates, p);
      float spill = 0.0;
      for (int i = 0; i < MAXF; i++) {
        if (i >= u_flN) break;
        vec4 L = u_flPos[i];
        vec3 d = p - L.xyz;
        float dist = length(d);
        if (dist > u_flCone.z || dist < 0.5) continue;
        vec3 dn = d / dist;
        float cone = smoothstep(u_flCone.y, u_flCone.x, dot(dn, u_flDir[i].xyz));
        if (cone <= 0.0) continue;
        float att = 1.0 / (1.0 + dist * dist * u_flCone.w);
        float edge = 1.0 - smoothstep(0.6 * u_flCone.z, u_flCone.z, dist);
        float ndl = max(dot(n, -dn), 0.0);
        spill += L.w * cone * att * edge * ndl;
      }
      // floodlights light the apron: surfaces that face up get it all, walls, fuselages and poles much less
      vec3 upEC = normalize(czm_viewRotation * normalize(czm_viewerPositionWC));
      spill *= mix(u_flVert, 1.0, smoothstep(0.6, 0.92, dot(n, upEC)));
      if (spill < 0.0005) { out_FragColor = color; return; }
      // neutral base light with a little of the ground texture, plus extra on bright paint (stand lines)
      vec3 W = vec3(0.2126, 0.7152, 0.0722);
      vec2 o = 6.0 / czm_viewport.zw;
      float lum = dot(color.rgb, W);
      float mean = (lum
        + dot(texture(colorTexture, v_textureCoordinates + vec2(o.x, 0.0)).rgb, W)
        + dot(texture(colorTexture, v_textureCoordinates - vec2(o.x, 0.0)).rgb, W)
        + dot(texture(colorTexture, v_textureCoordinates + vec2(0.0, o.y)).rgb, W)
        + dot(texture(colorTexture, v_textureCoordinates - vec2(0.0, o.y)).rgb, W)) / 5.0;
      float rel = lum / max(mean, 0.004);
      float texMod = clamp(mix(1.0, rel, u_flSurf.y), 0.5, 1.8);
      float paint = smoothstep(1.2, 2.0, rel) * smoothstep(0.008, 0.03, lum - mean);
      vec3 lit = u_flCol * spill * (u_flSurf.x * texMod + u_flSurf.z * paint);
      lit = lit / (1.0 + u_flSurf.w * lit);
      out_FragColor = vec4(color.rgb + max(lit, vec3(0.0)), color.a);
    }`;

  const flG = { stage: null, n: 0, pos: [], dir: [], sel: [], lastSel: 0, failed: false, tmp: null, tmp2: null };
  function flShaderSrc() {
    const v = String((window.Cesium && Cesium.VERSION) || '0').match(/^(\d+)\.(\d+)/);
    const modern = !v || Number(v[1]) > 1 || Number(v[2]) >= 102;
    if (modern) return FL_SHADER;
    return FL_SHADER.replace(/\bin vec2 v_textureCoordinates/, 'varying vec2 v_textureCoordinates')
      .replace(/\btexture\(/g, 'texture2D(').replace(/\bout_FragColor\b/g, 'gl_FragColor');
  }
  function flLightColor() {
    const w = Math.min(1, Math.max(0, FL.gWarm));
    return new Cesium.Cartesian3(1, 0.97 + (0.74 - 0.97) * w, 0.93 + (0.42 - 0.93) * w);
  }
  function flEnsureStage() {
    if (flG.stage || flG.failed) return;
    const scene = geofs.api.viewer.scene;
    try {
      for (let i = 0; i < FL_MAXG; i++) { flG.pos.push(new Cesium.Cartesian4()); flG.dir.push(new Cesium.Cartesian4()); }
      flG.tmp = new Cesium.Cartesian3(); flG.tmp2 = new Cesium.Cartesian3();
      flG.stage = scene.postProcessStages.add(new Cesium.PostProcessStage({
        name: 'kxApronFloodlights',
        fragmentShader: flShaderSrc(),
        uniforms: {
          u_flPos: () => flG.pos,
          u_flDir: () => flG.dir,
          u_flN: () => flG.n,
          u_flCone: () => {
            const outer = Math.min(89, Math.max(5, FL.gBeam / 2));
            const inner = outer * (1 - Math.min(0.95, Math.max(0, FL.gSoft)));
            return new Cesium.Cartesian4(Math.cos(inner * DEG), Math.cos(outer * DEG), FL.gRange, FL.gFalloff * 1e-4);
          },
          u_flCol: flLightColor,
          u_flSurf: () => new Cesium.Cartesian4(FL.gFill, FL.gTexture, FL.gPaint, FL.gSoftLimit),
          u_flVert: () => Math.max(0, FL.gVert),
          u_flLogDepth: () => {
            const fs = scene.frameState;
            return (fs && typeof fs.useLogDepth === 'boolean' ? fs.useLogDepth : !!scene.logarithmicDepthBuffer) ? 1 : 0;
          },
        },
      }));
      scene.preRender.addEventListener(flPreRender);
      // safety net: if the shader breaks rendering, take it out again and restart the render loop
      let checks = 0;
      const guard = setInterval(() => {
        const err = document.querySelector('.cesium-widget-errorPanel');
        if (err && flG.stage) {
          clearInterval(guard);
          try { scene.postProcessStages.remove(flG.stage); } catch (e) { /* ignore */ }
          flG.stage = null; flG.failed = true;
          const v = geofs.api.viewer;
          try { v.useDefaultRenderLoop = false; v.useDefaultRenderLoop = true; } catch (e) { /* ignore */ }
          document.querySelectorAll('.cesium-widget-errorPanel').forEach(el => el.remove());
          fl.gMsg = 'ground light could not start on this GeoFS version';
          log('floodlights: ground light removed after a render error');
        }
        if (++checks > 20) clearInterval(guard);
      }, 500);
    } catch (e) {
      flG.failed = true;
      log('floodlights: ground light stage failed', e);
    }
  }
  // world position + beam direction of every mast (recomputed when the aim angle changes)
  function flMastBeams() {
    const plan = fl.plan;
    if (!plan) return;
    const t = FL.gAim * DEG;
    for (const m of plan.masts) {
      if (!m.enu) continue;
      const local = new Cesium.Cartesian3(m.ax * Math.cos(t), m.ay * Math.cos(t), -Math.sin(t));
      m.wd = Cesium.Cartesian3.normalize(Cesium.Matrix4.multiplyByPointAsVector(m.enu, local, new Cesium.Cartesian3()), new Cesium.Cartesian3());
    }
  }
  function flPreRender(scene) {
    const plan = fl.plan;
    const fade = Math.max(0, fadeFactor);
    if (!FL.enabled || !FL.ground || !plan || !plan.masts.length || fade < 0.01 || !fl.beamsReady) { flG.n = 0; return; }
    const cam = scene.camera.positionWC;
    const now = performance.now();
    if (now - flG.lastSel > 300) {
      flG.lastSel = now;
      const lim = FL.gRange + 1500;
      flG.sel = plan.masts.filter(m => m.wp && m.wd)
        .map(m => ({ m, d: Cesium.Cartesian3.distance(cam, m.wp) }))
        .filter(o => o.d < lim).sort((a, b) => a.d - b.d).slice(0, Math.min(FL_MAXG, FL.gMax)).map(o => o.m);
    }
    const view = scene.camera.viewMatrix;
    const k = fade * FL.gStrength;
    let n = 0;
    for (const m of flG.sel) {
      const p = Cesium.Matrix4.multiplyByPoint(view, m.wp, flG.tmp);
      const d = Cesium.Matrix4.multiplyByPointAsVector(view, m.wd, flG.tmp2);
      Cesium.Cartesian4.fromElements(p.x, p.y, p.z, k * (m.lamps / 3), flG.pos[n]);
      Cesium.Cartesian4.fromElements(d.x, d.y, d.z, 0, flG.dir[n]);
      n++;
    }
    flG.n = n;
    flFovScale(scene);
  }
  // Lamp points have a fixed size in pixels: with a wide field of view the world gets smaller on screen
  // but the points don't, so they look much bigger and brighter. Scale them with the field of view.
  let flFovK = 1;
  function flFovScale(scene) {
    const c = fl.lampColl;
    if (!c || c.isDestroyed()) return;
    let k = 1;
    if (FL.fovComp) {
      const fr = scene.camera.frustum;
      const fovy = (fr && (fr.fovy || fr._fovy)) || 0.8;
      k = Math.tan(30 * DEG) / Math.tan(fovy / 2);
      k = Math.min(1.6, Math.max(0.2, k));
    }
    if (Math.abs(k - flFovK) / flFovK < 0.02 && !c._flDirty) return;
    flFovK = k; c._flDirty = false;
    for (let i = 0; i < c.length; i++) {
      const p = c.get(i);
      if (p._flPx) p.pixelSize = Math.max(1, p._flPx * k * FL.lampSize);
    }
  }

  // ---------------------------------------------------------------- airport selection + build
  function flNearestAirport() {
    const near = geofs.runways && geofs.runways.nearRunways;
    if (!near) return null;
    const [lat, lon] = aircraftLatLon();
    const p = makeProj(lat, lon);
    let best = null;
    for (const id in near) {
      const r = near[id];
      if (!r || !r.icao) continue;
      const g = runwayGeo(r);
      if (!g) continue;
      const mid = [(g.t1[0] + g.t2[0]) / 2, (g.t1[1] + g.t2[1]) / 2];
      const d = Math.hypot(...p.fwd(mid[0], mid[1]));
      if (!best || d < best.d) best = { icao: String(r.icao).toUpperCase(), d, lat: mid[0], lon: mid[1] };
    }
    return best;
  }
  function flReplan() {
    const d = fl.data;
    if (!d) return;
    const plan = flPlan(d.stands, d.ways, d.net, d.proj, { spacing: FL.spacing, headDist: FL.headDist, extraClear: FL.extraClear, height: FL.height });
    applyEdits(plan, d.proj, fl.icao);
    fl.plan = plan;
    const roof = plan.masts.filter(m => m.roof).length, ed = plan.masts.filter(m => m.edited).length;
    fl.msg = `${fl.icao}: ${d.stands.length} stands (${d.src}) · ${plan.masts.length} masts${roof ? ` (${roof} on buildings)` : ''}${ed ? ` · ${ed} edited` : ''}`
      + (d.ways ? '' : '\nno OpenStreetMap: taxiway check from Charts only');
    flRender().catch(e => log('render failed', e));
  }
  async function flBuild(ap) {
    fl.busy = true; fl.icao = ap.icao; fl.status = 'loading'; fl.msg = ap.icao + ': loading stands…';
    flClearPrims(); fl.plan = null; fl.data = null;
    try {
      const ch = await flCharts(ap.icao);
      let stands = ch ? ch.stands : [];
      let src = 'Charts';
      let lat0 = ap.lat, lon0 = ap.lon, bbox;
      if (stands.length) {
        const la = stands.map(s => s.lat), lo = stands.map(s => s.lon);
        lat0 = (Math.min(...la) + Math.max(...la)) / 2; lon0 = (Math.min(...lo) + Math.max(...lo)) / 2;
        const m = 0.006, ml = m / Math.cos(lat0 * DEG);
        bbox = [Math.min(...la) - m, Math.min(...lo) - ml, Math.max(...la) + m, Math.max(...lo) + ml];
      } else {
        const m = 0.025, ml = m / Math.cos(lat0 * DEG);
        bbox = [lat0 - m, lon0 - ml, lat0 + m, lon0 + ml];
      }
      fl.msg = ap.icao + ': loading OpenStreetMap…';
      const ways = await flOsm(bbox);
      if (fl.icao !== ap.icao) return;
      const proj = makeProj(lat0, lon0);
      if (!stands.length && ways) { stands = flStandsFromOsm(ways, proj); src = 'OpenStreetMap'; }
      if (!stands.length && !editsFor(ap.icao).added.length) {
        fl.status = 'none';
        fl.msg = ch === null && !ways ? ap.icao + ': data not reachable (retrying later)' : ap.icao + ': no stand data for this airport';
        if (ch === null && !ways) fl.icao = null;
        return;
      }
      fl.data = { stands, ways, net: ch ? ch.net : [], proj, center: [lat0, lon0], src };
      fl.status = 'ready';
      flReplan();
    } catch (e) {
      log('failed', e);
      fl.status = 'error'; fl.msg = ap.icao + ': failed (' + (e && e.message) + ')'; fl.icao = null;
    } finally { fl.busy = false; fl.lastTry = Date.now(); }
  }
  function flTick() {
    if (!FL.enabled) { if (fl.icao || fl.prims.length || fl.mastPrims.size) flClear(); fl.msg = 'off'; return; }
    if (fl.busy) return;
    const ap = flNearestAirport();
    if (!ap || ap.d > 9000) {
      if (fl.icao && fl.data) {
        const [lat, lon] = aircraftLatLon();
        if (Math.hypot(...makeProj(lat, lon).fwd(fl.data.center[0], fl.data.center[1])) > 20000) flClear();
      }
      if (!fl.icao) fl.msg = 'no airport nearby';
      return;
    }
    if (ap.icao === fl.icao) return;
    if (!fl.icao && Date.now() - fl.lastTry < 30000 && fl.status !== 'idle') return;
    flBuild(ap);
  }

  // ---------------------------------------------------------------- dev mode: move / turn / add / remove masts
  const dev = { on: false, sel: null, drag: null, raf: 0, refine: 0 };
  function canvasPos(e) {
    const cv = geofs.api.viewer.scene.canvas, r = cv.getBoundingClientRect();
    return new Cesium.Cartesian2(e.clientX - r.left, e.clientY - r.top);
  }
  // point on the terrain under the mouse (ignores buildings, aircraft and the masts themselves)
  function groundAt(pos) {
    const scene = geofs.api.viewer.scene;
    const ray = scene.camera.getPickRay(pos);
    const p = ray && scene.globe.pick(ray, scene);
    if (!p) return null;
    const c = Cesium.Cartographic.fromCartesian(p);
    return c ? { lat: c.latitude / DEG, lon: c.longitude / DEG, h: c.height } : null;
  }
  function groundHeightNow(lat, lon) {
    try { const h = geofs.api.viewer.scene.globe.getHeight(Cesium.Cartographic.fromDegrees(lon, lat)); return Number.isFinite(h) ? h : null; } catch (e) { return null; }
  }
  function select(m) {
    const old = dev.sel;
    dev.sel = m;
    if (old && old !== m && old.prim) buildMast(old, true);
    if (m) buildMast(m, true);
    devUI();
  }
  // precise terrain height after a move (the live height comes from the tiles that are loaded)
  function refineHeight(m) {
    clearTimeout(dev.refine);
    dev.refine = setTimeout(async () => {
      const p = { lat: m.lat, lon: m.lon };
      if (await sampleHeights([p]) && Number.isFinite(p.h) && Math.abs(p.h - m.gh) > 0.05 && m.prim) { m.gh = p.h; buildMast(m, true); }
    }, 250);
  }
  function moveMastTo(m, x, y, h) {
    m.x = x; m.y = y;
    const [lat, lon] = fl.data.proj.inv(x, y);
    const gh = Number.isFinite(h) ? h : groundHeightNow(lat, lon);
    if (Number.isFinite(gh)) m.gh = gh;
    m.roof = false;
    buildMast(m, true);
  }
  function onPointerDown(e) {
    if (!dev.on || e.button !== 0 || !fl.plan) return;
    const scene = geofs.api.viewer.scene;
    if (e.target !== scene.canvas) return;
    const pos = canvasPos(e);
    let picked = null;
    try { picked = scene.pick(pos); } catch (err) { picked = null; }
    const m = picked && picked.id && picked.id.kxfl;
    if (m) {
      select(m);
      const g = groundAt(pos);
      dev.drag = { m, dx: g ? m.x - fl.data.proj.fwd(g.lat, g.lon)[0] : 0, dy: g ? m.y - fl.data.proj.fwd(g.lat, g.lon)[1] : 0, moved: false };
      e.preventDefault(); e.stopImmediatePropagation();
      return;
    }
    if (e.shiftKey) {
      const g = groundAt(pos);
      if (!g) return;
      addMast(g);
      e.preventDefault(); e.stopImmediatePropagation();
      return;
    }
    if (dev.sel) select(null);
  }
  function onPointerMove(e) {
    if (!dev.drag) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const pos = canvasPos(e);
    if (dev.raf) return;
    dev.raf = requestAnimationFrame(() => {
      dev.raf = 0;
      const d = dev.drag;
      if (!d) return;
      const g = groundAt(pos);
      if (!g) return;
      const [x, y] = fl.data.proj.fwd(g.lat, g.lon);
      moveMastTo(d.m, x + d.dx, y + d.dy, d.dx || d.dy ? null : g.h);
      d.moved = true;
      devUI();
    });
  }
  function onPointerUp(e) {
    if (!dev.drag) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const d = dev.drag;
    dev.drag = null;
    if (d.moved) { recordEdit(d.m); refineHeight(d.m); flStatusRefresh(); }
  }
  function addMast(g) {
    const proj = fl.data.proj;
    const [x, y] = proj.fwd(g.lat, g.lon);
    // aim at the nearest stand, otherwise the way the camera looks
    let aim = geofs.api.viewer.scene.camera.heading / DEG, best = 150;
    for (const s of fl.plan.S || []) { const d = Math.hypot(s.x - x, s.y - y); if (d < best) { best = d; aim = Math.atan2(s.x - x, s.y - y) / DEG; } }
    const key = 'add:' + Date.now().toString(36);
    const m = { x, y, src: [], code: 'D', h: 26 * FL.height, lamps: 3, key, added: true, edited: true, gh: g.h, uid: Date.now() };
    setAim(m, aim);
    fl.plan.masts.push(m);
    const E = editsFor(fl.icao, true);
    E.added.push({ key, lat: r6(g.lat), lon: r6(g.lon), aim: Math.round(m.aim * 10) / 10, h: 26, code: 'D', lamps: 3 });
    edSave();
    buildMast(m, true);
    select(m);
    refineHeight(m);
    flStatusRefresh();
  }
  function deleteMast(m) {
    const E = editsFor(fl.icao, true);
    if (m.added) E.added = E.added.filter(a => a.key !== m.key);
    else { delete E.moved[m.key]; if (!E.removed.includes(m.key)) E.removed.push(m.key); }
    edSave();
    removeMastVisual(m);
    fl.plan.masts = fl.plan.masts.filter(x => x !== m);
    dev.sel = null;
    devUI(); flStatusRefresh();
  }
  function onKey(e) {
    if (!dev.on || !dev.sel) return;
    const t = (document.activeElement && document.activeElement.tagName) || '';
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t)) return;
    const m = dev.sel, step = e.shiftKey ? 5 : 1;
    const hd = geofs.api.viewer.scene.camera.heading;
    const fx = Math.sin(hd), fy = Math.cos(hd), rx = Math.cos(hd), ry = -Math.sin(hd);
    let handled = true;
    switch (e.code) {
      case 'ArrowUp': moveMastTo(m, m.x + fx * step, m.y + fy * step); break;
      case 'ArrowDown': moveMastTo(m, m.x - fx * step, m.y - fy * step); break;
      case 'ArrowRight': moveMastTo(m, m.x + rx * step, m.y + ry * step); break;
      case 'ArrowLeft': moveMastTo(m, m.x - rx * step, m.y - ry * step); break;
      case 'KeyQ': setAim(m, m.aim - (e.shiftKey ? 1 : 5)); buildMast(m, true); break;
      case 'KeyE': setAim(m, m.aim + (e.shiftKey ? 1 : 5)); buildMast(m, true); break;
      case 'Delete': case 'Backspace': deleteMast(m); break;
      case 'Escape': select(null); break;
      default: handled = false;
    }
    if (!handled) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (dev.sel === m) { recordEdit(m); refineHeight(m); devUI(); }
  }
  function onKeyUp(e) {
    if (dev.on && dev.sel && /^(Arrow|Key[QE]$|Delete|Backspace|Escape)/.test(e.code)) e.stopImmediatePropagation();
  }
  function setDev(on) {
    dev.on = !!on;
    if (!dev.on) { dev.sel = null; dev.drag = null; }
    if (fl.plan) for (const m of fl.plan.masts) if (m.prim) buildMast(m, true);
    devUI();
  }
  function resetAirport() {
    if (!fl.icao) return;
    delete EDITS[fl.icao];
    edSave();
    dev.sel = null;
    flReplan();
  }

  // ---------------------------------------------------------------- copy / paste all settings (to share them)
  function exportText() {
    return JSON.stringify({ script: 'GeoFS Apron Floodlights Dev', version: VERSION, settings: FL, edits: EDITS });
  }
  async function copyText(txt) {
    try { await navigator.clipboard.writeText(txt); return true; } catch (e) { /* fallback */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = txt; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) return true;
    } catch (e) { /* fallback */ }
    window.prompt('Copy these settings:', txt);
    return false;
  }
  function importText(txt) {
    const js = JSON.parse(txt);
    if (!js || typeof js !== 'object') throw new Error('not settings');
    if (js.settings) { for (const k in FL_DEF) if (js.settings[k] !== undefined) FL[k] = js.settings[k]; flSave(); }
    if (js.edits && typeof js.edits === 'object') { for (const k in js.edits) EDITS[k] = js.edits[k]; edSave(); }
    if (fl.data) flReplan();
  }

  // ---------------------------------------------------------------- panel (FLOODLIGHTS button / Alt+J)
  let P = null, statusEl = null, devBox = null;
  const inputs = [];
  function css() {
    if (document.getElementById('kxfl-css')) return;
    const st = document.createElement('style');
    st.id = 'kxfl-css';
    st.textContent = `
      #kxfl-panel { position: fixed; z-index: 100000; width: 310px; max-height: 84vh; overflow: auto; background: rgba(14,16,20,.95);
        color: #e8eaed; border: 1px solid #2c323b; border-radius: 10px; box-shadow: 0 12px 40px rgba(0,0,0,.55);
        font: 12px/1.3 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; user-select: none; }
      #kxfl-panel .h { display: flex; align-items: center; gap: 6px; padding: 7px 8px 7px 10px; background: #181c22; border-bottom: 1px solid #2c323b;
        cursor: grab; font-weight: 700; letter-spacing: .4px; text-transform: uppercase; font-size: 11px; color: #9aa3ad; position: sticky; top: 0; z-index: 1; }
      #kxfl-panel .h span { flex: 1; }
      #kxfl-panel .h button { background: none; border: 0; color: #9aa3ad; cursor: pointer; font-size: 14px; padding: 0 4px; }
      #kxfl-panel .h button:hover { color: #fff; }
      #kxfl-panel .b { padding: 8px 10px 10px; }
      #kxfl-panel details { border: 1px solid rgba(255,255,255,.07); border-radius: 6px; margin: 0 0 6px; background: rgba(255,255,255,.015); }
      #kxfl-panel summary { padding: 6px 8px; cursor: pointer; color: #6cb6ff; font-size: 10.5px; font-weight: 700; letter-spacing: .6px; text-transform: uppercase; }
      #kxfl-panel details[open] > summary { border-bottom: 1px solid rgba(255,255,255,.07); }
      #kxfl-panel .sb { padding: 4px 8px 8px; }
      #kxfl-panel .r { display: grid; grid-template-columns: 112px 1fr 40px; align-items: center; gap: 6px; padding: 3px 0; }
      #kxfl-panel .r label { color: #c3c9d0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      #kxfl-panel .r input[type=range] { width: 100%; accent-color: #6cb6ff; margin: 0; }
      #kxfl-panel .r .v { text-align: right; font: 11px ui-monospace, Consolas, monospace; color: #8fd18f; }
      #kxfl-panel .c { display: flex; align-items: center; justify-content: space-between; padding: 4px 0; color: #c3c9d0; cursor: pointer; }
      #kxfl-panel .c input { accent-color: #6cb6ff; width: 16px; height: 16px; margin: 0; }
      #kxfl-panel .btns { display: flex; gap: 6px; margin-top: 8px; }
      #kxfl-panel .btns button, #kxfl-panel .big { flex: 1; height: 28px; border-radius: 6px; border: 1px solid #2c323b; background: #20252d; color: #e8eaed; cursor: pointer; font-weight: 600; font-size: 12px; }
      #kxfl-panel .btns button:hover, #kxfl-panel .big:hover { border-color: #46505c; }
      #kxfl-panel .big { width: 100%; height: 32px; margin: 2px 0 6px; }
      #kxfl-panel .big.on { background: #6cb6ff; color: #06192b; border-color: transparent; }
      #kxfl-panel .note { color: #8d949e; font-size: 11px; line-height: 1.45; margin: 4px 0; }
      #kxfl-panel .note b { color: #c3c9d0; font-weight: 600; }
      #kxfl-panel .sel { margin: 6px 0; padding: 6px 8px; border-radius: 6px; background: rgba(255,200,40,.08); border: 1px solid rgba(255,200,40,.25); color: #f1d27a; font: 11px ui-monospace, Consolas, monospace; white-space: pre-line; }
      #kxfl-panel .st { margin-top: 8px; color: #8d949e; font: 11px ui-monospace, Consolas, monospace; white-space: pre-line; }`;
    document.head.appendChild(st);
  }
  function buildPanel() {
    css();
    P = document.createElement('div');
    P.id = 'kxfl-panel';
    P.innerHTML = '<div class="h"><span>Apron floodlights dev</span><button title="Close (Alt+J)">✕</button></div><div class="b"></div>';
    const body = P.querySelector('.b');
    ['keydown', 'keyup', 'keypress', 'wheel'].forEach(t => P.addEventListener(t, e => e.stopPropagation()));
    P.querySelector('.h button').onclick = () => togglePanel(false);
    const head = P.querySelector('.h');
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const r = P.getBoundingClientRect(), sx = e.clientX, sy = e.clientY;
      const mv = (ev) => { P.style.left = Math.max(0, r.left + ev.clientX - sx) + 'px'; P.style.top = Math.max(0, r.top + ev.clientY - sy) + 'px'; };
      const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); UI.x = parseFloat(P.style.left); UI.y = parseFloat(P.style.top); uiSave(); };
      document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
    });
    P.style.left = (UI.x != null ? UI.x : Math.max(0, window.innerWidth - 330)) + 'px';
    P.style.top = (UI.y != null ? UI.y : 70) + 'px';

    const sec = (title, open) => {
      const d = document.createElement('details');
      d.open = UI.open[title] != null ? !!UI.open[title] : !!open;
      d.addEventListener('toggle', () => { UI.open[title] = d.open; uiSave(); });
      const s = document.createElement('summary'); s.textContent = title; d.appendChild(s);
      const b = document.createElement('div'); b.className = 'sb'; d.appendChild(b);
      body.appendChild(d);
      return b;
    };
    let replanTimer = null;
    const replanSoon = () => { clearTimeout(replanTimer); replanTimer = setTimeout(() => { if (fl.data) flReplan(); }, 250); };
    const sl = (box, label, key, min, max, step, onChange, title, live) => {
      const r = document.createElement('div'); r.className = 'r'; if (title) r.title = title;
      const l = document.createElement('label'); l.textContent = label;
      const i = document.createElement('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = FL[key];
      const v = document.createElement('span'); v.className = 'v';
      const fmt = x => (step >= 1 ? String(Math.round(x)) : (+x).toFixed(step < 0.1 ? 2 : 1));
      v.textContent = fmt(FL[key]);
      i.oninput = () => { v.textContent = fmt(i.value); if (live !== false) { FL[key] = parseFloat(i.value); if (onChange && live) onChange(); } };
      i.onchange = () => { FL[key] = parseFloat(i.value); flSave(); if (onChange) onChange(); };
      inputs.push(() => { i.value = FL[key]; v.textContent = fmt(FL[key]); });
      r.appendChild(l); r.appendChild(i); r.appendChild(v); box.appendChild(r);
    };
    const ck = (box, label, key, onChange, title) => {
      const r = document.createElement('label'); r.className = 'c'; if (title) r.title = title;
      r.appendChild(document.createTextNode(label));
      const i = document.createElement('input'); i.type = 'checkbox'; i.checked = !!FL[key];
      i.onchange = () => { FL[key] = i.checked; flSave(); if (onChange) onChange(); };
      inputs.push(() => { i.checked = !!FL[key]; });
      r.appendChild(i); box.appendChild(r);
    };
    const lampsDirty = () => { if (fl.lampColl) fl.lampColl._flDirty = true; };
    const beams = () => { if (fl.plan) for (const m of fl.plan.masts) if (m.enu) mastBeam(m); };

    const s1 = sec('Masts', true);
    ck(s1, 'Floodlight masts', 'enabled', () => { if (!FL.enabled) flClear(); else fl.lastTry = 0; });
    ck(s1, 'Show placement zones', 'zones', () => { if (fl.data) flRender(); },
      'Yellow = stand envelope (wingspan + wingtip clearance), red = taxiway, orange = taxilane, pink = runway strip. Dots: green = mast, blue = mast on a building, grey = too close to another mast, other colours = rejected spot.');
    sl(s1, 'Mast spacing (m)', 'spacing', 30, 160, 5, replanSoon, 'Minimum distance between two masts', false);
    sl(s1, 'Head of stand (m)', 'headDist', 5, 45, 1, replanSoon, 'How far in front of the parked aircraft\'s nose the masts stand', false);
    sl(s1, 'Extra clearance (m)', 'extraClear', 0, 15, 0.5, replanSoon, 'Added to the ICAO wingtip and taxiway clearances', false);
    sl(s1, 'Mast height', 'height', 0.6, 1.5, 0.05, replanSoon, null, false);

    const s2 = sec('Light on the ground (night)', false);
    ck(s2, 'Light the ground', 'ground');
    sl(s2, 'Strength', 'gStrength', 0, 6, 0.05, null, null, true);
    sl(s2, 'Reach (m)', 'gRange', 40, 400, 5, null, 'How far the light reaches from the mast', true);
    sl(s2, 'Falloff', 'gFalloff', 0, 20, 0.1, null, 'How fast the light gets weaker with distance (0 = even pool)', true);
    sl(s2, 'Aim down (°)', 'gAim', 10, 90, 1, beams, '90 = straight down, lower = further forward over the stands', true);
    sl(s2, 'Beam width (°)', 'gBeam', 20, 170, 1, null, null, true);
    sl(s2, 'Edge softness', 'gSoft', 0, 0.95, 0.01, null, '0 = hard edge of the light pool, higher = softer', true);
    sl(s2, 'Warmth', 'gWarm', 0, 1, 0.01, null, '0 = white LED, 1 = orange sodium', true);
    sl(s2, 'Base light', 'gFill', 0, 3, 0.05, null, 'How much the lit ground brightens overall', true);
    sl(s2, 'Ground texture', 'gTexture', 0, 1, 0.01, null, 'How much of the ground texture shows through the light', true);
    sl(s2, 'Paint / markings', 'gPaint', 0, 3, 0.05, null, 'Extra light on stand lines and other bright markings', true);
    sl(s2, 'Highlight limit', 'gSoftLimit', 0, 2, 0.05, null, 'Higher = bright spots under the mast are toned down more', true);
    sl(s2, 'Aircraft & walls', 'gVert', 0, 1, 0.01, null, 'How much light falls on aircraft sides, poles and walls (the apron itself always gets all of it)', true);
    sl(s2, 'Masts lit at once', 'gMax', 4, FL_MAXG, 1, null, 'Nearest masts that light the ground (more = heavier on the GPU)', true);

    const s3 = sec('Lamp heads', false);
    sl(s3, 'Lamp brightness', 'brightness', 0, 2, 0.05, flFadeTick, null, true);
    sl(s3, 'Lamp size', 'lampSize', 0.3, 2, 0.05, lampsDirty, null, true);
    ck(s3, 'Size follows FOV', 'fovComp', lampsDirty, 'Lamps keep the same size relative to the scene when you change the field of view');

    devBox = sec('Dev mode: edit masts', false);

    const btns = document.createElement('div'); btns.className = 'btns';
    const copy = document.createElement('button'); copy.textContent = 'Copy settings';
    copy.title = 'Puts all settings and your mast changes on the clipboard, so you can share them';
    copy.onclick = async () => { const ok = await copyText(exportText()); copy.textContent = ok ? 'Copied ✓' : 'Copy settings'; setTimeout(() => { copy.textContent = 'Copy settings'; }, 1600); };
    const paste = document.createElement('button'); paste.textContent = 'Paste settings';
    paste.title = 'Load settings someone shared with you';
    paste.onclick = () => {
      const txt = window.prompt('Paste the settings text:');
      if (!txt) return;
      try { importText(txt); inputs.forEach(f => f()); paste.textContent = 'Loaded ✓'; } catch (e) { paste.textContent = 'Not valid'; }
      setTimeout(() => { paste.textContent = 'Paste settings'; }, 1600);
    };
    const def = document.createElement('button'); def.textContent = 'Defaults';
    def.title = 'All settings back to default (your mast changes stay)';
    def.onclick = () => { Object.assign(FL, FL_DEF); flSave(); inputs.forEach(f => f()); lampsDirty(); flFadeTick(); if (fl.data) flReplan(); };
    btns.appendChild(copy); btns.appendChild(paste); btns.appendChild(def);
    body.appendChild(btns);
    statusEl = document.createElement('div'); statusEl.className = 'st'; body.appendChild(statusEl);
    devUI();
    flStatusRefresh();
  }
  function devUI() {
    if (!devBox) return;
    devBox.innerHTML = '';
    const b = document.createElement('button');
    b.className = 'big' + (dev.on ? ' on' : '');
    b.textContent = dev.on ? 'DEV MODE ON' : 'TURN DEV MODE ON';
    b.onclick = () => setDev(!dev.on);
    devBox.appendChild(b);
    const n = document.createElement('div');
    n.className = 'note';
    n.innerHTML = dev.on
      ? '<b>Click</b> a mast to select it, <b>drag</b> it to move it (it stays on the ground).<br><b>Arrow keys</b> move 1 m (Shift: 5 m), <b>Q / E</b> turn 5° (Shift: 1°), <b>Delete</b> removes it, <b>Esc</b> deselects.<br><b>Shift + click</b> on the ground adds a mast. Edited masts are blue.'
      : 'Move, turn, add or remove masts. Changes are saved per airport and included in Copy settings.';
    devBox.appendChild(n);
    if (dev.on && dev.sel) {
      const m = dev.sel, s = document.createElement('div');
      s.className = 'sel';
      s.textContent = `Selected mast${m.added ? ' (added)' : ''}\n${m.lat.toFixed(6)}, ${m.lon.toFixed(6)}\naims ${Math.round(m.aim)}° · ${Math.round(m.h)} m · ground ${Number.isFinite(m.gh) ? m.gh.toFixed(1) : '?'} m`;
      devBox.appendChild(s);
    }
    if (dev.on) {
      const row = document.createElement('div'); row.className = 'btns';
      const del = document.createElement('button'); del.textContent = 'Delete selected';
      del.disabled = !dev.sel; del.onclick = () => { if (dev.sel) deleteMast(dev.sel); };
      const rs = document.createElement('button'); rs.textContent = 'Undo all here';
      rs.title = 'Remove all your changes at this airport';
      rs.onclick = () => { if (window.confirm(`Remove all mast changes at ${fl.icao || 'this airport'}?`)) resetAirport(); };
      row.appendChild(del); row.appendChild(rs); devBox.appendChild(row);
    }
  }
  function flStatusRefresh() {
    if (!statusEl) return;
    statusEl.textContent = (fl.msg || '…') + (fl.gMsg ? '\n' + fl.gMsg : (FL.ground && flG.stage ? `\nground light: ${flG.n} masts lit` : ''));
  }
  function togglePanel(on) {
    const show = on == null ? !(P && P.isConnected) : on;
    if (show) {
      if (!P) buildPanel();
      const fs = document.fullscreenElement;
      const host = fs && !/^(CANVAS|VIDEO|IMG|IFRAME)$/.test(fs.tagName) ? fs : document.body;
      if (P.parentNode !== host) host.appendChild(P);
      flStatusRefresh();
    } else if (P) P.remove();
    const btn = document.getElementById('kxfl-bar-btn');
    if (btn) btn.classList.toggle('mdl-button--colored', show);
  }
  document.addEventListener('fullscreenchange', () => { if (P && P.isConnected) togglePanel(true); });
  document.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== 'KeyJ') return;
    const t = (document.activeElement && document.activeElement.tagName) || '';
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t)) return;
    e.preventDefault(); e.stopPropagation();
    togglePanel();
  }, true);

  // bottom-bar button
  function insertButton() {
    if (document.getElementById('kxfl-bar-btn')) return true;
    const bar = document.querySelector('.geofs-ui-bottom');
    if (!bar) return false;
    const b = document.createElement('button');
    b.id = 'kxfl-bar-btn';
    b.className = 'mdl-button mdl-js-button geofs-f-standard-ui';
    b.type = 'button';
    b.title = 'Apron floodlights (Alt+J)';
    b.textContent = 'FLOODLIGHTS';
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); togglePanel(); });
    bar.appendChild(b);
    return true;
  }

  // ---------------------------------------------------------------- start
  window.geofsApronFloodlights = {
    version: VERSION, settings: FL, state: fl, edits: () => EDITS,
    plan: () => fl.plan, rebuild() { flClear(); fl.lastTry = 0; flTick(); },
    copySettings: () => copyText(exportText()), exportSettings: exportText, importSettings: importText,
    _geom: { flPlan, flFromCharts, flStandsFromOsm },
  };
  const boot = setInterval(() => {
    if (typeof Cesium === 'undefined' || !window.geofs || !geofs.api || !geofs.api.viewer || !geofs.runways) return;
    clearInterval(boot);
    fadeFactor = computeFade();
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKeyUp, true);
    setInterval(() => { try { flTick(); } catch (e) { log('tick', e); } flStatusRefresh(); }, 2000);
    setInterval(flFadeTick, 2000);
    setInterval(insertButton, 1500);
    insertButton();
    log('v' + VERSION + ' ready (Alt+J)');
  }, 1000);
})();
