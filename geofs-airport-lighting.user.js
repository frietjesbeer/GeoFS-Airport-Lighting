// ==UserScript==
// @name         GeoFS Airport Lighting
// @namespace    geofs-airport-lighting
// @version      1.1.0
// @description  Realistic airport lighting and night ground for GeoFS v4: dense, OpenStreetMap-aligned taxiway and runway lights (edge, centerline, TDZ, approach, working PAPI, displaced thresholds, dusk/dawn fade) plus a softly lit ground at night instead of pitch black. Settings: button in the bottom bar or Alt+L.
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

/*  GeoFS Airport Lighting
 *  - Airport lights: taxiway centerline / edge lights and full runway lighting, placed from
 *    OpenStreetMap where available (falls back to GeoFS data), with a working PAPI.
 *  - Night ground: the ground near airports stays softly visible at night instead of pitch
 *    black, and terrain tiles keep loading at full detail.
 *  Open the settings with the button in the bottom bar or Alt+L. Everything is saved.
 *  Console: airportLightsFix.stats(), gfsNightFix.report()
 */

(function () {
  'use strict';
  if (window.__geofsAirportLighting) return;
  window.__geofsAirportLighting = true;

    // =====================================================================
    //  small UI kit (bottom-bar button + panel style)
    //  Bar button 34x34 like the BTV button, dark panels in BTV style.
    // =====================================================================
    const KX = (() => {
        const STYLE_ID = 'kx-base-style-v1';
        const CSS = `
.kx-barbtn,.kx-barbtn:hover,.kx-barbtn:focus,.kx-barbtn:focus-visible,.kx-barbtn:active{
  display:inline-flex!important;align-items:center;justify-content:center;vertical-align:middle;
  width:34px!important;min-width:34px!important;max-width:34px!important;height:34px!important;
  padding:3px!important;margin:0 0 0 6px!important;box-sizing:border-box!important;
  background:#fff;border:0!important;outline:0!important;box-shadow:none!important;border-radius:6px!important;
  cursor:pointer;pointer-events:auto;-webkit-appearance:none!important;appearance:none!important;flex:none!important}
.kx-barbtn.kx-on{background:#d9d9d9}
.kx-barbtn::-moz-focus-inner{border:0!important}
.kx-barbtn svg{display:block;width:28px;height:28px;pointer-events:none}
.kx-barbtn.kx-float{position:fixed;bottom:8px;z-index:2147483646}
.kx-panel{position:fixed;z-index:2147483645;display:none;box-sizing:border-box;background:rgba(16,18,22,.99);color:#ddd;
  border:1px solid rgba(255,255,255,.20);border-radius:9px;box-shadow:0 7px 24px rgba(0,0,0,.55);
  font:11px/1.35 Arial,Helvetica,sans-serif;user-select:none;text-align:left}
.kx-panel.kx-open{display:block}
.kx-panel *{box-sizing:border-box}
.kx-head{display:flex;align-items:center;gap:8px;padding:7px 9px;background:rgba(45,49,56,.99);
  border-bottom:1px solid rgba(255,255,255,.11);border-radius:9px 9px 0 0;color:#f2f2f2;
  font-weight:800;font-size:12px;letter-spacing:.7px;cursor:grab;touch-action:none}
.kx-head:active{cursor:grabbing}
.kx-head .kx-sub{margin-left:auto;color:#9ba2ab;font:9px monospace;letter-spacing:0;font-weight:400}
.kx-x{all:unset;cursor:pointer;color:#cfd3d8;font-size:16px;line-height:1;padding:0 3px}
.kx-x:hover{color:#fff}
.kx-body{padding:7px;display:flex;gap:6px;align-items:flex-start}
.kx-col{display:flex;flex-direction:column;gap:6px;width:236px}
.kx-sec{padding:6px 7px;border:1px solid rgba(255,255,255,.09);border-radius:5px;background:rgba(255,255,255,.02)}
.kx-sec h4{margin:0 0 4px;display:flex;align-items:center;justify-content:space-between;gap:6px;
  color:#aeb5bd;font-size:9px;font-weight:800;letter-spacing:.6px;text-transform:uppercase}
.kx-sec.kx-off>:not(h4):not(.kx-keep){opacity:.45;pointer-events:none}
.kx-panel textarea{display:block;width:100%;height:58px;resize:none;margin:3px 0 0;padding:4px 6px;border:1px solid #575e68;border-radius:4px;
  background:#111318;color:#d9e6ee;font:11px/1.35 monospace;user-select:text;outline:0}
.kx-panel textarea:focus{border-color:#5d9ac2}
.kx-panel textarea:disabled{opacity:.5}
.kx-row{display:flex;align-items:center;justify-content:space-between;gap:6px;margin:2px 0;min-height:20px}
.kx-row>label{flex:1;color:#cfd3d8;cursor:pointer}
.kx-row>span.kx-l{flex:1;color:#cfd3d8}
.kx-val{color:#72e4a0;font:11px monospace;text-align:right;min-width:42px;white-space:nowrap}
.kx-mut{color:#8d949d;font-size:10px;line-height:1.3}
.kx-readout{color:#72e4a0;font:10px/1.4 monospace;margin-top:3px}
.kx-warn{color:#ffb24c}.kx-bad{color:#ff6b6b}.kx-good{color:#72e4a0}
.kx-panel input[type=range]{flex:1;min-width:60px;accent-color:#5d9ac2;height:14px;margin:0;cursor:pointer}
.kx-panel input[type=number],.kx-panel input[type=text]{width:62px;height:22px;padding:2px 5px;border:1px solid #575e68;
  border-radius:4px;background:#111318;color:#ffb24c;font:11px monospace;user-select:text;margin:0}
.kx-panel input[type=checkbox]{accent-color:#5d9ac2;width:13px;height:13px;margin:0;cursor:pointer}
.kx-panel input.kx-sw{-webkit-appearance:none;appearance:none;width:28px;height:15px;flex:none;border-radius:8px;
  background:#3a3f47;border:1px solid #575e68;position:relative;cursor:pointer;margin:0;transition:background .15s}
.kx-panel input.kx-sw::after{content:'';position:absolute;top:1px;left:1px;width:11px;height:11px;border-radius:50%;
  background:#aeb5bd;transition:left .15s,background .15s}
.kx-panel input.kx-sw:checked{background:#23445a;border-color:#5d9ac2}
.kx-panel input.kx-sw:checked::after{left:14px;background:#72e4a0}
.kx-btn{min-height:22px;padding:2px 8px;border:1px solid #575e68;border-radius:4px;background:#30343b;color:#e7e7e7;
  cursor:pointer;font:700 9px Arial,Helvetica,sans-serif;letter-spacing:.3px;white-space:nowrap;margin:0}
.kx-btn:hover{background:#3a3f47}
.kx-btn.kx-primary{background:#23445a;border-color:#477b9c;color:#fff}
.kx-btn.kx-primary:hover{background:#2b5470}
.kx-btn.kx-engaged{background:#6a3a12;border-color:#ffb24c;color:#fff}
.kx-btn.kx-wide{width:100%}
.kx-btn.kx-big{min-height:28px;font-size:10px}
.kx-btn:disabled{opacity:.5;cursor:default}
.kx-grid2{display:grid;grid-template-columns:1fr 1fr;gap:4px}
.kx-sep{border-top:1px solid rgba(255,255,255,.07);margin:5px 0 4px}
.kx-sec#kxp-sl input[type=number]{width:78px}
.kx-key{min-width:44px;text-align:center;font:10px monospace;padding:1px 5px;min-height:18px}
.kx-key.kx-listen{background:#6a3a12;border-color:#ffb24c;color:#fff}
.kx-panel select{height:22px;padding:1px 4px;border:1px solid #575e68;border-radius:4px;background:#111318;color:#d9e6ee;
  font:11px Arial,Helvetica,sans-serif;max-width:150px;margin:0}
`;
        function injectStyle() {
            if (document.getElementById(STYLE_ID)) return;
            const s = document.createElement('style');
            s.id = STYLE_ID;
            s.textContent = CSS;
            (document.head || document.documentElement).appendChild(s);
        }

        function findBar() {
            return document.querySelector('.geofs-ui-bottom .geofs-ui-right') ||
                   document.querySelector('.geofs-ui-bottom');
        }

        // Bottom-bar button (sorted next to other buttons of the same style).
        function barButton(opt) {
            injectStyle();
            const btn = document.createElement('button');
            btn.id = opt.id;
            btn.type = 'button';
            btn.className = 'kx-barbtn';
            btn.dataset.kxOrder = String(opt.order);
            btn.title = opt.title;
            btn.innerHTML = opt.icon;
            btn.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                opt.onClick();
                btn.blur();
            });
            const t0 = Date.now();
            function mount() {
                const bar = findBar();
                if (!bar) {
                    if (!btn.isConnected && Date.now() - t0 > 10000) {
                        btn.classList.add('kx-float');
                        btn.style.right = (8 + Math.max(0, 4 - opt.order) * 40) + 'px';
                        document.body.appendChild(btn);
                    }
                    return;
                }
                btn.classList.remove('kx-float');
                btn.style.right = '';
                if (btn.parentElement === bar && orderOk(bar)) return;
                const next = [...bar.querySelectorAll(':scope > .kx-barbtn')]
                    .find(b => b !== btn && Number(b.dataset.kxOrder) > opt.order);
                if (next) bar.insertBefore(btn, next); else bar.appendChild(btn);
            }
            function orderOk(bar) {
                const list = [...bar.querySelectorAll(':scope > .kx-barbtn')].map(b => Number(b.dataset.kxOrder));
                return list.every((v, i) => i === 0 || list[i - 1] <= v);
            }
            mount();
            setInterval(mount, 1000);
            return btn;
        }

        // Alt+<code> hotkey, captured before GeoFS sees it.
        function hotkey(code, fn) {
            window.addEventListener('keydown', e => {
                if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.code !== code) return;
                e.preventDefault();
                e.stopImmediatePropagation();
                if (!e.repeat) fn();
            }, true);
        }

        const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

        // Last used panel on top (BTV and Fuel use the highest z-index too).
        function front(panel) {
            document.querySelectorAll('.kx-panel').forEach(p => { if (p !== panel) p.style.zIndex = ''; });
            panel.style.zIndex = '2147483647';
        }

        // Header drag; position saved in localStorage. Returns {place(anchorBtn)}.
        function draggable(panel, handle, storeKey) {
            panel.addEventListener('pointerdown', () => front(panel), true);
            let sx = 0, sy = 0, ox = 0, oy = 0, drag = false;
            function keepOnScreen() {
                const r = panel.getBoundingClientRect();
                panel.style.left = clamp(r.left, 0, Math.max(0, window.innerWidth - 80)) + 'px';
                panel.style.top = clamp(r.top, 0, Math.max(0, window.innerHeight - 40)) + 'px';
            }
            handle.addEventListener('pointerdown', e => {
                if (e.button !== 0 || e.target.closest('button,input,select')) return;
                drag = true;
                sx = e.clientX; sy = e.clientY;
                const r = panel.getBoundingClientRect();
                ox = r.left; oy = r.top;
                panel.style.bottom = 'auto'; panel.style.right = 'auto';
                handle.setPointerCapture(e.pointerId);
                e.preventDefault();
            });
            handle.addEventListener('pointermove', e => {
                if (!drag) return;
                panel.style.left = (ox + e.clientX - sx) + 'px';
                panel.style.top = (oy + e.clientY - sy) + 'px';
            });
            const end = e => {
                if (!drag) return;
                drag = false;
                try { handle.releasePointerCapture(e.pointerId); } catch (_) {}
                keepOnScreen();
                try { localStorage.setItem(storeKey, JSON.stringify([panel.style.left, panel.style.top])); } catch (_) {}
            };
            handle.addEventListener('pointerup', end);
            handle.addEventListener('pointercancel', end);
            // double-click on the header: back to the default spot above the bar button
            handle.addEventListener('dblclick', e => {
                if (e.target.closest('button,input,select')) return;
                try { localStorage.removeItem(storeKey); } catch (_) {}
                api.place(lastAnchor);
            });
            window.addEventListener('resize', () => { if (panel.classList.contains('kx-open')) keepOnScreen(); });
            // content can grow (e.g. extra options appear): keep the whole panel above the bottom edge
            try {
                new ResizeObserver(() => {
                    if (!panel.classList.contains('kx-open') || drag) return;
                    const r = panel.getBoundingClientRect();
                    const maxTop = Math.max(0, window.innerHeight - r.height - 50);
                    if (r.top > maxTop) panel.style.top = maxTop + 'px';
                }).observe(panel);
            } catch (_) {}
            let lastAnchor = null;
            const api = {
                place(anchor) {
                    front(panel);
                    lastAnchor = anchor || lastAnchor;
                    let saved = null;
                    try { saved = JSON.parse(localStorage.getItem(storeKey)); } catch (_) {}
                    if (Array.isArray(saved) && saved.length === 2) {
                        panel.style.left = saved[0]; panel.style.top = saved[1];
                        panel.style.bottom = 'auto';
                        keepOnScreen();
                        return;
                    }
                    const w = panel.offsetWidth || 300, h = panel.offsetHeight || 200;
                    const a = lastAnchor && lastAnchor.isConnected ? lastAnchor.getBoundingClientRect() : null;
                    const cx = a ? a.left + a.width / 2 : window.innerWidth / 2;
                    const top = a ? a.top - h - 10 : window.innerHeight - h - 60;
                    panel.style.left = clamp(cx - w / 2, 8, Math.max(8, window.innerWidth - w - 8)) + 'px';
                    panel.style.top = clamp(top, 8, Math.max(8, window.innerHeight - h - 8)) + 'px';
                    panel.style.bottom = 'auto';
                }
            };
            return api;
        }

        // Keys typed inside our UI must not fly the aircraft.
        function shield(el) {
            ['keydown', 'keyup', 'keypress'].forEach(t => el.addEventListener(t, e => {
                if (e.altKey && /^Key[GFWVL]$/.test(e.code)) return; // let our own Alt hotkeys through
                e.stopPropagation();
            }));
        }

        function blurOnChange(root) {
            root.addEventListener('change', e => {
                const t = e.target;
                if (t && (t.type === 'range' || t.type === 'checkbox' || t.tagName === 'SELECT')) t.blur();
            });
        }

        const ICONS = {
            // runway with edge lights
            lighting: `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M24 6L4 60M40 6L60 60" stroke="#000" stroke-width="4" stroke-linecap="round"/><path d="M32 12v8M32 28v9M32 45v11" stroke="#000" stroke-width="4" stroke-linecap="round"/><g fill="#000"><circle cx="17" cy="14" r="3"/><circle cx="12" cy="29" r="3.5"/><circle cx="6.5" cy="45" r="4"/><circle cx="47" cy="14" r="3"/><circle cx="52" cy="29" r="3.5"/><circle cx="57.5" cy="45" r="4"/></g></svg>`,
        };

        return { injectStyle, barButton, hotkey, draggable, front, shield, blurOnChange, ICONS, clamp };
    })();


  // ---------------------------------------------------------------------
  //  Panel: Night ground | Airport lights
  // ---------------------------------------------------------------------
  const KXV = (() => {
    KX.injectStyle();
    const css = document.createElement('style');
    css.textContent = `
#kxv-panel .kxv-scroll{max-height:calc(100vh - 150px);overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:#575e68 transparent}
#kxv-panel .kxv-scroll::-webkit-scrollbar{width:6px}
#kxv-panel .kxv-scroll::-webkit-scrollbar-thumb{background:#575e68;border-radius:3px}
#kxv-panel .kxv-sub{margin:7px 0 2px;color:#8fb7d2;font-size:9px;font-weight:800;letter-spacing:.6px;text-transform:uppercase;
  border-bottom:1px solid rgba(255,255,255,.07);padding-bottom:2px}
#kxv-panel .kxv-sub:first-child{margin-top:0}
#kxv-panel .kx-row>label,#kxv-panel .kx-row>span.kx-l{min-width:0}
#kxv-panel .kxv-rng{display:flex;align-items:center;gap:5px;flex:0 0 118px}
#kxv-panel .kxv-rng .kx-val{min-width:36px}`;
    (document.head || document.documentElement).appendChild(css);
    const panel = document.createElement('div');
    panel.id = 'kxv-panel';
    panel.className = 'kx-panel';
    panel.innerHTML = `
<div class="kx-head" id="kxv-head">AIRPORT LIGHTING<span class="kx-sub">Alt+L</span><button class="kx-x" id="kxv-close" title="Close">×</button></div>
<div class="kx-body">
  <div class="kx-col" style="width:252px"><div class="kx-sec" id="kxv-ngsec"><h4>Night ground<input type="checkbox" class="kx-sw" id="kxv-ng-on" title="Night ground fix on/off" disabled></h4><div id="kxv-ng"><div class="kx-mut">waiting for GeoFS…</div></div></div></div>
  <div class="kx-col" style="width:300px"><div class="kx-sec"><h4>Airport lights</h4><div id="kxv-alf" class="kxv-scroll"><div class="kx-mut">starting…</div></div></div></div>
</div>`;
    document.body.appendChild(panel);
    KX.shield(panel);
    KX.blurOnChange(panel);
    const place = KX.draggable(panel, panel.querySelector('#kxv-head'), 'geofsAirportLightingPos');
    const openCbs = [];
    const btn = KX.barButton({ id: 'gal-barbtn', order: 5, title: 'Airport Lighting (Alt+L)', icon: KX.ICONS.lighting, onClick: () => setOpen() });
    function setOpen(force) {
      const open = force != null ? !!force : !panel.classList.contains('kx-open');
      if (open === panel.classList.contains('kx-open')) return;
      panel.classList.toggle('kx-open', open);
      btn.classList.toggle('kx-on', open);
      if (open) {
        openCbs.forEach(f => { try { f(); } catch (e) { console.warn('[Airport Lighting]', e); } });
        place.place(btn);
      }
    }
    KX.hotkey('KeyL', () => setOpen());
    panel.querySelector('#kxv-close').addEventListener('click', () => setOpen(false));
    return {
      host: id => {
        const el = document.getElementById(id);
        if (el && el.firstElementChild && el.firstElementChild.classList.contains('kx-mut') && !el.dataset.filled) { el.innerHTML = ''; el.dataset.filled = '1'; }
        return el;
      },
      isOpen: () => panel.classList.contains('kx-open'),
      onOpen: f => openCbs.push(f),
      setOpen,
      toggle: () => setOpen()
    };
  })();

  // =====================================================================
  //  NIGHT GROUND FIX
  // =====================================================================
  (function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------
  const CFG = {
    enabled: true,
    mode: 'night',                    // 'night' = only at night, 'always' = always
    hotkey: { alt: true, key: 't' },  // unused (settings panel: Alt+L)

    // Night detection
    sunElevationNight: -2,            // sun below this (degrees) = night
    lightNight: 0.5,                  // GeoFS sun-light colour below this = night

    // 1) Night ground brightness (GeoFS dims scene.light to ~0.125 and the
    //    globe only gets 0.3 ambient -> ground is almost black)
    night: {
      minLight: 0.16,                 // floor for the scene light colour (0.125 = GeoFS night)
      lightTint: [0.92, 0.96, 1.10],  // slightly cool moonlight tint
      ambient: 0.60,                  // globe.vertexShadowDarkness at night (GeoFS: 0.3)
      lambert: null,                  // globe.lambertDiffuseMultiplier at night (GeoFS: 10); null = leave
    },

    // Night visibility: the scene fades into darkness with distance.
    // Bright pixels (runway/taxi/city lights, glows) are kept.
    distanceDark: {
      enabled: true,
      startM: 150,                    // fully visible up to here
      endM: 2000,                     // maximum darkness from here
      strength: 0.85,                 // 0 = off, 1 = pitch black far away
      keepLightsAbove: 0.45,          // pixels brighter than this are not darkened
    },

    // Only brighten the ground near airports (seam fix + tile loading stay global)
    airportsOnly: true,
    airportRadiusKm: 6,               // full effect within this distance of an airport
    airportFadeKm: 4,                 // then fades out over this distance

    // Imagery: GeoFS uses contrast/saturation 1.25 -> harsher in the dark
    imagery: { contrast: 1.0, gamma: 1.0 },

    // 2) Tile seams
    seams: {
      patchLightsShader: true,        // smooth depth normals in the Lights Lite headlight shader
      showSkirts: true,
      baseColor: [0.05, 0.05, 0.06],
      hideGroundAtmosphereAtNight: true,
      disableHDRAtNight: true,
    },

    // 3) Tile loading / detail
    loading: {
      tileCacheSize: 1000,
      preloadAncestors: true,
      preloadSiblings: true,
      loadingDescendantLimit: 40,
      fogScreenSpaceErrorFactor: 0.5,
      maximumScreenSpaceError: null,  // e.g. 1.5 for sharper tiles; null = leave
      maxRequestsPerServer: 24,
    },
  };

  // ---------------------------------------------------------------------------
  // Saved settings (only what the panel changes)
  // ---------------------------------------------------------------------------
  const NG_KEY = 'kxNightGround';
  const NG_PATHS = ['enabled', 'mode', 'airportsOnly', 'airportRadiusKm', 'night.minLight', 'night.ambient',
    'distanceDark.enabled', 'distanceDark.strength', 'distanceDark.endM', 'seams.patchLightsShader'];
  const ngGet = p => p.split('.').reduce((o, k) => o && o[k], CFG);
  const ngSet = (p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], CFG)[last] = v; };
  try {
    const s = JSON.parse(localStorage.getItem(NG_KEY) || 'null');
    if (s) for (const p of NG_PATHS) if (p in s && typeof s[p] === typeof ngGet(p)) ngSet(p, s[p]);
  } catch (e) {}
  function ngSave() {
    const o = {};
    for (const p of NG_PATHS) o[p] = ngGet(p);
    try { localStorage.setItem(NG_KEY, JSON.stringify(o)); } catch (e) {}
  }

  const LOG = '[NightGroundFix]';
  const IMG_PROPS = ['brightness', 'contrast', 'gamma', 'saturation', 'hue'];
  const originals = new Map();

  let viewer = null;
  let night = false;

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  function override(obj, key, value, id) {
    if (!obj || !(key in obj)) return;
    const k = id + '#' + key;
    if (!originals.has(k)) originals.set(k, { obj, key, value: obj[key] });
    try { if (obj[key] !== value) obj[key] = value; } catch (e) {}
  }

  function restore(id) {
    for (const [k, o] of originals) {
      if (!k.startsWith(id + '#')) continue;
      try { o.obj[o.key] = o.value; } catch (e) {}
      originals.delete(k);
    }
  }

  const active = () => CFG.enabled && (CFG.mode === 'always' || night);

  // ---------------------------------------------------------------------------
  // Airport proximity -> 0..1 factor for the night brightening
  // ---------------------------------------------------------------------------
  let airports = [];          // [{lat, lon}]
  let airportScanAt = 0;
  let airportFactor = 1;
  let nearestAirportKm = null;

  function toLatLon(v) {
    if (!v) return null;
    if (Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number') return { lat: v[0], lon: v[1] };
    if (typeof v === 'object') {
      const lat = v.lat ?? v.latitude ?? (Array.isArray(v.location) ? v.location[0] : undefined);
      const lon = v.lon ?? v.lng ?? v.longitude ?? (Array.isArray(v.location) ? v.location[1] : undefined);
      if (typeof lat === 'number' && typeof lon === 'number') return { lat, lon };
    }
    return null;
  }

  function scanAirports() {
    const g = window.geofs || {};
    const sources = [g.mainAirportList, g.majorAirportList, g.airportList,
      g.runways && g.runways.nearRunways, g.runways && g.runways.runways];
    const out = [];
    for (const src of sources) {
      if (!src || typeof src !== 'object') continue;
      for (const k in src) {
        const p = toLatLon(src[k]);
        if (p && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180) out.push(p);
      }
    }
    if (out.length) airports = out;
    airportScanAt = Date.now();
  }

  function aircraftLatLon() {
    try {
      const lla = window.geofs.aircraft.instance.llaLocation;
      if (lla && typeof lla[0] === 'number') return { lat: lla[0], lon: lla[1] };
    } catch (e) {}
    try {
      const c = window.Cesium.Cartographic.fromCartesian(viewer.scene.camera.positionWC);
      return { lat: c.latitude * 180 / Math.PI, lon: c.longitude * 180 / Math.PI };
    } catch (e) {}
    return null;
  }

  function updateAirportFactor() {
    if (!CFG.airportsOnly) { airportFactor = 1; nearestAirportKm = null; return; }
    // nearRunways changes as you fly, so rescan regularly
    if (Date.now() - airportScanAt > (airports.length ? 15000 : 3000)) scanAirports();
    if (!airports.length) { airportFactor = 1; nearestAirportKm = null; return; } // no data -> don't break the fix
    const me = aircraftLatLon();
    if (!me) return;
    const cosLat = Math.cos(me.lat * Math.PI / 180);
    let best = Infinity;
    for (const a of airports) {
      const dLat = a.lat - me.lat;
      let dLon = a.lon - me.lon;
      if (dLon > 180) dLon -= 360; else if (dLon < -180) dLon += 360;
      const d2 = dLat * dLat + (dLon * cosLat) * (dLon * cosLat);
      if (d2 < best) best = d2;
    }
    nearestAirportKm = Math.sqrt(best) * 111.2;
    const t = (nearestAirportKm - CFG.airportRadiusKm) / Math.max(0.1, CFG.airportFadeKm);
    const target = 1 - Math.max(0, Math.min(1, t));
    airportFactor += (target - airportFactor) * 0.35; // smooth, no sudden jumps
    if (Math.abs(target - airportFactor) < 0.01) airportFactor = target;
  }

  // Night brightening strength (0 = GeoFS default, 1 = full fix)
  const brighten = () => (active() ? airportFactor : 0);
  const mix = (a, b, f) => a + (b - a) * f;

  // ---------------------------------------------------------------------------
  // Imagery layers: intercept GeoFS values
  // ---------------------------------------------------------------------------
  function effective(prop, wanted) {
    const w = wanted[prop];
    const f = brighten();
    if (f <= 0 || typeof w !== 'number') return w;
    if (prop === 'contrast') return mix(w, CFG.imagery.contrast, f);
    if (prop === 'gamma') return mix(w, CFG.imagery.gamma, f);
    return w;
  }

  function hookLayer(layer) {
    if (!layer || layer.__gnfWanted) return;
    const wanted = {};
    for (const p of IMG_PROPS) {
      wanted[p] = layer[p];
      try {
        Object.defineProperty(layer, p, {
          configurable: true, enumerable: true,
          get() { return effective(p, wanted); },
          set(v) { wanted[p] = v; },
        });
      } catch (e) {}
    }
    layer.__gnfWanted = wanted;
  }

  function hookAllLayers() {
    const layers = viewer.imageryLayers;
    for (let i = 0; i < layers.length; i++) hookLayer(layers.get(i));
  }

  // ---------------------------------------------------------------------------
  // Scene light: GeoFS sets a dim colour at night; we keep its value and
  // apply a floor on top (restored exactly when toggled off / daytime)
  // ---------------------------------------------------------------------------
  let ourLightColor = null;
  let geofsLightColor = null;

  function readGeofsLight() {
    const light = viewer.scene.light;
    if (!light || !light.color) return null;
    if (light.color !== ourLightColor) geofsLightColor = light.color.clone ? light.color.clone() : light.color;
    return geofsLightColor;
  }

  function applyLight() {
    const light = viewer.scene.light;
    const base = readGeofsLight();
    if (!light || !base) return;
    const f = brighten();
    if (f <= 0) {
      if (light.color === ourLightColor) light.color = geofsLightColor;
      ourLightColor = null;
      return;
    }
    const m = CFG.night.minLight, t = CFG.night.lightTint;
    const c = new window.Cesium.Color(
      mix(base.red, Math.max(base.red, m * t[0]), f),
      mix(base.green, Math.max(base.green, m * t[1]), f),
      mix(base.blue, Math.max(base.blue, m * t[2]), f),
      1
    );
    if (!ourLightColor || !window.Cesium.Color.equals(c, ourLightColor)) {
      ourLightColor = c;
      light.color = c;
    } else if (light.color !== ourLightColor) {
      light.color = ourLightColor;
    }
  }

  // ---------------------------------------------------------------------------
  // Night detection
  // ---------------------------------------------------------------------------
  function sunElevationDeg() {
    try {
      const C = window.Cesium;
      const time = viewer.clock.currentTime;
      let sun = C.Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(time, new C.Cartesian3());
      const m = C.Transforms.computeIcrfToFixedMatrix(time, new C.Matrix3()) ||
                C.Transforms.computeTemeToPseudoFixedMatrix(time, new C.Matrix3());
      sun = C.Matrix3.multiplyByVector(m, sun, sun);
      const cam = viewer.scene.camera.positionWC;
      const up = C.Ellipsoid.WGS84.geodeticSurfaceNormal(cam, new C.Cartesian3());
      const dir = C.Cartesian3.normalize(C.Cartesian3.subtract(sun, cam, new C.Cartesian3()), new C.Cartesian3());
      const d = Math.max(-1, Math.min(1, C.Cartesian3.dot(up, dir)));
      return 90 - Math.acos(d) * 180 / Math.PI;
    } catch (e) { return null; }
  }

  function detectNight() {
    const base = readGeofsLight();
    if (base && Math.max(base.red, base.green, base.blue) < CFG.lightNight) return true;
    const el = sunElevationDeg();
    return el !== null && el < CFG.sunElevationNight;
  }

  // ---------------------------------------------------------------------------
  // Lights Lite headlight shader: its normals come from the depth buffer, and
  // the tiny depth steps at terrain tile edges turn into dotted seam lines.
  // Replacement: pick the cleanest of the 4 one-sided normals and snap
  // near-level ground to the local up vector.
  // ---------------------------------------------------------------------------
  const NORMAL_SIG = 'vec3 normalAt(vec2 uv, vec3 p) {';
  const NORMAL_NEW = `vec3 normalAt(vec2 uv, vec3 p) {
      vec2 px = 1.0 / czm_viewport.zw;
      vec4 r = surfaceAt(uv + vec2(px.x, 0.0));
      vec4 l = surfaceAt(uv - vec2(px.x, 0.0));
      vec4 t = surfaceAt(uv + vec2(0.0, px.y));
      vec4 b = surfaceAt(uv - vec2(0.0, px.y));
      vec3 dx1 = r.xyz - p;
      vec3 dx2 = p - l.xyz;
      vec3 dy1 = t.xyz - p;
      vec3 dy2 = p - b.xyz;
      vec3 wp = (czm_inverseView * vec4(p, 1.0)).xyz;
      vec3 up = normalize(czm_viewRotation * normalize(wp));
      vec3 best = vec3(0.0);
      float bestScore = -2.0;
      for (int i = 0; i < 4; i++) {
        bool useX1 = (i == 0 || i == 2);
        bool useY1 = (i < 2);
        if ((useX1 ? r.w : l.w) < 0.5 || (useY1 ? t.w : b.w) < 0.5) continue;
        vec3 c = cross(useX1 ? dx1 : dx2, useY1 ? dy1 : dy2);
        float len = length(c);
        if (len < 1e-8) continue;
        c /= len;
        if (dot(c, -p) < 0.0) c = -c;
        float s = dot(c, up);
        if (s > bestScore) { bestScore = s; best = c; }
      }
      if (bestScore < -1.5) return -normalize(p);
      return normalize(mix(best, up, smoothstep(0.75, 0.97, bestScore)));
    }`;

  function findFunctionEnd(src, start) {
    let depth = 0;
    for (let i = src.indexOf('{', start); i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) return i + 1;
    }
    return -1;
  }

  function reloadStage(stage) {
    // Toggling enabled makes Cesium release and rebuild the draw command
    stage.enabled = false;
    requestAnimationFrame(() => requestAnimationFrame(() => { stage.enabled = true; }));
  }

  function patchLightsShader() {
    let pps;
    try { pps = viewer.scene.postProcessStages; } catch (e) { return; }
    const want = CFG.enabled && CFG.seams.patchLightsShader;
    for (let i = 0; i < pps.length; i++) {
      const st = pps.get(i);
      const src = st && st._fragmentShader;
      if (typeof src !== 'string') continue;
      if (!st.__gnfOrig) {
        if (src.indexOf(NORMAL_SIG) === -1 || src.indexOf('surfaceAt(') === -1) continue;
        st.__gnfOrig = src;
        const start = src.indexOf(NORMAL_SIG);
        const end = findFunctionEnd(src, start);
        if (end < 0) continue;
        st.__gnfPatched = src.slice(0, start) + NORMAL_NEW + src.slice(end);
      }
      const target = want ? st.__gnfPatched : st.__gnfOrig;
      if (st._fragmentShader !== target) {
        st._fragmentShader = target;
        reloadStage(st);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Distance darkness (post-process): fades the scene to black with distance
  // ---------------------------------------------------------------------------
  const DARK_FS = `
    uniform sampler2D colorTexture;
    uniform sampler2D depthTexture;
    uniform float u_strength;
    uniform float u_start;
    uniform float u_end;
    uniform float u_keep;
    uniform float u_logDepth;
    in vec2 v_textureCoordinates;

    float sceneDistance(vec2 uv) {
      float raw = czm_unpackDepth(texture(depthTexture, uv));
      if (raw >= 0.9999999) return -1.0;
      if (u_logDepth > 0.5) {
        vec4 n = czm_inverseProjection * vec4(uv * 2.0 - 1.0, -1.0, 1.0);
        vec3 r = normalize(n.xyz / n.w);
        float zLin = pow(2.0, raw * czm_log2FarDepthFromNearPlusOne) - 1.0 + czm_currentFrustum.x;
        return length(r * (zLin / max(-r.z, 1e-4)));
      }
      float d = czm_readDepth(depthTexture, uv);
      vec4 e = czm_windowToEyeCoordinates(uv * czm_viewport.zw + czm_viewport.xy, d);
      return length(e.xyz / e.w);
    }

    void main() {
      vec4 col = texture(colorTexture, v_textureCoordinates);
      out_FragColor = col;
      if (u_strength <= 0.0) return;
      float dist = sceneDistance(v_textureCoordinates);
      if (dist < 0.0) return;                       // sky
      float k = smoothstep(u_start, u_end, dist) * u_strength;
      float lum = dot(col.rgb, vec3(0.2126, 0.7152, 0.0722));
      k *= 1.0 - smoothstep(u_keep * 0.7, u_keep, lum); // keep lights
      out_FragColor = vec4(col.rgb * (1.0 - k), col.a);
    }`;

  let darkStage = null;

  function updateDarkStage() {
    const D = CFG.distanceDark;
    const want = CFG.enabled && D.enabled;
    const pps = viewer.scene.postProcessStages;
    if (!want) {
      if (darkStage) darkStage.enabled = false;
      return;
    }
    if (!darkStage || darkStage.isDestroyed && darkStage.isDestroyed()) {
      darkStage = pps.add(new window.Cesium.PostProcessStage({
        name: 'gnf_distance_dark',
        fragmentShader: DARK_FS,
        uniforms: {
          u_strength: () => brighten() * CFG.distanceDark.strength,
          u_start: () => CFG.distanceDark.startM,
          u_end: () => Math.max(CFG.distanceDark.endM, CFG.distanceDark.startM + 1),
          u_keep: () => CFG.distanceDark.keepLightsAbove,
          u_logDepth: () => (viewer.scene.logarithmicDepthBuffer ? 1.0 : 0.0),
        },
      }));
    }
    darkStage.enabled = brighten() > 0.001;
  }

  // ---------------------------------------------------------------------------
  // Globe / scene settings
  // ---------------------------------------------------------------------------
  function applyGlobe() {
    const s = viewer.scene, g = s.globe;
    if (!CFG.enabled) { restore('load'); restore('seam'); restore('night'); return; }

    const L = CFG.loading;
    override(g, 'tileCacheSize', L.tileCacheSize, 'load');
    override(g, 'preloadAncestors', L.preloadAncestors, 'load');
    override(g, 'preloadSiblings', L.preloadSiblings, 'load');
    override(g, 'loadingDescendantLimit', L.loadingDescendantLimit, 'load');
    if (s.fog) override(s.fog, 'screenSpaceErrorFactor', L.fogScreenSpaceErrorFactor, 'load');
    if (L.maximumScreenSpaceError != null) override(g, 'maximumScreenSpaceError', L.maximumScreenSpaceError, 'load');
    try {
      const RS = window.Cesium.RequestScheduler;
      if (RS && L.maxRequestsPerServer) override(RS, 'maximumRequestsPerServer', L.maxRequestsPerServer, 'load');
    } catch (e) {}

    override(g, 'showSkirts', CFG.seams.showSkirts, 'seam');

    if (active()) {
      const S = CFG.seams, N = CFG.night;
      if (S.baseColor) {
        const c = new window.Cesium.Color(S.baseColor[0], S.baseColor[1], S.baseColor[2], 1);
        if (!g.baseColor || !window.Cesium.Color.equals(g.baseColor, c)) override(g, 'baseColor', c, 'night');
      }
      if (S.hideGroundAtmosphereAtNight) override(g, 'showGroundAtmosphere', false, 'night');
      if (S.disableHDRAtNight) override(s, 'highDynamicRange', false, 'night');
      const f = brighten();
      const orig = (key) => {
        const o = originals.get('night#' + key);
        return o ? o.value : g[key];
      };
      if (N.ambient != null) override(g, 'vertexShadowDarkness', mix(orig('vertexShadowDarkness'), N.ambient, f), 'night');
      if (N.lambert != null) override(g, 'lambertDiffuseMultiplier', mix(orig('lambertDiffuseMultiplier'), N.lambert, f), 'night');
    } else {
      restore('night');
    }
  }

  // ---------------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------------
  function tick() {
    try {
      hookAllLayers();
      const was = night;
      night = detectNight();
      if (was !== night) console.log(LOG, night ? 'night - fix active' : 'day - fix idle');
      updateAirportFactor();
      applyLight();
      applyGlobe();
      patchLightsShader();
      updateDarkStage();
      if (viewer.scene.requestRender) viewer.scene.requestRender();
    } catch (e) {
      console.warn(LOG, e);
    }
  }

  // ---------------------------------------------------------------------------
  // Toast + hotkey
  // ---------------------------------------------------------------------------
  function toast(text) {
    let el = document.getElementById('gnf-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'gnf-toast';
      el.style.cssText = 'position:fixed;top:70px;left:50%;transform:translateX(-50%);z-index:99999;' +
        'background:rgba(0,0,0,.8);color:#fff;font:13px sans-serif;padding:6px 12px;border-radius:6px;' +
        'pointer-events:none;transition:opacity .3s';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = '0'; }, 1500);
  }

  function toggle() {
    CFG.enabled = !CFG.enabled;
    ngSave();
    tick();
    try { ngUI.sync(); } catch (e) {}
    toast('Night Ground Fix: ' + (CFG.enabled ? 'ON' : 'OFF') + (CFG.enabled && !night && CFG.mode === 'night' ? ' (idle - daytime)' : ''));
    return CFG.enabled;
  }


  // ---------------------------------------------------------------------------
  // Diagnostics: gfsNightFix.report()
  // ---------------------------------------------------------------------------
  function report() {
    const s = viewer.scene, g = s.globe;
    const lc = s.light && s.light.color;
    console.log(LOG, {
      enabled: CFG.enabled, night, sunElevation: sunElevationDeg(),
      airportsOnly: CFG.airportsOnly, airportsKnown: airports.length,
      nearestAirportKm: nearestAirportKm && +nearestAirportKm.toFixed(2),
      brightenFactor: +brighten().toFixed(2),
      lightNow: lc && [lc.red, lc.green, lc.blue],
      lightGeoFS: geofsLightColor && [geofsLightColor.red, geofsLightColor.green, geofsLightColor.blue],
      ambient: g.vertexShadowDarkness, lambert: g.lambertDiffuseMultiplier,
      enableLighting: g.enableLighting, showGroundAtmosphere: g.showGroundAtmosphere,
      showSkirts: g.showSkirts, sse: g.maximumScreenSpaceError, tileCacheSize: g.tileCacheSize,
      fogSSEFactor: s.fog && s.fog.screenSpaceErrorFactor, hdr: s.highDynamicRange,
      lightsShaderPatched: (() => {
        for (let i = 0; i < s.postProcessStages.length; i++) {
          const st = s.postProcessStages.get(i);
          if (st.__gnfOrig) return st._fragmentShader === st.__gnfPatched;
        }
        return 'Lights Lite shader not found';
      })(),
    });
  }

  // ---------------------------------------------------------------------------
  // Panel (Night ground column)
  // ---------------------------------------------------------------------------
  const ngUI = (() => {
    const host = KXV.host('kxv-ng');
    const sec = document.getElementById('kxv-ngsec');
    const on = document.getElementById('kxv-ng-on');
    host.innerHTML = `
<div class="kx-row"><span class="kx-l">Active</span><select id="kxv-ng-mode"><option value="night">at night</option><option value="always">always</option></select></div>
<div class="kxv-sub">Ground</div>
<div class="kx-row"><span class="kx-l">Ground light</span><span class="kxv-rng"><input type="range" id="kxv-ng-light" min="0.12" max="0.40" step="0.01"><span class="kx-val" id="kxv-ng-light-v"></span></span></div>
<div class="kx-row"><span class="kx-l">Shadow fill</span><span class="kxv-rng"><input type="range" id="kxv-ng-amb" min="0.3" max="1" step="0.05"><span class="kx-val" id="kxv-ng-amb-v"></span></span></div>
<div class="kx-row"><label for="kxv-ng-apt">Only near airports</label><input type="checkbox" class="kx-sw" id="kxv-ng-apt"></div>
<div class="kx-row"><span class="kx-l">Airport radius</span><span class="kxv-rng"><input type="range" id="kxv-ng-rad" min="1" max="20" step="0.5"><span class="kx-val" id="kxv-ng-rad-v"></span></span></div>
<div class="kxv-sub">Darkness with distance</div>
<div class="kx-row"><label for="kxv-ng-dd">Fade far ground to dark</label><input type="checkbox" class="kx-sw" id="kxv-ng-dd"></div>
<div class="kx-row"><span class="kx-l">Strength</span><span class="kxv-rng"><input type="range" id="kxv-ng-dds" min="0" max="1" step="0.05"><span class="kx-val" id="kxv-ng-dds-v"></span></span></div>
<div class="kx-row"><span class="kx-l">Fully dark at</span><span class="kxv-rng"><input type="range" id="kxv-ng-dde" min="500" max="8000" step="100"><span class="kx-val" id="kxv-ng-dde-v"></span></span></div>
<div class="kxv-sub">Headlights (Lights Lite)</div>
<div class="kx-row"><label for="kxv-ng-seam" title="Smooths the ground normals in the headlight shader, so tile edges don't show as dotted lines">No tile-seam lines</label><input type="checkbox" class="kx-sw" id="kxv-ng-seam"></div>
<div class="kx-readout" id="kxv-ng-status"></div>
<div class="kx-mut" style="margin-top:3px">Lights the ground softly at night (like moonlight) instead of pitch black, and keeps terrain tiles loading at full detail.</div>`;
    const $ = id => document.getElementById(id);
    const sliders = [
      ['kxv-ng-light', 'night.minLight', v => v.toFixed(2)],
      ['kxv-ng-amb', 'night.ambient', v => v.toFixed(2)],
      ['kxv-ng-rad', 'airportRadiusKm', v => v.toFixed(1) + ' km'],
      ['kxv-ng-dds', 'distanceDark.strength', v => Math.round(v * 100) + '%'],
      ['kxv-ng-dde', 'distanceDark.endM', v => (v / 1000).toFixed(1) + ' km'],
    ];
    const switches = [['kxv-ng-apt', 'airportsOnly'], ['kxv-ng-dd', 'distanceDark.enabled'], ['kxv-ng-seam', 'seams.patchLightsShader']];
    function sync() {
      on.disabled = false;
      on.checked = !!CFG.enabled;
      sec.classList.toggle('kx-off', !CFG.enabled);
      $('kxv-ng-mode').value = CFG.mode;
      for (const [id, p, fmt] of sliders) { $(id).value = ngGet(p); $(id + '-v').textContent = fmt(+ngGet(p)); }
      for (const [id, p] of switches) $(id).checked = !!ngGet(p);
      $('kxv-ng-rad').disabled = !CFG.airportsOnly;
      $('kxv-ng-dds').disabled = $('kxv-ng-dde').disabled = !CFG.distanceDark.enabled;
      status();
    }
    function changed() { ngSave(); if (viewer) tick(); sync(); }
    on.addEventListener('change', () => { CFG.enabled = on.checked; changed(); });
    $('kxv-ng-mode').addEventListener('change', e => { CFG.mode = e.target.value; changed(); });
    for (const [id, p, fmt] of sliders) {
      $(id).addEventListener('input', e => { ngSet(p, +e.target.value); $(id + '-v').textContent = fmt(+e.target.value); if (viewer) tick(); });
      $(id).addEventListener('change', () => changed());
    }
    for (const [id, p] of switches) $(id).addEventListener('change', e => { ngSet(p, e.target.checked); changed(); });
    function status() {
      const el = $('kxv-ng-status');
      if (!viewer) { el.textContent = 'waiting for GeoFS…'; return; }
      if (!CFG.enabled) { el.textContent = 'off'; return; }
      const f = brighten();
      const when = night ? 'night' : 'day';
      let t = active() ? `${when} · effect ${Math.round(f * 100)}%` : `${when} · idle until night`;
      if (CFG.airportsOnly && nearestAirportKm != null) t += `\nnearest airport ${nearestAirportKm.toFixed(1)} km`;
      el.style.whiteSpace = 'pre-line';
      el.textContent = t;
    }
    KXV.onOpen(sync);
    setInterval(() => { if (KXV.isOpen()) status(); }, 1000);
    sync();
    return { sync };
  })();

  window.gfsNightFix = { CFG, report, tick, toggle };

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  const boot = setInterval(() => {
    const v = window.geofs && window.geofs.api && window.geofs.api.viewer;
    if (!v || !v.scene || !v.scene.globe || !window.Cesium) return;
    clearInterval(boot);
    viewer = v;
    viewer.imageryLayers.layerAdded.addEventListener((layer) => { hookLayer(layer); tick(); });
    // Safety net: if our distance-darkness shader fails, drop it and keep rendering
    try {
      viewer.scene.renderError.addEventListener((scene, err) => {
        if (!darkStage) return;
        console.warn(LOG, 'render error - disabling distance darkness', err);
        CFG.distanceDark.enabled = false;
        try { ngUI.sync(); } catch (e) {}
        try { viewer.scene.postProcessStages.remove(darkStage); } catch (e) {}
        darkStage = null;
        try { viewer.useDefaultRenderLoop = true; } catch (e) {}
      });
    } catch (e) {}
    tick();
    ngUI.sync();
    setInterval(tick, 1000);
    console.log(LOG, 'loaded - settings: Alt+L, gfsNightFix.report() for diagnostics');
  }, 500);
  })();


  // =====================================================================
  //  AIRPORT LIGHTS FIX
  // =====================================================================
  (function () {
  'use strict';

  // ===========================================================================
  // Defaults (changed settings are stored in localStorage; ALT+L opens the panel)
  // ===========================================================================
  const DEFAULTS = {
    taxi: {
      enabled: true,

      centerStraight: 15,     // m between green centerline lights on straight parts (ICAO)
      centerCurve: 7.5,       // m in curves (ICAO)
      curveRadius: 400,       // m. Tighter than this counts as a curve
      maxGap: 32,             // m. Bigger gap = new taxiway piece
      maxTurnDeg: 85,
      smoothing: 0.5,

      edges: 'on',            // blue edge lights: 'on' | 'dim' | 'off'
      edgeSpacing: 7.5,       // m (GeoFS: 15)
      edgeMaxHalfWidth: 25,   // m. Edges further out are pulled in
      edgeOutlier: 60,        // m. Further = data error, dropped
      noEdgesOnRunway: true,  // no blue lights on runways
      runwayMargin: 10,       // m around the runway
      noEdgesOnApron: true,   // no blue lights on aprons / inside other taxiways
      apronHalfWidth: 30,     // m. Wider rows are treated as apron

      greenBrightness: 0.75,
      blueBrightness: 0.5,
      dimFactor: 0.4,         // blue brightness factor when edges = 'dim'
      size: 0.6,              // m (perspective mode)
      nearDist: 5, nearScale: 0.07, farDist: 1500, farScale: 0.012, // pixel mode
      maxDistance: 6000,

      heightMode: 'sample',   // 'sample' | 'clamp'
      heightOffset: 0.15,

      // Far away (perspective mode): crisp pixel dots, a bit brighter than close by (like the runway)
      farEnabled: true,
      farSwitch: 400,       // m. Around this distance the crisp far lights take over
      farBand: 300,         // m. Width of the smooth cross-fade
      farNearPx: 4,         // px at the switch distance
      farFarPx: 2,          // px at farModeDist
      farModeDist: 6000,
      farSize: 1,           // multiplier (panel: "Visibility far away")
      farBoost: 1.25,       // far lights are this much brighter
    },

    runway: {
      enabled: true,

      centerSpacing: 15,
      edgeSpacing: 10,
      edgeOutset: 0,
      colorCoding: true,
      thresholdSpacing: 3,
      wingBars: true,

      tdz: true, tdzLength: 900, tdzSpacing: 30, tdzInner: 9, tdzLights: 4,
      approach: true, approachLength: 900, approachSpacing: 30, approachCat2: true,

      papi: true,
      papiDistance: 350,
      papiEdgeGap: 15,
      papiSpacing: 9,
      papiAngles: [3.5, 3.17, 2.83, 2.5],
      papiHeight: 1,
      papiNearScale: 0.13, papiFarScale: 0.045, papiFarDist: 4000,

      heightMode: 'sample',
      heightOffset: 0.2,

      brightness: 0.9,
      size: 1.2,              // m (perspective mode)
      nearDist: 5, nearScale: 0.08, farDist: 4000, farScale: 0.018, // pixel mode
      maxDistance: 30000,
      roleScale:      { edge: 1.15, center: 0.7, tdz: 0.7, threshold: 1.2, approach: 1.1 },

      // Far away (perspective mode): crisp pixel-sized dots instead of tiny metre-sized glows
      farEnabled: true,
      farSwitch: 1500,      // m. Around this distance the crisp far lights take over
      farBand: 1000,        // m. Width of the smooth cross-fade (1000..2000 m)
      focusActive: true,    // only the runway you line up with (and its parallels) gets the bright far lights,
                            // approach lights, TDZ, PAPI and colour coding; other runways stay calm
      cautionZone: true,    // yellow edge lights on the last 600 m
      farNearPx: 8,         // px at the switch distance
      farFarPx: 2,          // px at farModeDist
      farEdgeEvery: 3,      // far away only every n-th edge light (close spacing merges into a bar)
      farSideBrightness: 0.4, // far lights of runways you are NOT lined up with
      farModeDist: 15000,
      farSize: 1,           // multiplier (panel: "Runway visibility far away")
      farEyeOffset: 3,      // m towards the camera, keeps far lights from sinking into terrain
      roleBrightness: { edge: 1.0,  center: 0.6, tdz: 0.6, threshold: 1.0, approach: 1.0 },
    },

    // Perspective: size in metres (near = big, far = small) with a minimum size far away
    perspective: {
      enabled: true,
      nearDist: 10, nearValue: 0.5,          // closer than this: half size (no huge blobs under the nose)
      taxiFarDist: 3000, taxiBoost: 4,       // far lights get up to this factor so they stay visible
      runwayFarDist: 20000, runwayBoost: 12,
    },

    // Dusk / dawn fade based on the sun elevation at the camera
    fade: {
      enabled: true,
      sunOff: 2,     // sun above this (degrees) = lights off
      sunFull: -5,   // sun below this = lights fully on
    },

    // OpenStreetMap: exact positions for runways and taxiways (falls back to GeoFS data)
    osm: {
      enabled: true,
      taxiways: true,
      runways: true,
      taxiwayWidth: 23,     // m, when OSM has no width tag
      edgeOffset: 1.5,      // m outside the pavement edge
      taxilaneEdges: false, // taxilanes (apron lanes) get green only
      cacheDays: 14,
    },

    uniform: true,
    scaleJitter: 0.1,
    debug: false,
  };

  const STORE_KEY = 'airportLightsFix.v3';
  const clone = o => JSON.parse(JSON.stringify(o));

  function deepMerge(t, s) {
    for (const k in s) {
      if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) && t[k] && typeof t[k] === 'object') deepMerge(t[k], s[k]);
      else if (k in t || typeof t !== 'object') t[k] = s[k];
      else t[k] = s[k];
    }
    return t;
  }

  const CONFIG = clone(DEFAULTS);
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (saved) {
      // settings saved by older versions: keep the user's choices, but take over new defaults
      if (!saved._v || saved._v < 35) { if (saved.runway) { delete saved.runway.farSwitch; delete saved.runway.farBand; } }
      if ((!saved._v || saved._v < 37) && saved.taxi) {   // taxiway crisp lights: twice the reach
        saved.taxi.maxDistance = Math.min(12000, (saved.taxi.maxDistance || 3000) * 2);
        saved.taxi.farModeDist = Math.min(12000, (saved.taxi.farModeDist || 3000) * 2);
      }
      if (!saved._v || saved._v < 36) { if (saved.runway) { delete saved.runway.farFarPx; delete saved.runway.farNearPx; } }
      deepMerge(CONFIG, saved);
    }
  } catch (e) { /* no storage */ }
  CONFIG._v = 37;
  const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(CONFIG)); } catch (e) { /* ignore */ } };

  const log = (...a) => console.log('[AirportLightsFix]', ...a);
  const dbg = (...a) => CONFIG.debug && log(...a);

  // ===========================================================================
  // Shared helpers
  // ===========================================================================
  const EARTH_R = 6378137, DEG = Math.PI / 180;

  function makeProj(lat0, lon0) {
    const cos0 = Math.cos(lat0 * DEG);
    return {
      fwd: (lat, lon) => [(lon - lon0) * DEG * EARTH_R * cos0, (lat - lat0) * DEG * EARTH_R],
      inv: (x, y) => [lat0 + y / (DEG * EARTH_R), lon0 + x / (DEG * EARTH_R * cos0)],
    };
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const lerp = (a, b, t) => (a == null || b == null) ? (a ?? b) : a + (b - a) * t;
  const clamp01 = v => Math.max(0, Math.min(1, v));

  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y), h: lerp(p1.h, p2.h, t) };
  }

  const rot = () => CONFIG.uniform ? 0 : Math.random() * Math.PI * 2;
  const jit = () => CONFIG.uniform ? 1 : 1 + (Math.random() * 2 - 1) * CONFIG.scaleJitter;

  async function sampleHeights(points) {
    const viewer = geofs.api.viewer;
    const provider = viewer.terrainProvider || viewer.scene.globe.terrainProvider;
    if (!provider || (Cesium.EllipsoidTerrainProvider && provider instanceof Cesium.EllipsoidTerrainProvider)) return false;
    const cartos = points.map(p => Cesium.Cartographic.fromDegrees(p.lon, p.lat));
    const allOk = () => cartos.every(c => Number.isFinite(c.height));
    let ok = false;
    try { await Cesium.sampleTerrainMostDetailed(provider, cartos); ok = allOk(); } catch (e) { dbg('mostDetailed failed', e); }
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

  function newCollection() {
    const scene = geofs.api.viewer.scene;
    return scene.primitives.add(new Cesium.BillboardCollection({ scene, blendOption: Cesium.BlendOption.OPAQUE_AND_TRANSLUCENT }));
  }
  function removePrimitive(p) {
    if (p && !p.isDestroyed()) try { geofs.api.viewer.scene.primitives.remove(p); } catch (e) { /* gone */ }
  }
  function positionOpts(p, mode, offset) {
    const HR = Cesium.HeightReference;
    return mode === 'sample' && Number.isFinite(p.h)
      ? { position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, p.h + offset), heightReference: HR.NONE }
      : { position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, offset), heightReference: HR.RELATIVE_TO_TERRAIN ?? HR.RELATIVE_TO_GROUND };
  }

  // Common billboard options + base scale. kind: 'taxi' | 'runway'
  function lightOpts(c, kind) {
    const P = CONFIG.perspective;
    const o = {
      translucencyByDistance: new Cesium.NearFarScalar(10, 1.0, c.maxDistance, 0.0),
      distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, c.maxDistance),
      verticalOrigin: Cesium.VerticalOrigin.CENTER,
      horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
      eyeOffset: new Cesium.Cartesian3(0, 0, -0.3),
      disableDepthTestDistance: 0,
    };
    let base;
    if (P.enabled) {
      const far = kind === 'taxi' ? P.taxiFarDist : P.runwayFarDist;
      const boost = kind === 'taxi' ? P.taxiBoost : P.runwayBoost;
      Object.assign(o, { sizeInMeters: true, width: 1, height: 1, scaleByDistance: new Cesium.NearFarScalar(P.nearDist, P.nearValue, far, boost) });
      base = c.size;
    } else {
      Object.assign(o, { sizeInMeters: false, scaleByDistance: new Cesium.NearFarScalar(c.nearDist, c.nearScale, c.farDist, c.farScale) });
      base = 1;
    }
    return { opts: o, base };
  }

  // Find a light texture URL (with GeoFS's cache buster) and turn it into a template
  function lightsUrlTemplate() {
    const re = /(runway|taxi|papi)(white|red|green|blue)/;
    const test = s => s && re.test(String(s)) ? String(s).replace(re, '__N__') : null;
    const near = geofs.runways && geofs.runways.nearRunways;
    for (const id in near || {}) for (const l of (near[id] && near[id].lights) || []) {
      const t = test(l && l._billboard && l._billboard._options && l._billboard._options.image); if (t) return t;
    }
    const tiles = geofs.airports && geofs.airports.simple3DTileProvider && geofs.airports.simple3DTileProvider.tiles;
    for (const id in tiles || {}) for (const l of (tiles[id] && tiles[id].lights) || []) {
      const t = test(l && l._billboard && l._billboard._options && l._billboard._options.image); if (t) return t;
    }
    return 'images/lights/__N__.png';
  }

  // ===========================================================================
  // OpenStreetMap (Overpass API)
  // ===========================================================================
  const OSM_ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ];
  const OSM_EP_KEY = 'alf.osmEndpoint';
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

  // First the endpoint that worked last time; otherwise race all of them and remember the winner
  async function overpassQuery(q) {
    if (osmEndpoint) {
      try { return await overpassGet(osmEndpoint, q, 60000); } catch (e) { dbg('remembered endpoint failed', osmEndpoint, e && e.message); }
    }
    try {
      const { url, js } = await Promise.any(OSM_ENDPOINTS.map(url => overpassGet(url, q, 60000).then(js => ({ url, js }))));
      osmEndpoint = url;
      try { localStorage.setItem(OSM_EP_KEY, url); } catch (e) { /* ignore */ }
      log('OpenStreetMap via', url);
      return js;
    } catch (e) { return null; }
  }
  let osmQueue = Promise.resolve();
  let osmBusy = 0, osmFailAt = 0;   // for the status line in the panel
  const osmMem = new Map();

  function parseWidth(v) {
    if (!v) return null;
    const s = String(v).trim().toLowerCase();
    const n = parseFloat(s.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) return null;
    return (s.includes('ft') || s.includes("'")) ? n * 0.3048 : n;
  }

  // bbox = [south, west, north, east] -> [{id, kind, ref, width, pts:[[lat,lon],...]}] or null
  function osmFetch(bbox) {
    const key = bbox.map(v => v.toFixed(3)).join(',');
    if (osmMem.has(key)) return osmMem.get(key);
    const p = (async () => {
      const ls = 'alf.osm2.' + key;
      try {
        const c = JSON.parse(localStorage.getItem(ls) || 'null');
        if (c && Date.now() - c.t < CONFIG.osm.cacheDays * 864e5) return c.ways;
      } catch (e) { /* no cache */ }
      const q = `[out:json][timeout:40];(way["aeroway"~"^(taxiway|taxilane|runway|apron)$"](${key});node["aeroway"="threshold"](${key}););out tags geom;`;
      const run = async () => {
        {
          {
            const js = await overpassQuery(q);
            if (!js) return null;
            const out = [];
            for (const e of js.elements || []) {
              const t = e.tags || {};
              if (e.type === 'way' && e.geometry && e.geometry.length >= 2) {
                out.push({ id: e.id, kind: t.aeroway, sub: t.runway || '', ref: t.ref || '', width: parseWidth(t.width),
                  pts: e.geometry.map(g => [+g.lat.toFixed(7), +g.lon.toFixed(7)]) });
              } else if (e.type === 'node' && Number.isFinite(e.lat)) {
                out.push({ id: e.id, kind: 'threshold', ref: t.ref || '', pts: [[+e.lat.toFixed(7), +e.lon.toFixed(7)]] });
              }
            }
            return out;
          }
        }
      };
      const job = osmQueue.then(run, run);
      osmQueue = job.then(() => new Promise(r => setTimeout(r, 300)), () => {});
      const ways = await job;
      if (ways) { try { localStorage.setItem(ls, JSON.stringify({ t: Date.now(), ways })); } catch (e) { /* quota */ } }
      else { osmMem.delete(key); log('OpenStreetMap not reachable, using GeoFS positions here'); }
      return ways;
    })();
    osmMem.set(key, p);
    osmBusy++;
    p.then((w) => { osmBusy--; if (!w) osmFailAt = Date.now(); }, () => { osmBusy--; osmFailAt = Date.now(); });
    return p;
  }

  function osmClearCache() {
    osmMem.clear();
    try { Object.keys(localStorage).filter(k => k.startsWith('alf.osm') || k.startsWith('alf.oa.')).forEach(k => localStorage.removeItem(k)); } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------------------
  // OurAirports (worldwide runway data incl. displaced thresholds), fallback for OSM
  // ---------------------------------------------------------------------------
  const OA_URL = 'https://davidmegginson.github.io/ourairports-data/runways.csv';
  let oaIndex = null;

  function parseCsvLine(line) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  function oaLoad() {
    if (!oaIndex) {
      oaIndex = (async () => {
        const res = await fetch(OA_URL);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const lines = (await res.text()).split(/\r?\n/);
        const head = parseCsvLine(lines[0]);
        const I = n => head.indexOf(n);
        const map = new Map();
        const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
        for (let i = 1; i < lines.length; i++) {
          if (!lines[i]) continue;
          const f = parseCsvLine(lines[i]);
          const ident = f[I('airport_ident')];
          if (!ident) continue;
          const rw = {
            le: [num(f[I('le_latitude_deg')]), num(f[I('le_longitude_deg')])], leHdg: num(f[I('le_heading_degT')]), leDisp: (num(f[I('le_displaced_threshold_ft')]) || 0) * 0.3048,
            he: [num(f[I('he_latitude_deg')]), num(f[I('he_longitude_deg')])], heHdg: num(f[I('he_heading_degT')]), heDisp: (num(f[I('he_displaced_threshold_ft')]) || 0) * 0.3048,
            leIdent: f[I('le_ident')], heIdent: f[I('he_ident')],
          };
          let a = map.get(ident); if (!a) map.set(ident, a = []); a.push(rw);
        }
        return map;
      })().catch(e => { log('OurAirports not reachable:', e && e.message); oaIndex = null; return null; });
    }
    return oaIndex;
  }

  // -> [displacement at threshold1 end, at threshold2 end] in metres, or null
  async function oaDisplacement(icao, geo) {
    if (!icao) return null;
    const key = 'alf.oa.' + icao;
    let list = null;
    try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && Date.now() - c.t < 30 * 864e5) list = c.list; } catch (e) { /* none */ }
    if (!list) {
      const map = await oaLoad();
      if (!map) return null;
      list = map.get(icao) || [];
      try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), list })); } catch (e) { /* quota */ }
    }
    const hasLL = p => Number.isFinite(p[0]) && Number.isFinite(p[1]);
    const mid = [(geo.t1[0] + geo.t2[0]) / 2, (geo.t1[1] + geo.t2[1]) / 2];
    const pm = makeProj(mid[0], mid[1]);
    let best = null, bestScore = Infinity;
    for (const rw of list) {
      const both = hasLL(rw.le) && hasLL(rw.he);
      const brg = both ? bearingDeg(rw.le, rw.he) : rw.leHdg;
      if (!Number.isFinite(brg)) continue;
      const d = ((brg - geo.bearing) % 180 + 180) % 180;
      const ang = Math.min(d, 180 - d);
      if (ang > 6) continue;
      let dm = 0;
      if (both) {
        const [x1, y1] = pm.fwd(rw.le[0], rw.le[1]), [x2, y2] = pm.fwd(rw.he[0], rw.he[1]);
        dm = Math.hypot((x1 + x2) / 2, (y1 + y2) / 2);
        if (dm > 1500) continue;
      }
      const score = dm + ang * 100;
      if (score < bestScore) { bestScore = score; best = { rw, both, brg }; }
    }
    if (!best) return null;
    const { rw } = best;
    let leIsT1;
    if (hasLL(rw.le)) {
      const p = makeProj(rw.le[0], rw.le[1]);
      leIsT1 = Math.hypot(...p.fwd(geo.t1[0], geo.t1[1])) < Math.hypot(...p.fwd(geo.t2[0], geo.t2[1]));
    } else {
      const d = ((best.brg - geo.bearing) % 360 + 540) % 360 - 180;
      leIsT1 = Math.abs(d) < 90;
    }
    return leIsT1 ? [rw.leDisp, rw.heDisp] : [rw.heDisp, rw.leDisp];
  }

  // Polyline helpers (local metres)
  function polyline(pts) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
    return { p: pts, cum, len: cum[cum.length - 1] };
  }
  function pointAt(l, d) {
    const { p, cum } = l;
    let i = 0;
    while (i < p.length - 2 && cum[i + 1] < d) i++;
    const seg = cum[i + 1] - cum[i] || 1;
    const t = Math.max(0, Math.min(1, (d - cum[i]) / seg));
    const tx = (p[i + 1].x - p[i].x) / seg, ty = (p[i + 1].y - p[i].y) / seg;
    return { x: p[i].x + (p[i + 1].x - p[i].x) * t, y: p[i].y + (p[i + 1].y - p[i].y) * t, tx, ty };
  }
  function heightAt(l, d) {
    if (!l.hs || !l.hs.length) return undefined;
    const f = l.len ? d / l.len * (l.hs.length - 1) : 0;
    const i = Math.min(l.hs.length - 2, Math.max(0, Math.floor(f)));
    if (l.hs.length === 1) return l.hs[0].h;
    return lerp(l.hs[i].h, l.hs[i + 1].h, f - i);
  }
  function pointInPoly(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }
  function distToSegment(x, y, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
    return Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
  }

  // ===========================================================================
  // Dusk / dawn fade
  // ===========================================================================
  let fadeFactor = 1, sunElev = null;
  const fadeTargets = new Set(); // billboard collections that fade (not PAPI)
  const scratchColor = { c: null };

  function sunElevationDeg(lat, lon) {
    const time = geofs.api.viewer.clock.currentTime;
    const sunI = Cesium.Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(time);
    const m = Cesium.Transforms.computeTemeToPseudoFixedMatrix(time);
    const sun = Cesium.Matrix3.multiplyByVector(m, sunI, new Cesium.Cartesian3());
    const obs = Cesium.Cartesian3.fromDegrees(lon, lat, 0);
    const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(obs, new Cesium.Cartesian3());
    const dir = Cesium.Cartesian3.normalize(Cesium.Cartesian3.subtract(sun, obs, new Cesium.Cartesian3()), new Cesium.Cartesian3());
    return Math.asin(Cesium.Cartesian3.dot(up, dir)) / DEG;
  }

  function computeFade() {
    if (!CONFIG.fade.enabled) return 1;
    try {
      const cam = geofs.api.viewer.scene.camera.positionCartographic;
      sunElev = sunElevationDeg(cam.latitude / DEG, cam.longitude / DEG);
      const { sunOff, sunFull } = CONFIG.fade;
      return clamp01((sunOff - sunElev) / (sunOff - sunFull));
    } catch (e) { dbg('sun calc failed', e); sunElev = null; return 1; }
  }

  function addFading(coll, opts, baseAlpha) {
    const b = coll.add(opts);
    b._alfBase = baseAlpha;
    const c = Cesium.Color.clone(b.color);
    c.alpha = baseAlpha * fadeFactor * (coll._alfMul ?? 1);
    b.color = c;
    return b;
  }

  function applyFade(coll) {
    if (!coll || coll.isDestroyed()) return;
    scratchColor.c = scratchColor.c || new Cesium.Color();
    const mul = fadeFactor * (coll._alfMul ?? 1);
    for (let i = 0; i < coll.length; i++) {
      const b = coll.get(i);
      if (b._alfBase === undefined) continue;
      const c = Cesium.Color.clone(b.color, scratchColor.c);
      c.alpha = b._alfBase * mul;
      b.color = c;
    }
  }

  function fadeTick() {
    const f = computeFade();
    const crossed = (f <= 0.005) !== (fadeFactor <= 0.005);
    if (Math.abs(f - fadeFactor) < 0.01 && !crossed) return;
    fadeFactor = f;
    for (const c of fadeTargets) { if (c.isDestroyed()) fadeTargets.delete(c); else applyFade(c); }
    taxiUpdateVisibility();
  }

  // ===========================================================================
  // TAXIWAY
  // ===========================================================================
  function taxiParseTriplets(items) {
    const out = [];
    for (let i = 0; i < items.length;) {
      const a = items[i], b = items[i + 1], c = items[i + 2];
      if (a.type === 'blue' && b && b.type === 'green' && c && c.type === 'blue') { out.push({ C: b, L: a, R: c }); i += 3; }
      else if (a.type === 'green') { out.push({ C: a }); i += 1; }
      else { out.push({ single: a }); i += 1; }
    }
    return out;
  }

  function turnDeg(a, b, c) {
    const v1x = b.x - a.x, v1y = b.y - a.y, v2x = c.x - b.x, v2y = c.y - b.y;
    const n = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
    if (!n) return 0;
    return Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / n))) / DEG;
  }

  // Distances along an OSM line where green lights go: closer together in curves
  function greenStations(l, cfg) {
    const S = Math.max(1, cfg.centerStraight), C = Math.max(1, Math.min(S, cfg.centerCurve));
    if (l.len <= C) return l.len > 1 ? [0, l.len] : [0];
    const out = [0];
    let d = 0;
    while (true) {
      const a = pointAt(l, d), b = pointAt(l, Math.min(l.len, d + S));
      const ang = Math.acos(Math.max(-1, Math.min(1, a.tx * b.tx + a.ty * b.ty)));
      const step = ang > 1e-3 && S / ang < cfg.curveRadius ? C : S;
      if (d + step >= l.len - step * 0.4) break;
      d += step;
      out.push(d);
    }
    out.push(l.len);
    return out;
  }
  // Spacing between two GeoFS nodes, from how much the line turns there
  function segSpacing(p0, n, m, p3, cfg) {
    const S = Math.max(1, cfg.centerStraight), C = Math.max(1, Math.min(S, cfg.centerCurve));
    const d = dist(n, m);
    const turn = (turnDeg(p0, n, m) + turnDeg(n, m, p3)) / 2 * DEG;
    return turn > 1e-3 && d / turn < cfg.curveRadius ? C : S;
  }

  function taxiLayout(items, cfg) {
    const res = [];
    if (!items.length) return res;
    const useEdges = cfg.edges !== 'off';
    const proj = makeProj(items[0].lat, items[0].lon);
    const P = it => { const [x, y] = proj.fwd(it.lat, it.lon); return { x, y, h: it.h }; };
    const out = (p, type) => { const [lat, lon] = proj.inv(p.x, p.y); res.push({ lat, lon, h: p.h, type }); };

    const greens = [], blues = []; // blues: { p, chain, lateral }

    const chains = [];
    let cur = [];
    for (const t of taxiParseTriplets(items)) {
      if (t.single) {
        if (t.single.type === 'green') greens.push({ p: P(t.single), chain: -1 });
        else if (t.single.type === 'blue') { if (useEdges) blues.push({ p: P(t.single), chain: -1, lateral: 0 }); }
        else out(P(t.single), t.single.type);
        continue;
      }
      const node = { c: P(t.C), l: t.L ? P(t.L) : null, r: t.R ? P(t.R) : null };
      const prev = cur[cur.length - 1], prev2 = cur[cur.length - 2];
      if (prev) {
        const d = dist(prev.c, node.c);
        if (d > cfg.maxGap || d < 0.5 || (prev2 && turnDeg(prev2.c, prev.c, node.c) > cfg.maxTurnDeg)) { chains.push(cur); cur = []; }
      }
      const last = cur[cur.length - 1];
      if (last && last.l && last.r && node.l && node.r &&
          dist(last.l, node.r) + dist(last.r, node.l) < dist(last.l, node.l) + dist(last.r, node.r)) {
        [node.l, node.r] = [node.r, node.l];
      }
      cur.push(node);
    }
    if (cur.length) chains.push(cur);

    chains.forEach((ch, ci) => {
      for (const n of ch) {
        for (const s of ['l', 'r']) {
          const e = n[s];
          if (!e) continue;
          let ox = e.x - n.c.x, oy = e.y - n.c.y;
          const len = Math.hypot(ox, oy);
          if (len > cfg.edgeOutlier || len < 0.3 || (cfg.noEdgesOnApron && len > cfg.apronHalfWidth)) { n[s] = null; continue; }
          if (cfg.edgeMaxHalfWidth > 0 && len > cfg.edgeMaxHalfWidth) { const k = cfg.edgeMaxHalfWidth / len; ox *= k; oy *= k; }
          n[s + 'o'] = { x: ox, y: oy, h: e.h, len: Math.hypot(ox, oy) };
        }
      }
      if (cfg.smoothing > 0 && ch.length > 2) {
        const sm = ch.map((n, i) => {
          if (i === 0 || i === ch.length - 1) return { ...n.c };
          const a = ch[i - 1].c, b = ch[i + 1].c, s = cfg.smoothing;
          return { x: n.c.x + s * ((a.x + b.x) / 2 - n.c.x), y: n.c.y + s * ((a.y + b.y) / 2 - n.c.y), h: n.c.h };
        });
        ch.forEach((n, i) => { n.c = sm[i]; });
      }
      for (const n of ch) for (const s of ['l', 'r']) { const o = n[s + 'o']; n[s] = o ? { x: n.c.x + o.x, y: n.c.y + o.y, h: o.h } : null; }

      for (let i = 0; i < ch.length; i++) {
        const n = ch[i];
        greens.push({ p: n.c, chain: ci });
        if (useEdges) for (const s of ['l', 'r']) if (n[s]) blues.push({ p: n[s], chain: ci, lateral: n[s + 'o'].len });
        const m = ch[i + 1];
        if (!m) continue;
        const p0 = ch[i - 1] || n, p3 = ch[i + 2] || m;
        const d = dist(n.c, m.c);
        const nc = Math.max(1, Math.round(d / segSpacing(p0.c, n.c, m.c, p3.c, cfg)));
        for (let k = 1; k < nc; k++) greens.push({ p: catmull(p0.c, n.c, m.c, p3.c, k / nc), chain: ci });
        if (!useEdges) continue;
        const ne = Math.max(1, Math.round(d / cfg.edgeSpacing));
        for (const s of ['l', 'r']) {
          if (ne < 2 || !n[s] || !m[s]) continue;
          const q0 = p0[s] || n[s], q3 = p3[s] || m[s];
          for (let k = 1; k < ne; k++) {
            blues.push({ p: catmull(q0, n[s], m[s], q3, k / ne), chain: ci, lateral: lerp(n[s + 'o'].len, m[s + 'o'].len, k / ne) });
          }
        }
      }
    });

    for (const g of greens) out(g.p, 'green');

    // Drop blue lights that are closer to ANOTHER taxiway's centerline than to their own
    // (junctions, aprons with many taxilanes)
    let hash = null;
    const CELL = 20;
    if (cfg.noEdgesOnApron && blues.length) {
      hash = new Map();
      for (const g of greens) {
        if (g.chain < 0) continue;
        const k = Math.floor(g.p.x / CELL) + ',' + Math.floor(g.p.y / CELL);
        let arr = hash.get(k); if (!arr) hash.set(k, arr = []); arr.push(g);
      }
    }
    for (const b of blues) {
      if (hash && b.chain >= 0 && b.lateral > 0) {
        const r = Math.min(CELL, 0.8 * b.lateral), r2 = r * r;
        const cx = Math.floor(b.p.x / CELL), cy = Math.floor(b.p.y / CELL);
        let bad = false;
        for (let dx = -1; dx <= 1 && !bad; dx++) for (let dy = -1; dy <= 1 && !bad; dy++) {
          const arr = hash.get((cx + dx) + ',' + (cy + dy));
          if (!arr) continue;
          for (const g of arr) {
            if (g.chain === b.chain) continue;
            const ex = g.p.x - b.p.x, ey = g.p.y - b.p.y;
            if (ex * ex + ey * ey < r2) { bad = true; break; }
          }
        }
        if (bad) continue;
      }
      out(b.p, 'blue');
    }
    return res;
  }

  // Taxiway lights generated from OSM centerlines (exact positions)
  function osmTaxiLayout(osm, cfg) {
    const { proj, lines, aprons, runways, rect } = osm;
    const res = [];
    const greens = [], blues = [];
    const seen = new Set();
    lines.forEach((l, li) => {
      for (const d of greenStations(l, cfg)) {
        const q = pointAt(l, d);
        const key = Math.round(q.x) + ',' + Math.round(q.y);
        if (seen.has(key)) continue;
        seen.add(key);
        greens.push({ x: q.x, y: q.y, h: heightAt(l, d), chain: li });
      }
      if (cfg.edges === 'off' || (l.kind === 'taxilane' && !CONFIG.osm.taxilaneEdges)) return;
      const half = (l.width || CONFIG.osm.taxiwayWidth) / 2 + CONFIG.osm.edgeOffset;
      const ne = Math.max(1, Math.round(l.len / cfg.edgeSpacing));
      for (let k = 0; k <= ne; k++) {
        const d = l.len * k / ne, q = pointAt(l, d), h = heightAt(l, d);
        for (const sg of [1, -1]) blues.push({ x: q.x - q.ty * half * sg, y: q.y + q.tx * half * sg, h, chain: li, lateral: half });
      }
    });

    const CELL = 30, hash = new Map();
    for (const g of greens) {
      const k = Math.floor(g.x / CELL) + ',' + Math.floor(g.y / CELL);
      let a = hash.get(k); if (!a) hash.set(k, a = []); a.push(g);
    }
    const nearOther = b => {
      const r = Math.min(CELL, 0.8 * b.lateral), r2 = r * r;
      const cx = Math.floor(b.x / CELL), cy = Math.floor(b.y / CELL);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const g of hash.get((cx + dx) + ',' + (cy + dy)) || []) {
          if (g.chain !== b.chain && (g.x - b.x) ** 2 + (g.y - b.y) ** 2 < r2) return true;
        }
      }
      return false;
    };
    const onOsmRunway = b => runways.some(rw => {
      for (let i = 0; i < rw.p.length - 1; i++) if (distToSegment(b.x, b.y, rw.p[i], rw.p[i + 1]) < rw.width / 2 + cfg.runwayMargin) return true;
      return false;
    });

    const emit = (q, type) => {
      const [lat, lon] = proj.inv(q.x, q.y);
      if (lat < rect.s || lat >= rect.n || lon < rect.w || lon >= rect.e) return; // each tile owns its own area
      res.push({ lat, lon, h: q.h, type });
    };
    for (const g of greens) emit(g, 'green');
    const bseen = new Set();
    for (const b of blues) {
      const key = Math.round(b.x / 2) + ',' + Math.round(b.y / 2);
      if (bseen.has(key)) continue;
      bseen.add(key);
      if (cfg.noEdgesOnApron && (nearOther(b) || aprons.some(a => pointInPoly(b.x, b.y, a)))) continue;
      if (cfg.noEdgesOnRunway && onOsmRunway(b)) continue;
      emit(b, 'blue');
    }
    return res;
  }

  // One OSM request per z10 tile (+ margin), shared by taxiways and runways
  const OSM_MARGIN = 0.03;
  function osmTileBox(lat, lon) {
    const size = 180 / 1024;
    const x = Math.floor((lon + 180) / size), y = Math.floor((90 - lat) / size);
    const w = -180 + x * size, n = 90 - y * size;
    return [n - size - OSM_MARGIN, w - OSM_MARGIN, n + OSM_MARGIN, w + size + OSM_MARGIN];
  }

  function tileRect(id) {
    const [z, x, y] = String(id).split('_').map(Number);
    const size = 180 / Math.pow(2, z);
    const w = -180 + x * size, n = 90 - y * size;
    return { s: n - size, w, n, e: w + size };
  }

  async function taxiLoadOsm(id, st) {
    st.osmLoading = true;
    const rect = tileRect(id);
    const ways = await osmFetch(osmTileBox((rect.s + rect.n) / 2, (rect.w + rect.e) / 2));
    st.osmLoading = false;
    if (taxiState.get(id) !== st) return;
    if (!ways) { st.osmStatus = 'failed'; return; }
    const taxi = ways.filter(w => w.kind === 'taxiway' || w.kind === 'taxilane');
    if (!taxi.length) { st.osmStatus = 'none'; return; }

    const proj = makeProj((rect.s + rect.n) / 2, (rect.w + rect.e) / 2);
    const toXY = ([lat, lon]) => { const [x, y] = proj.fwd(lat, lon); return { x, y }; };
    const lines = taxi.map(w => Object.assign(polyline(w.pts.map(toXY)), { kind: w.kind, width: w.width })).filter(l => l.len > 1);
    const aprons = ways.filter(w => w.kind === 'apron' && w.pts.length > 3).map(w => w.pts.map(toXY));
    const runways = ways.filter(w => w.kind === 'runway').map(w => ({ p: w.pts.map(toXY), width: w.width || 45 }));

    let mode = 'clamp';
    if (CONFIG.taxi.heightMode === 'sample') {
      const samples = [];
      for (const l of lines) {
        l.hs = [];
        const n = Math.max(1, Math.ceil(l.len / 25));
        for (let k = 0; k <= n; k++) {
          const q = pointAt(l, l.len * k / n);
          const [lat, lon] = proj.inv(q.x, q.y);
          const smp = { lat, lon };
          l.hs.push(smp); samples.push(smp);
        }
      }
      if (await sampleHeights(samples)) mode = 'sample';
      else for (const l of lines) l.hs = null;
    }
    if (taxiState.get(id) !== st) return;
    st.osm = { proj, lines, aprons, runways, rect, mode };
    st.osmStatus = 'ok';
    taxiRender(st);
  }

  const taxiState = new Map(); // tileId -> state

  function taxiReadItems(tile) {
    const wrappers = (tile.lights || []).map(l => l && l._billboard).filter(Boolean);
    const items = [];
    for (const w of wrappers) {
      const lla = w._lla || (w.getLla && w.getLla());
      if (!lla) continue;
      const img = w._options && w._options.image;
      const s = String(img || '');
      items.push({ lat: lla[0], lon: lla[1], type: s.includes('taxigreen') ? 'green' : s.includes('taxiblue') ? 'blue' : 'other', img });
    }
    return { wrappers, items };
  }

  function taxiSetOriginals(st, visible) {
    for (const w of st.originals || []) { const b = w._billboard; if (b && b.show !== visible) b.show = visible; }
  }

  async function taxiPrepare(id, st) {
    const cfg = CONFIG.taxi;
    const { wrappers, items } = taxiReadItems(st.tile);
    st.originals = wrappers;
    const tpl = lightsUrlTemplate();
    st.imgs = { green: tpl.replace('__N__', 'taxigreen'), blue: tpl.replace('__N__', 'taxiblue') };
    for (const it of items) if (it.img && it.type !== 'other') st.imgs[it.type] = it.img;
    if (!items.length) {
      // GeoFS has no taxiway lights here: OpenStreetMap can still provide them
      const r = tileRect(id);
      st.bbox = [r.s, r.n, r.w, r.e];
      st.items = []; st.mode = 'clamp'; st.status = 'ready';
      taxiRender(st);
      return;
    }
    let mode = cfg.heightMode;
    if (mode === 'sample' && !(await sampleHeights(items))) { mode = 'clamp'; log('Taxi tile', id, ': terrain sampling not available, clamp mode'); }
    if (taxiState.get(id) !== st || geofs.airports.simple3DTileProvider.tiles[id] !== st.tile) return;
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const it of items) { a = Math.min(a, it.lat); b = Math.max(b, it.lat); c = Math.min(c, it.lon); d = Math.max(d, it.lon); }
    st.bbox = [a, b, c, d];
    st.items = items;
    st.mode = mode;
    st.status = 'ready';
    taxiRender(st);
  }

  function taxiWantsOsm(st) {
    return CONFIG.osm.enabled && CONFIG.osm.taxiways && !st.osm && !st.osmLoading && st.osmStatus === undefined;
  }

  // Lights are split into blocks of TAXI_CELL x TAXI_CELL m, each with its own collections.
  // Blocks that are out of view or too far away are switched off as a whole, so the GPU never sees them.
  const TAXI_CELL = 500;
  function taxiDropCells(st) {
    for (const c of st.cells || []) { removePrimitive(c.near); removePrimitive(c.far); }
    st.cells = null;
  }

  function taxiRender(st) {
    taxiDropCells(st);
    const cfg = CONFIG.taxi;
    if (!cfg.enabled || !st.items) { taxiSetOriginals(st, true); return; }
    if (taxiWantsOsm(st)) taxiLoadOsm(st.id, st).catch(e => { st.osmLoading = false; st.osmStatus = 'failed'; console.warn('[AirportLightsFix] OSM', e); });
    const useOsm = CONFIG.osm.enabled && CONFIG.osm.taxiways && st.osm;
    const mode = useOsm ? st.osm.mode : st.mode;
    let layout = useOsm ? osmTaxiLayout(st.osm, cfg) : taxiLayout(st.items, cfg);
    st.source = useOsm ? 'osm' : 'geofs';
    if (cfg.noEdgesOnRunway) layout = layout.filter(p => p.type !== 'blue' || !onAnyRunway(p.lat, p.lon, cfg.runwayMargin));
    st.rwyKey = taxiRunwayKey(st);
    st.count = layout.length;
    st.cells = [];
    if (!layout.length) { taxiSetOriginals(st, false); return; }

    const { opts, base } = lightOpts(cfg, 'taxi');
    const alpha = {
      green: cfg.greenBrightness,
      blue: cfg.blueBrightness * (cfg.edges === 'dim' ? cfg.dimFactor : 1),
      other: cfg.greenBrightness,
    };
    // brightness above 100 %: the light cannot get more opaque, so its glow grows instead
    const glow = a => (a > 1 ? 1 + (a - 1) * 0.8 : 1);
    const far = CONFIG.perspective.enabled && cfg.farEnabled;
    let farOpts = null, b0 = 0, b1 = cfg.maxDistance;
    if (far) {
      b0 = Math.max(30, cfg.farSwitch - cfg.farBand / 2); b1 = cfg.farSwitch + cfg.farBand / 2;
      opts.translucencyByDistance = new Cesium.NearFarScalar(b0, 1.0, b1, 0.0);
      opts.distanceDisplayCondition = new Cesium.DistanceDisplayCondition(0, b1);
      const k = cfg.farSize / 64;
      farOpts = {
        sizeInMeters: false,
        scaleByDistance: new Cesium.NearFarScalar(b0, cfg.farNearPx * k, cfg.farModeDist, cfg.farFarPx * k),
        translucencyByDistance: new Cesium.NearFarScalar(b0, 0.0, b1, 1.0),
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(b0, cfg.maxDistance),
        verticalOrigin: Cesium.VerticalOrigin.CENTER,
        horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
        eyeOffset: new Cesium.Cartesian3(0, 0, -2),
        disableDepthTestDistance: 0,
      };
    }
    st.nearUntil = b1; st.farFrom = far ? b0 : Infinity; st.farUntil = cfg.maxDistance;

    // sort the lights into blocks
    const proj = makeProj(layout[0].lat, layout[0].lon);
    const groups = new Map();
    for (const p of layout) {
      const [x, y] = proj.fwd(p.lat, p.lon);
      const key = Math.floor(x / TAXI_CELL) + ',' + Math.floor(y / TAXI_CELL);
      let g = groups.get(key); if (!g) groups.set(key, g = []);
      g.push({ p, x, y });
    }
    let groundH = 0;
    try { const c = geofs.api.viewer.scene.camera.positionCartographic; groundH = geofs.api.viewer.scene.globe.getHeight(c) || 0; } catch (e) { /* no terrain yet */ }

    for (const g of groups.values()) {
      const near = newCollection();
      const farColl = far ? newCollection() : null;
      let sx = 0, sy = 0, sh = 0, nh = 0, fi = 0;
      for (const { p, x, y } of g) {
        sx += x; sy += y;
        if (Number.isFinite(p.h)) { sh += p.h; nh++; }
        const image = st.imgs[p.type] || st.imgs.green;
        if (!image) continue;
        const a = alpha[p.type] ?? alpha.other;
        const pos = positionOpts(p, mode, cfg.heightOffset);
        addFading(near, Object.assign({}, opts, pos, {
          image, color: Cesium.Color.WHITE, rotation: rot(), scale: base * jit() * glow(a),
        }), Math.min(1, a));
        if (farColl && (fi++ % 2) === 0) {          // every other light: far away close spacing only shimmers
          const fa = a * cfg.farBoost;
          addFading(farColl, Object.assign({}, farOpts, pos, {
            image: farTexture(p.type === 'blue' ? 'blue' : 'green'), color: Cesium.Color.WHITE, scale: glow(fa),
          }), Math.min(1, fa));
        }
      }
      const cx = sx / g.length, cy = sy / g.length;
      let r = 0;
      for (const q of g) r = Math.max(r, Math.hypot(q.x - cx, q.y - cy));
      const [clat, clon] = proj.inv(cx, cy);
      const ch = nh ? sh / nh : groundH;
      near.show = false; fadeTargets.add(near);
      if (farColl) { farColl.show = false; fadeTargets.add(farColl); }
      st.cells.push({ near, far: farColl, center: Cesium.Cartesian3.fromDegrees(clon, clat, ch), radius: r + 5 });
    }
    taxiSetOriginals(st, false);
    taxiCull();
  }

  function taxiCleanup(st) { taxiDropCells(st); taxiSetOriginals(st, true); }

  // Switch blocks on/off: only what is in view and within reach is drawn.
  const cullSphere = { center: null, radius: 0 };
  let cullVolume = null;
  function taxiCull() {
    let cam = null;
    try { cam = geofs.api.viewer.scene.camera; } catch (e) { return; }
    if (!cam) return;
    const on = CONFIG.taxi.enabled && fadeFactor > 0.005;
    cullVolume = null;
    try { cullVolume = cam.frustum.computeCullingVolume(cam.positionWC, cam.directionWC, cam.upWC); } catch (e) { /* no frustum test */ }
    const M = 60; // m margin: the camera moves between two checks
    for (const st of taxiState.values()) {
      for (const c of st.cells || []) {
        if (c.near.isDestroyed()) continue;
        let vis = on;
        const dNear = Cesium.Cartesian3.distance(cam.positionWC, c.center) - c.radius;  // closest possible light
        const dFar = dNear + 2 * c.radius;                                                  // farthest possible light
        if (vis && cullVolume) {
          const bs = new Cesium.BoundingSphere(c.center, c.radius + M);
          vis = cullVolume.computeVisibility(bs) !== Cesium.Intersect.OUTSIDE;
        }
        const n = vis && dNear < st.nearUntil + M;
        if (c.near.show !== n) c.near.show = n;
        if (c.far) {
          const f = vis && dNear < st.farUntil + M && dFar > st.farFrom - M;
          if (c.far.show !== f) c.far.show = f;
        }
      }
    }
  }

  function taxiUpdateVisibility() { taxiCull(); }

  function taxiTick() {
    const prov = geofs.airports && geofs.airports.simple3DTileProvider;
    if (!prov || !prov.tiles) return;
    const tiles = prov.tiles;
    for (const [id, st] of taxiState) if (tiles[id] !== st.tile) { taxiCleanup(st); taxiState.delete(id); }
    if (!CONFIG.taxi.enabled) return;
    for (const id in tiles) {
      const t = tiles[id];
      const n = (t && t.lights && t.lights.length) || 0;
      const st = taxiState.get(id);
      if (!st) { taxiState.set(id, { id, tile: t, lastLen: n, stable: 0, status: 'wait' }); continue; }
      if (st.status === 'ready') {
        const b = st.originals && st.originals[0] && st.originals[0]._billboard;
        if (b && b.show) taxiSetOriginals(st, false);
        // re-render when runways near this tile changed (blue-on-runway filter)
        if (CONFIG.taxi.noEdgesOnRunway && st.items && st.items.length && taxiRunwayKey(st) !== st.rwyKey) taxiRender(st);
        continue;
      }
      if (st.status !== 'wait') continue;
      if (n !== st.lastLen) { st.lastLen = n; st.stable = 0; continue; }
      const osmOnly = n === 0;
      if (osmOnly && !(CONFIG.osm.enabled && CONFIG.osm.taxiways)) continue;
      if (++st.stable >= (osmOnly ? 4 : 1)) {
        st.status = 'busy';
        taxiPrepare(id, st).catch(e => { console.warn('[AirportLightsFix] taxi tile', id, e); st.status = 'error'; });
      }
    }
  }

  function taxiRerenderAll() {
    for (const st of taxiState.values()) {
      if (st.status === 'ready') taxiRender(st);
      else if (!CONFIG.taxi.enabled) taxiCleanup(st);
    }
  }

  // ===========================================================================
  // RUNWAY
  // Frame: s = metres along runway from threshold 1, x = metres LEFT of direction 1.
  // Groups: 'all' always, 'd1' when heading threshold1->2, 'd2' the other way.
  // ===========================================================================
  function centerColor(distToEnd, idx) {
    if (distToEnd < 300) return 'red';
    if (distToEnd < 900) return idx % 2 ? 'red' : 'white';
    return 'white';
  }

  // D1 / D2 = displaced threshold distance from the threshold1 / threshold2 runway end
  function runwayLayout(L, w, cfg, D1 = 0, D2 = 0) {
    const lights = [], papis = [];
    let role = 'center', idx = 0;
    const add = (s, x, kind, grp) => lights.push({ s, x, kind, grp, role, idx });
    const hw = w / 2;
    if (D1 + D2 > L - 500) { D1 = 0; D2 = 0; }
    const T1 = D1, T2 = L - D2;

    if (cfg.centerSpacing > 0) {
      const n = Math.max(2, Math.round(L / cfg.centerSpacing));
      for (let i = 1; i < n; i++) {
        const s = L * i / n;
        if (!cfg.colorCoding) { add(s, 0, 'white', 'all'); continue; }
        const c1 = centerColor(L - s, i), c2 = centerColor(s, n - i);
        if (c1 === c2 && c1 === 'white') add(s, 0, c1, 'all');
        else { add(s, 0, c1, 'd1'); add(s, 0, c2, 'd2'); add(s, 0, 'white', 'n'); }
      }
    }

    role = 'edge';
    if (cfg.edgeSpacing > 0) {
      const n = Math.max(1, Math.ceil(L / cfg.edgeSpacing));
      const ex = hw + cfg.edgeOutset;
      for (let i = 0; i <= n; i++) {
        const s = L * i / n;
        idx = i;
        // before a displaced threshold the edge lights show red towards the approach
        const yz = cfg.colorCoding && cfg.cautionZone;
        const c1 = s < T1 - 0.5 ? 'red' : (yz && L - s < 600 ? 'yellow' : 'white');
        const c2 = s > T2 + 0.5 ? 'red' : (yz && s < 600 ? 'yellow' : 'white');
        for (const x of [ex, -ex]) {
          if (c1 === c2 && c1 === 'white') add(s, x, c1, 'all');
          else { add(s, x, c1, 'd1'); add(s, x, c2, 'd2'); add(s, x, 'white', 'n'); }
        }
      }
    }

    role = 'threshold'; idx = 0;
    const m = Math.max(2, Math.round(w / cfg.thresholdSpacing));
    for (let j = 0; j <= m; j++) {
      const x = -hw + w * j / m;
      add(0, x, 'red', 'd2');                   // runway end for direction 2
      add(L, x, 'red', 'd1');                   // runway end for direction 1
      add(T1, x, 'green', 'd1');                // threshold direction 1 (maybe displaced)
      add(T2, x, 'green', 'd2');                // threshold direction 2
      add(T1, x, 'green', 'n');                 // neutral (runway not in use): thresholds only
      add(T2, x, 'green', 'n');
    }

    for (const d of [{ grp: 'd1', thr: T1, sign: 1 }, { grp: 'd2', thr: T2, sign: -1 }]) {
      const at = a => d.thr + d.sign * a;

      role = 'threshold';
      if (cfg.wingBars) for (let k = 0; k < 5; k++) for (const side of [1, -1]) add(d.thr, side * (hw + 3 + k * 2.5), 'green', d.grp);

      role = 'tdz';
      if (cfg.tdz) {
        const len = Math.min(cfg.tdzLength, (T2 - T1) / 2 - 30);
        for (let a = 60; a <= len; a += cfg.tdzSpacing)
          for (const side of [1, -1]) for (let k = 0; k < cfg.tdzLights; k++) { idx = k; add(at(a), side * (cfg.tdzInner + k * 1.5), 'white', d.grp); }
      }
      idx = 0;

      role = 'approach';
      if (cfg.approach) {
        for (let a = cfg.approachSpacing; a <= cfg.approachLength + 0.1; a += cfg.approachSpacing) {
          const s = at(-a);
          for (let k = -2; k <= 2; k++) add(s, k, 'white', d.grp);
          if (a % 150 < 0.1) {
            const half = 6 + a / 50;
            for (let x = 3.5; x <= half + 0.01; x += 2.5) { add(s, x, 'white', d.grp); add(s, -x, 'white', d.grp); }
          }
          if (cfg.approachCat2 && a <= 270)
            for (const side of [1, -1]) for (let k = 0; k < 3; k++) add(s, side * (cfg.tdzInner + k * 1.5), 'red', d.grp);
        }
      }

      if (cfg.papi) {
        for (let k = 0; k < 4; k++)
          papis.push({ s: at(cfg.papiDistance), x: d.sign * (hw + cfg.papiEdgeGap + k * cfg.papiSpacing), angle: cfg.papiAngles[k], grp: d.grp });
      }
    }
    return { lights, papis };
  }

  function toLatLon(c) {
    if (!c) return null;
    if (Array.isArray(c)) return [c[0], c[1]];
    if (c.x !== undefined) { const k = Cesium.Cartographic.fromCartesian(c); return k ? [k.latitude / DEG, k.longitude / DEG] : null; }
    return null;
  }
  const cesiumOf = l => l && l._billboard && l._billboard._billboard;

  function runwayGeo(r) {
    const t1 = toLatLon(r.threshold1Cartesian) || toLatLon(r.threshold1);
    const t2 = toLatLon(r.threshold2Cartesian) || toLatLon(r.threshold2);
    if (!t1 || !t2) return null;
    return geoFromEnds(t1, t2, r.widthMeters || (r.widthFeet ? r.widthFeet * 0.3048 : 45));
  }

  function bearingDeg(a, b) { const [x, y] = makeProj(a[0], a[1]).fwd(b[0], b[1]); return Math.atan2(x, y) / DEG; }

  // Replace GeoFS runway position by the matching OpenStreetMap runway
  async function runwayGeoFromOsm(geo) {
    const ways = await osmFetch(osmTileBox((geo.t1[0] + geo.t2[0]) / 2, (geo.t1[1] + geo.t2[1]) / 2));
    if (!ways) return null;
    const mid = [(geo.t1[0] + geo.t2[0]) / 2, (geo.t1[1] + geo.t2[1]) / 2];
    const pm = makeProj(mid[0], mid[1]);
    let best = null, bestD = Infinity;
    for (const w of ways) {
      if (w.kind !== 'runway') continue;
      const a = w.pts[0], b = w.pts[w.pts.length - 1];
      const [ax, ay] = pm.fwd(a[0], a[1]), [bx, by] = pm.fwd(b[0], b[1]);
      if (Math.hypot(bx - ax, by - ay) < 300) continue;
      const d = ((bearingDeg(a, b) - geo.bearing) % 180 + 180) % 180;
      if (Math.min(d, 180 - d) > 5) continue;
      const dm = Math.hypot((ax + bx) / 2, (ay + by) / 2);
      if (dm > Math.max(800, geo.L / 3)) continue;
      if (dm < bestD) { bestD = dm; best = { a, b, w }; }
    }
    if (!best) return null;
    let { a, b } = best;
    const d = ((bearingDeg(a, b) - geo.bearing) % 360 + 540) % 360 - 180;
    if (Math.abs(d) > 90) [a, b] = [b, a];
    const width = best.w.width || geo.w;
    const base = geoFromEnds(a, b, width);

    // Runway may be split into pieces (e.g. runway=displaced_threshold sections): take the union
    let sMin = 0, sMax = base.L;
    const dispSeg = [];
    for (const w of ways) {
      if (w.kind !== 'runway') continue;
      const ends = [w.pts[0], w.pts[w.pts.length - 1]].map(p => base.toSX(p[0], p[1]));
      if (ends.some(([, x]) => Math.abs(x) > width / 2 + 5)) continue;
      const s0 = Math.min(ends[0][0], ends[1][0]), s1 = Math.max(ends[0][0], ends[1][0]);
      if (s1 < -1500 || s0 > base.L + 1500) continue;
      sMin = Math.min(sMin, s0); sMax = Math.max(sMax, s1);
      if (w.sub === 'displaced_threshold') dispSeg.push([s0, s1]);
    }
    const g = geoFromEnds(base.toLL(sMin, 0), base.toLL(sMax, 0), width);
    const L = sMax - sMin;
    for (const [s0, s1] of dispSeg) {
      if (Math.abs(s0 - sMin) < 15) { g.disp1 = Math.max(g.disp1, s1 - sMin); g.dispKnown1 = true; }
      if (Math.abs(s1 - sMax) < 15) { g.disp2 = Math.max(g.disp2, sMax - s0); g.dispKnown2 = true; }
    }
    for (const w of ways) {
      if (w.kind !== 'threshold') continue;
      const [s, x] = base.toSX(w.pts[0][0], w.pts[0][1]);
      if (Math.abs(x) > width / 2 + 10 || s < sMin - 10 || s > sMax + 10) continue;
      const fromStart = s - sMin, fromEnd = sMax - s;
      if (fromStart < L / 2) { if (fromStart > 20) g.disp1 = Math.max(g.disp1, fromStart); g.dispKnown1 = true; }
      else { if (fromEnd > 20) g.disp2 = Math.max(g.disp2, fromEnd); g.dispKnown2 = true; }
    }
    return g;
  }

  function geoFromEnds(t1, t2, w) {
    const proj = makeProj(t1[0], t1[1]);
    const [ex, ey] = proj.fwd(t2[0], t2[1]);
    const L = Math.hypot(ex, ey);
    if (L < 100) return null;
    const ux = ex / L, uy = ey / L, vx = -uy, vy = ux;
    return {
      t1, t2, L, w, bearing: Math.atan2(ux, uy) / DEG, disp1: 0, disp2: 0, dispKnown1: false, dispKnown2: false,
      toLL: (s, x) => proj.inv(ux * s + vx * x, uy * s + vy * x),
      toSX: (lat, lon) => { const [x, y] = proj.fwd(lat, lon); return [x * ux + y * uy, x * vx + y * vy]; },
    };
  }

  // Terrain height grid along the runway (sampled once, reused for every rebuild)
  async function runwayGrid(geo) {
    const ds = 25, ext = 1060, s0 = -ext;
    const rows = Math.ceil((geo.L + 2 * ext) / ds) + 1;
    const hw = geo.w / 2;
    const xs = [-130, -75, -(hw + 8), 0, hw + 8, 75, 130];
    const pts = [];
    for (let r = 0; r < rows; r++) for (const x of xs) { const [lat, lon] = geo.toLL(s0 + r * ds, x); pts.push({ lat, lon }); }
    if (!(await sampleHeights(pts))) return null;
    const H = pts.map(p => p.h), n = xs.length;
    return {
      at(s, x) {
        const fr = Math.max(0, Math.min(rows - 1, (s - s0) / ds));
        const r0 = Math.min(rows - 2, Math.floor(fr)), tr = fr - r0;
        let c0 = 0;
        while (c0 < n - 2 && x > xs[c0 + 1]) c0++;
        const tc = clamp01((x - xs[c0]) / (xs[c0 + 1] - xs[c0]));
        const h = (r, c) => H[r * n + c];
        const a = h(r0, c0) + (h(r0, c0 + 1) - h(r0, c0)) * tc;
        const b = h(r0 + 1, c0) + (h(r0 + 1, c0 + 1) - h(r0 + 1, c0)) * tc;
        return a + (b - a) * tr;
      },
    };
  }

  const rwyState = new Map(); // id -> { r, status, geo, grid, colls, papis }

  function onAnyRunway(lat, lon, margin) {
    for (const st of rwyState.values()) {
      const g = st.geo;
      if (!g) continue;
      const [s, x] = g.toSX(lat, lon);
      if (s > -margin && s < g.L + margin && Math.abs(x) < g.w / 2 + margin) return true;
    }
    return false;
  }

  function taxiRunwayKey(st) {
    if (!st.bbox) return '';
    const [a, b, c, d] = st.bbox, m = 0.03;
    const ids = [];
    for (const [id, rs] of rwyState) {
      if (!rs.geo) continue;
      for (const t of [rs.geo.t1, rs.geo.t2]) {
        if (t[0] > a - m && t[0] < b + m && t[1] > c - m && t[1] < d + m) { ids.push(id + ':' + rs.source); break; }
      }
    }
    return ids.sort().join('|');
  }

  async function runwayFinish(id, st, geo, source) {
    const grid = CONFIG.runway.heightMode === 'sample' ? await runwayGrid(geo) : null;
    if (CONFIG.runway.heightMode === 'sample' && !grid) log(id, ': terrain sampling not available, clamp mode');
    if (rwyState.get(id) !== st) return false;
    st.geo = geo; st.grid = grid; st.source = source;
    st.status = 'ready';
    runwayRender(st);
    return true;
  }

  async function runwayPrepare(id, st) {
    const geo = runwayGeo(st.r);
    if (!geo) { st.status = 'error'; log('No thresholds for', id); return; }
    if (!(await runwayFinish(id, st, geo, 'geofs'))) return;
    if (!CONFIG.osm.enabled) return;

    // OurAirports (fast) and OpenStreetMap (exact) in parallel
    const oaP = oaDisplacement(st.r.icao, geo).catch(() => null);
    const osmP = CONFIG.osm.runways ? runwayGeoFromOsm(geo).catch(() => null) : Promise.resolve(null);

    const oa = await oaP;
    if (rwyState.get(id) !== st) return;
    let osmDone = false;
    osmP.then(() => { osmDone = true; });
    await Promise.resolve();
    if (oa && (oa[0] || oa[1]) && !osmDone && st.source !== 'osm') {
      const g = Object.assign({}, geo, { disp1: oa[0], disp2: oa[1] });
      dbg(id, 'OurAirports displaced', oa[0].toFixed(0), oa[1].toFixed(0));
      await runwayFinish(id, st, g, 'geofs+oa');
    }

    const g2 = await osmP;
    if (!g2 || rwyState.get(id) !== st) return;
    if (oa) {
      if (!g2.dispKnown1) g2.disp1 = oa[0];
      if (!g2.dispKnown2) g2.disp2 = oa[1];
    }
    dbg(id, 'OSM L', g2.L.toFixed(0), 'displaced', g2.disp1.toFixed(0), g2.disp2.toFixed(0));
    await runwayFinish(id, st, g2, 'osm');
  }

  // Crisp dot textures for far lights (bright core, short glow)
  const farTexCache = {};
  function farTexture(kind) {
    if (farTexCache[kind]) return farTexCache[kind];
    const col = ({ white: '255,232,200', yellow: '255,205,80', red: '255,45,30', green: '60,255,140', blue: '90,150,255' })[kind] || '255,255,255';
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.2, `rgba(${col},1)`);
    grd.addColorStop(0.45, `rgba(${col},0.5)`);
    grd.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return (farTexCache[kind] = c.toDataURL());
  }

  function farInclude(p, cfg) {
    if (p.role === 'edge') return p.idx % Math.max(1, Math.round(cfg.farEdgeEvery || 2)) === 0 || cfg.edgeSpacing >= 30; // far away close spacing merges into a bar
    if (p.role === 'tdz') return p.idx === 1 || cfg.tdzLights < 2;
    return true;
  }

  function runwayRender(st) {
    runwayCleanup(st);
    const cfg = CONFIG.runway;
    if (!cfg.enabled || !st.geo) return;
    const geo = st.geo, grid = st.grid, mode = grid ? 'sample' : 'clamp';
    const layout = runwayLayout(geo.L, geo.w, cfg, geo.disp1 || 0, geo.disp2 || 0);
    const place = p => { const [lat, lon] = geo.toLL(p.s, p.x); p.lat = lat; p.lon = lon; if (grid) p.h = grid.at(p.s, p.x); };
    layout.lights.forEach(place);
    layout.papis.forEach(place);

    const tpl = lightsUrlTemplate();
    const img = n => tpl.replace('__N__', n);
    const imgs = { white: img('runwaywhite'), yellow: img('runwaywhite'), red: img('runwayred'), green: img('runwaygreen') };

    const colls = { all: newCollection(), d1: newCollection(), d2: newCollection(), n: newCollection(), papi: newCollection() };
    const farColls = { all: newCollection(), d1: newCollection(), d2: newCollection(), n: newCollection() };
    for (const c of Object.values(farColls)) { c._alfMul = 0; c.show = false; }
    const { opts, base } = lightOpts(cfg, 'runway');
    const yellow = new Cesium.Color(1, 0.82, 0.25, 1);
    const far = CONFIG.perspective.enabled && cfg.farEnabled;
    let farOpts = null;
    const b0 = Math.max(50, cfg.farSwitch - cfg.farBand / 2), b1 = cfg.farSwitch + cfg.farBand / 2;
    // near set: normal distance behaviour; when the runway is active it cross-fades into the far set
    st.nearNormal = { t: opts.translucencyByDistance, d: opts.distanceDisplayCondition };
    st.nearCross = { t: new Cesium.NearFarScalar(b0, 1.0, b1, 0.0), d: new Cesium.DistanceDisplayCondition(0, b1) };
    st.nearMode = 'normal';
    if (far) {
      const k = cfg.farSize / 64;
      farOpts = {
        sizeInMeters: false,
        scaleByDistance: new Cesium.NearFarScalar(b0, cfg.farNearPx * k, cfg.farModeDist, cfg.farFarPx * k),
        translucencyByDistance: new Cesium.NearFarScalar(b0, 0.0, b1, 1.0),
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(b0, cfg.maxDistance),
        verticalOrigin: Cesium.VerticalOrigin.CENTER,
        horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
        eyeOffset: new Cesium.Cartesian3(0, 0, -cfg.farEyeOffset),
        disableDepthTestDistance: 0,
      };
    }
    for (const p of layout.lights) {
      const a = cfg.brightness * ((cfg.roleBrightness && cfg.roleBrightness[p.role]) ?? 1);
      const pos = positionOpts(p, mode, cfg.heightOffset);
      addFading(colls[p.grp], Object.assign({}, opts, pos, {
        image: imgs[p.kind], color: p.kind === 'yellow' ? yellow : Cesium.Color.WHITE,
        rotation: rot(), scale: base * ((cfg.roleScale && cfg.roleScale[p.role]) || 1) * jit(),
      }), a);
      if (far && farInclude(p, cfg)) {
        addFading(farColls[p.grp], Object.assign({}, farOpts, pos, {
          image: farTexture(p.kind), color: Cesium.Color.WHITE,
          scale: Math.sqrt((cfg.roleScale && cfg.roleScale[p.role]) || 1),
        }), Math.min(1, a * 1.1));
      }
    }
    for (const k of ['all', 'd1', 'd2', 'n']) fadeTargets.add(colls[k]);
    for (const c of Object.values(farColls)) fadeTargets.add(c);
    st.farColls = far ? farColls : null;
    if (!far) Object.values(farColls).forEach(removePrimitive);

    // PAPI: pixel-sized, always readable, no dusk fade
    const papiOpts = {
      scaleByDistance: new Cesium.NearFarScalar(5, cfg.papiNearScale, cfg.papiFarDist, cfg.papiFarScale),
      distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, cfg.maxDistance),
      verticalOrigin: Cesium.VerticalOrigin.CENTER, horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
      eyeOffset: new Cesium.Cartesian3(0, 0, -0.3), disableDepthTestDistance: 0, sizeInMeters: false,
    };
    st.papis = layout.papis.map(p => {
      const pos = positionOpts(p, mode, cfg.papiHeight);
      const mk = name => colls.papi.add(Object.assign({}, papiOpts, pos, { image: img(name), show: false }));
      return { lat: p.lat, lon: p.lon, h: Number.isFinite(p.h) ? p.h + cfg.papiHeight : undefined, angle: p.angle, grp: p.grp, white: mk('papiwhite'), red: mk('papired') };
    });

    st.colls = colls;
    st.count = layout.lights.length;
    st.mode = mode;
  }

  function runwayCleanup(st) {
    if (st.colls) Object.values(st.colls).forEach(removePrimitive);
    if (st.farColls) Object.values(st.farColls).forEach(removePrimitive);
    st.colls = null; st.papis = null; st.farColls = null;
  }

  function runwaySetOriginals(r, visible) {
    for (const l of r.lights || []) { const b = cesiumOf(l); if (b && b.show !== visible) b.show = visible; }
    for (const p of r.PAPIs || []) for (const box of p.lights || []) for (const k of ['white', 'red']) {
      const b = cesiumOf(box[k]);
      const c = b && b._billboardCollection;
      if (c && c.show !== visible) c.show = visible;
    }
  }

  function geofsWantsOn(r) {
    if (r.lightsOn === false || !r.lights || !r.lights.length) return false;
    const b = cesiumOf(r.lights[0]);
    const c = b && b._billboardCollection;
    return !(c && c.show === false);
  }

  function runwaySlowTick() {
    const near = geofs.runways && geofs.runways.nearRunways;
    if (!near) return;
    for (const [id, st] of rwyState) if (near[id] !== st.r) { runwayCleanup(st); rwyState.delete(id); }
    for (const id in near) {
      const r = near[id];
      if (!r) continue;
      let st = rwyState.get(id);
      if (!st) { st = { r, status: 'wait' }; rwyState.set(id, st); }
      if (st.status === 'wait') {
        st.status = 'busy';
        runwayPrepare(id, st).catch(e => { console.warn('[AirportLightsFix] runway', id, e); st.status = 'error'; });
      }
      if (CONFIG.runway.enabled && st.status === 'ready') runwaySetOriginals(r, false);
    }
  }

  function aircraftHeading() {
    const i = geofs.aircraft && geofs.aircraft.instance;
    const h = i && i.htr && i.htr[0];
    return Number.isFinite(h) ? h : Cesium.Math.toDegrees(geofs.api.viewer.scene.camera.heading);
  }

  function aircraftLatLon(scene) {
    const i = geofs.aircraft && geofs.aircraft.instance;
    const l = i && i.llaLocation;
    if (l && Number.isFinite(l[0]) && Number.isFinite(l[1])) return [l[0], l[1]];
    const c = scene.camera.positionCartographic;
    return [c.latitude / DEG, c.longitude / DEG];
  }

  // Which runway(s) are we lined up with? Aligned with our heading, close to the extended centerline.
  let activeCheck = 0;
  function pickActiveRunways(hdg, lat, lon) {
    const cands = [];
    for (const st of rwyState.values()) {
      if (!st.geo) continue;
      const d = ((hdg - st.geo.bearing) % 180 + 180) % 180;
      const ang = Math.min(d, 180 - d);
      if (ang > 25) continue;
      const [s, x] = st.geo.toSX(lat, lon);
      const along = s < 0 ? -s : (s > st.geo.L ? s - st.geo.L : 0); // distance beyond the runway ends
      if (along > 25000) continue;
      if (Math.abs(x) > 1200 + 0.15 * along) continue;
      cands.push({ st, score: Math.abs(x) + ang * 40 });
    }
    const set = new Set();
    if (!cands.length) return set;
    cands.sort((a, b) => a.score - b.score);
    const best = cands[0].st;
    for (const st of rwyState.values()) {           // the chosen runway + its parallels
      if (!st.geo) continue;
      const d = ((st.geo.bearing - best.geo.bearing) % 180 + 180) % 180;
      if (Math.min(d, 180 - d) <= 5) {
        const [, x] = best.geo.toSX(st.geo.t1[0], st.geo.t1[1]);
        if (Math.abs(x) < 3000) set.add(st);
      }
    }
    return set;
  }

  function setNearMode(st, mode) {
    if (st.nearMode === mode || !st.colls) return;
    const m = mode === 'cross' ? st.nearCross : st.nearNormal;
    for (const k of ['all', 'd1', 'd2', 'n']) {
      const c = st.colls[k];
      for (let i = 0; i < c.length; i++) { const b = c.get(i); b.translucencyByDistance = m.t; b.distanceDisplayCondition = m.d; }
    }
    st.nearMode = mode;
  }

  function runwayFastTick() {
    const cfg = CONFIG.runway;
    if (!cfg.enabled) return;
    const scene = geofs.api.viewer.scene;
    const cam = scene.camera.positionCartographic;
    const camLat = cam.latitude / DEG, camLon = cam.longitude / DEG, camH = cam.height;
    const hdg = aircraftHeading();
    const proj = makeProj(camLat, camLon);

    if (Date.now() - activeCheck > 1000) {
      activeCheck = Date.now();
      const [la, lo] = aircraftLatLon(scene);
      const act = cfg.focusActive ? pickActiveRunways(hdg, la, lo) : null;
      for (const st of rwyState.values()) st.active = cfg.focusActive ? act.has(st) : true;
    }

    for (const st of rwyState.values()) {
      if (!st.colls) continue;
      const on = CONFIG.fade.enabled ? fadeFactor > 0.005 : geofsWantsOn(st.r);
      const active = st.active !== false;
      const diff = ((hdg - st.geo.bearing) % 360 + 540) % 360 - 180;
      const dir = Math.abs(diff) <= 90 ? 'd1' : 'd2';
      st.colls.all.show = on;
      st.colls.d1.show = on && active && dir === 'd1';
      st.colls.d2.show = on && active && dir === 'd2';
      st.colls.n.show = on && !active;

      // far set: smooth fade in/out when the runway becomes (in)active
      if (st.farColls) {
        const target = on ? (active ? 1 : cfg.farSideBrightness) : 0;   // every runway, from every angle; calmer when not lined up
        const cur = st.farColls.all._alfMul;
        if (target > 0) setNearMode(st, 'cross');
        if (cur !== target) {
          const next = target > cur ? Math.min(target, cur + 0.2) : Math.max(target, cur - 0.2);
          for (const c of Object.values(st.farColls)) { c._alfMul = next; applyFade(c); }
          if (next === 0) setNearMode(st, 'normal');
        }
        const vis = st.farColls.all._alfMul > 0.001;
        st.farColls.all.show = vis;
        st.farColls.d1.show = vis && active && dir === 'd1';
        st.farColls.d2.show = vis && active && dir === 'd2';
        st.farColls.n.show = vis && !active;
      }

      st.colls.papi.show = cfg.papi && active;
      if (!cfg.papi || !st.papis || !active) continue;
      for (const p of st.papis) {
        if (p.grp !== dir) { p.white.show = false; p.red.show = false; continue; }
        let h = p.h;
        if (h === undefined) {
          const gh = scene.globe.getHeight(Cesium.Cartographic.fromDegrees(p.lon, p.lat));
          if (gh === undefined) continue;
          h = gh + cfg.papiHeight;
        }
        const [x, y] = proj.fwd(p.lat, p.lon);
        const white = Math.atan2(camH - h, Math.hypot(x, y)) / DEG > p.angle;
        if (p.white.show !== white) p.white.show = white;
        if (p.red.show === white) p.red.show = !white;
      }
    }
  }

  function runwayRerenderAll() {
    for (const st of rwyState.values()) {
      if (st.status === 'ready') runwayRender(st);
      if (!CONFIG.runway.enabled) { runwayCleanup(st); runwaySetOriginals(st.r, true); }
    }
  }

  // ===========================================================================
  // Settings (panel, Alt+L)
  // ===========================================================================
  const UI_FIELDS = [
    { section: 'Taxiways' },
    { path: 'taxi.enabled', label: 'Taxiway lights', type: 'bool' },
    { path: 'taxi.centerStraight', label: 'Green spacing, straight (m)', type: 'range', min: 3, max: 30, step: 0.5 },
    { path: 'taxi.centerCurve', label: 'Green spacing, curves (m)', type: 'range', min: 2, max: 15, step: 0.5 },
    { path: 'taxi.greenBrightness', label: 'Green brightness', type: 'range', min: 0.1, max: 2, step: 0.05 },
    { path: 'taxi.edges', label: 'Blue edge lights', type: 'select', options: ['on', 'dim', 'off'] },
    { path: 'taxi.edgeSpacing', label: 'Blue spacing (m)', type: 'range', min: 3, max: 60, step: 0.5 },
    { path: 'taxi.blueBrightness', label: 'Blue brightness', type: 'range', min: 0.1, max: 2, step: 0.05 },
    { path: 'taxi.noEdgesOnRunway', label: 'No blue on runways', type: 'bool' },
    { path: 'taxi.noEdgesOnApron', label: 'No blue on aprons / junctions', type: 'bool' },
    { path: 'taxi.size', label: 'Light size (m)', type: 'range', min: 0.2, max: 2, step: 0.05 },
    { path: 'taxi.maxDistance', label: 'Visible up to (m)', type: 'range', min: 500, max: 12000, step: 250 },
    { path: 'taxi.farEnabled', label: 'Crisp lights far away', type: 'bool' },
    { path: 'taxi.farSwitch', label: 'Crisp lights from (m)', type: 'range', min: 150, max: 2000, step: 50 },
    { path: 'taxi.farSize', label: 'Visibility far away', type: 'range', min: 0.5, max: 3, step: 0.1 },

    { section: 'Runways' },
    { path: 'runway.enabled', label: 'Runway lights', type: 'bool' },
    { path: 'runway.edgeSpacing', label: 'Edge spacing (m)', type: 'range', min: 5, max: 60, step: 1 },
    { path: 'runway.centerSpacing', label: 'Centerline spacing (m)', type: 'range', min: 7.5, max: 60, step: 2.5 },
    { path: 'runway.brightness', label: 'Brightness', type: 'range', min: 0.1, max: 1, step: 0.05 },
    { path: 'runway.size', label: 'Light size (m)', type: 'range', min: 0.3, max: 4, step: 0.1 },
    { path: 'runway.focusActive', label: 'Approach lights, PAPI & colours only on the runway I line up with', type: 'bool' },
    { path: 'runway.farEnabled', label: 'Crisp lights far away', type: 'bool' },
    { path: 'runway.farSwitch', label: 'Crisp lights from (m)', type: 'range', min: 500, max: 4000, step: 100 },
    { path: 'runway.cautionZone', label: 'Yellow edge lights last 600 m', type: 'bool' },
    { path: 'runway.farSize', label: 'Visibility far away', type: 'range', min: 0.5, max: 3, step: 0.1 },
    { path: 'runway.farSideBrightness', label: 'Other runways far away (brightness)', type: 'range', min: 0, max: 1, step: 0.05 },
    { path: 'runway.farEdgeEvery', label: 'Far away: every n-th edge light', type: 'range', min: 1, max: 6, step: 1 },
    { path: 'runway.colorCoding', label: 'Colour coding (red end / yellow caution)', type: 'bool' },
    { path: 'runway.tdz', label: 'Touchdown zone lights', type: 'bool' },
    { path: 'runway.approach', label: 'Approach lights', type: 'bool' },
    { path: 'runway.papi', label: 'PAPI', type: 'bool' },
    { path: 'runway.papiDistance', label: 'PAPI distance from threshold (m)', type: 'range', min: 150, max: 600, step: 10 },

    { section: 'General' },
    { path: 'osm.enabled', label: 'Exact positions (OpenStreetMap)', type: 'bool', reprepare: true },
    { path: 'perspective.enabled', label: 'Perspective sizing', type: 'bool' },
    { path: 'fade.enabled', label: 'Fade in at dusk / out at dawn', type: 'bool' },
  ];

  const getPath = (o, p) => p.split('.').reduce((a, k) => a && a[k], o);
  const setPath = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };

  // ===========================================================================
  // Settings panel (Alt+L)
  // ===========================================================================
  let panel = null, statusEl = null, osmEl = null, rebuildTimer = null;
  const fieldEls = [];

  function scheduleRebuild() {
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => { fadeFactor = computeFade(); rebuildAll(); }, 150);
  }

  function fmtVal(f, v) {
    const s = Number(v);
    return f.step >= 1 ? String(Math.round(s)) : s.toFixed(f.step < 0.1 ? 2 : 1);
  }

  function buildPanel() {
    panel = KXV.host('kxv-alf');
    if (!panel) return;
    osmEl = document.createElement('div');
    osmEl.className = 'kx-readout';
    osmEl.style.cssText = 'margin:0 0 6px;white-space:pre-line';
    osmEl.title = 'Lights are first placed from GeoFS data, then moved to the exact OpenStreetMap positions once those are downloaded (kept for 14 days).';
    panel.appendChild(osmEl);
    if (!document.getElementById('kxv-alf-css')) {
      const st = document.createElement('style');
      st.id = 'kxv-alf-css';
      st.textContent = `
        #kxv-alf details.kxv-fold{border:1px solid rgba(255,255,255,.07);border-radius:4px;margin:0 0 5px;background:rgba(255,255,255,.015)}
        #kxv-alf details.kxv-fold>summary{padding:4px 6px;cursor:pointer;color:#8fb7d2;font-size:9px;font-weight:800;letter-spacing:.6px;text-transform:uppercase}
        #kxv-alf details.kxv-fold[open]>summary{border-bottom:1px solid rgba(255,255,255,.07)}
        #kxv-alf details.kxv-fold>.kxv-fold-body{padding:3px 6px 6px}`;
      document.head.appendChild(st);
    }
    // folding sections (state remembered), same style as the headlights panel
    const FOLD_KEY = 'alf.ui.open';
    const foldState = (() => { try { return JSON.parse(localStorage.getItem(FOLD_KEY) || '{}') || {}; } catch (e) { return {}; } })();
    const fold = (title, parent) => {
      const d = document.createElement('details');
      d.className = 'kxv-fold';
      d.open = !!foldState[title];
      const sm = document.createElement('summary');
      sm.textContent = title;
      d.appendChild(sm);
      const body = document.createElement('div');
      body.className = 'kxv-fold-body';
      d.appendChild(body);
      d.addEventListener('toggle', () => { foldState[title] = d.open; try { localStorage.setItem(FOLD_KEY, JSON.stringify(foldState)); } catch (e) { /* ignore */ } });
      (parent || panel).appendChild(d);
      return body;
    };
    window.__kxvAlfFold = fold;

    // Changes on short final: just the two brightness sliders
    const quick = fold('Changes on short final');
    const quickRow = (label, get, set, min, max, step, title) => {
      const row = document.createElement('div');
      row.className = 'kx-row';
      if (title) row.title = title;
      const lab = document.createElement('label');
      lab.textContent = label;
      row.appendChild(lab);
      const wrap = document.createElement('span');
      wrap.className = 'kxv-rng';
      const input = document.createElement('input');
      input.type = 'range'; input.min = min; input.max = max; input.step = step;
      const valEl = document.createElement('span');
      valEl.className = 'kx-val';
      const f = { step };
      input.oninput = () => { valEl.textContent = fmtVal(f, input.value); };
      input.onchange = () => { set(parseFloat(input.value)); save(); scheduleRebuild(); refreshPanel(); };
      wrap.appendChild(input); wrap.appendChild(valEl);
      row.appendChild(wrap);
      quick.appendChild(row);
      fieldEls.push({ f: { path: null, step, get }, input, valEl });
    };
    quickRow('Runway lights', () => CONFIG.runway.brightness, (v) => { CONFIG.runway.brightness = v; }, 0.1, 1, 0.05);
    quickRow('Taxiway lights', () => CONFIG.taxi.greenBrightness, (v) => {
      // green and blue together, keeping their ratio
      const g = CONFIG.taxi.greenBrightness || 1, ratio = (CONFIG.taxi.blueBrightness || g) / g;
      CONFIG.taxi.greenBrightness = v;
      CONFIG.taxi.blueBrightness = Math.min(2, Math.max(0.1, +(v * ratio).toFixed(2)));
    }, 0.1, 2, 0.05, 'Green centerline and blue edge lights together');

    const GROUP_OF = (p) => {
      if (p.startsWith('taxi.')) return 'Taxiway lights';
      if (/^runway\.(approach|papi|papiDistance|tdz|focusActive)$/.test(p)) return 'Approach lights, TDZ & PAPI';
      if (p.startsWith('runway.')) return 'Runway lights';
      return 'General';
    };
    const groups = {};
    for (const g of ['Taxiway lights', 'Runway lights', 'Approach lights, TDZ & PAPI', 'General']) groups[g] = fold(g);
    let n = 0;
    for (const f of UI_FIELDS) {
      if (f.section) continue;
      const row = document.createElement('div');
      row.className = 'kx-row';
      const id = 'kxv-alf-f' + (n++);
      const lab = document.createElement('label');
      lab.textContent = f.label;
      lab.htmlFor = id;
      row.appendChild(lab);
      let input, valEl = null;
      if (f.type === 'bool') {
        input = document.createElement('input');
        input.type = 'checkbox';
        input.className = 'kx-sw';
        input.onchange = () => { setPath(CONFIG, f.path, input.checked); save(); if (f.reprepare) reprepareRunways(); scheduleRebuild(); };
        row.appendChild(input);
      } else if (f.type === 'select') {
        input = document.createElement('select');
        for (const o of f.options) { const op = document.createElement('option'); op.value = o; op.textContent = o; input.appendChild(op); }
        input.onchange = () => { setPath(CONFIG, f.path, input.value); save(); scheduleRebuild(); };
        row.appendChild(input);
      } else {
        const wrap = document.createElement('span');
        wrap.className = 'kxv-rng';
        input = document.createElement('input');
        input.type = 'range'; input.min = f.min; input.max = f.max; input.step = f.step;
        valEl = document.createElement('span');
        valEl.className = 'kx-val';
        input.oninput = () => { valEl.textContent = fmtVal(f, input.value); };
        input.onchange = () => { setPath(CONFIG, f.path, parseFloat(input.value)); save(); scheduleRebuild(); };
        wrap.appendChild(input); wrap.appendChild(valEl);
        row.appendChild(wrap);
      }
      input.id = id;
      fieldEls.push({ f, input, valEl });
      groups[GROUP_OF(f.path)].appendChild(row);
    }

    const btns = document.createElement('div');
    btns.className = 'kx-grid2';
    btns.style.marginTop = '6px';
    const reset = document.createElement('button');
    reset.className = 'kx-btn';
    reset.textContent = 'RESET TO DEFAULTS';
    reset.onclick = () => {
      deepMerge(CONFIG, clone(DEFAULTS));
      try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
      refreshPanel(); scheduleRebuild();
    };
    const osm = document.createElement('button');
    osm.className = 'kx-btn';
    osm.textContent = 'RELOAD OSM DATA';
    osm.title = 'Forget the cached OpenStreetMap / OurAirports data and fetch it again';
    osm.onclick = () => api.clearOsmCache();
    btns.appendChild(reset); btns.appendChild(osm);
    panel.appendChild(btns);

    statusEl = document.createElement('div');
    statusEl.className = 'kx-readout';
    panel.appendChild(statusEl);
    refreshPanel();
  }

  function refreshPanel() {
    for (const { f, input, valEl } of fieldEls) {
      const v = f.get ? f.get() : getPath(CONFIG, f.path);
      if (f.type === 'bool') input.checked = !!v;
      else input.value = v;
      if (valEl) valEl.textContent = fmtVal(f, v);
    }
  }

  // OpenStreetMap state for the airport you are at
  function osmState() {
    if (!CONFIG.osm.enabled) return { txt: 'Exact positions: off (GeoFS positions)', col: '#8d949d' };
    let rw = 0, rwOsm = 0, tx = 0, txOsm = 0, txBusy = 0;
    for (const st of rwyState.values()) { if (!st.geo) continue; rw++; if (st.source === 'osm') rwOsm++; }
    for (const st of taxiState.values()) {
      if (st.status !== 'ready' || !st.items) continue;
      tx++;
      if (st.osm) txOsm++;
      else if (st.osmLoading) txBusy++;
    }
    if (!rw && !tx) return { txt: 'Exact positions: no airport nearby', col: '#8d949d' };
    const counts = `runways ${rwOsm}/${rw} · taxiway areas ${txOsm}/${tx}`;
    if (osmBusy > 0 || txBusy > 0) return { txt: 'OpenStreetMap: loading… (lights may sit beside the line for a moment)\n' + counts, col: '#e5a23c' };
    if (osmFailAt && Date.now() - osmFailAt < 120000 && rwOsm < rw) return { txt: 'OpenStreetMap not reachable: GeoFS positions (try RELOAD OSM DATA)\n' + counts, col: '#e5594f' };
    if (rwOsm === rw && txOsm === tx) return { txt: 'OpenStreetMap ✓ exact positions\n' + counts, col: '#72e4a0' };
    return { txt: 'OpenStreetMap: partly (no OSM data for some parts here)\n' + counts, col: '#cfd3d8' };
  }

  function refreshStatus() {
    if (!panel || !statusEl || !KXV.isOpen()) return;
    if (osmEl) { const o = osmState(); osmEl.textContent = o.txt; osmEl.style.color = o.col; }
    const s = api.stats();
    const sun = sunElev === null ? 'n/a' : sunElev.toFixed(1) + '°';
    const rwOsm = Object.values(s.runways).filter(r => r.source === 'osm').length;
    statusEl.textContent = `Sun ${sun} · lights ${(fadeFactor * 100).toFixed(0)}%\ntaxi tiles ${s.taxi.tiles} (OSM ${s.taxi.osmTiles}) · runways ${Object.keys(s.runways).length} (OSM ${rwOsm})`;
    statusEl.style.whiteSpace = 'pre-line';
  }

  function togglePanel() {
    if (!panel) buildPanel();
    KXV.toggle();
  }

  KXV.onOpen(() => { if (!panel) buildPanel(); refreshPanel(); refreshStatus(); });
  buildPanel();

  // ===========================================================================
  // API + start
  // ===========================================================================
  function rebuildAll() { taxiRerenderAll(); runwayRerenderAll(); }

  function reprepareRunways() {
    for (const st of rwyState.values()) { runwayCleanup(st); st.status = 'wait'; }
  }

  const api = {
    config: CONFIG,
    set(obj) { deepMerge(CONFIG, obj); save(); if (panel) refreshPanel(); scheduleRebuild(); return CONFIG; },
    reset() { deepMerge(CONFIG, clone(DEFAULTS)); try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ } if (panel) refreshPanel(); scheduleRebuild(); },
    rebuild: rebuildAll,
    clearOsmCache() { osmClearCache(); for (const st of taxiState.values()) { st.osm = null; st.osmStatus = undefined; } reprepareRunways(); scheduleRebuild(); },
    togglePanel,
    stats() {
      let tt = 0, tg = 0, tf = 0;
      let to = 0;
      for (const st of taxiState.values()) if (st.status === 'ready') { tt++; tg += (st.items || []).length; tf += st.count || 0; if (st.source === 'osm') to++; }
      const rw = {};
      for (const [id, st] of rwyState) rw[id] = { status: st.status, lights: st.count || 0, mode: st.mode, source: st.source,
        displaced: st.geo ? [Math.round(st.geo.disp1), Math.round(st.geo.disp2)] : null };
      let cells = 0, drawn = 0, drawnLights = 0;
      for (const st of taxiState.values()) for (const c of st.cells || []) {
        cells++;
        if (c.near.show) { drawn++; drawnLights += c.near.length; }
        if (c.far && c.far.show) drawnLights += c.far.length;
      }
      return { taxi: { tiles: tt, osmTiles: to, geofsLights: tg, fixedLights: tf, blocks: cells, nearBlocksDrawn: drawn, lightsDrawn: drawnLights }, runways: rw, sunElevation: sunElev, fade: fadeFactor };
    },
    _geom: { taxiLayout, runwayLayout, osmTaxiLayout, polyline, makeProj, tileRect, runwayGeoFromOsm, geoFromEnds },
  };
  window.airportLightsFix = api;

  const boot = setInterval(() => {
    if (typeof Cesium === 'undefined' || !window.geofs || !geofs.api || !geofs.api.viewer) return;
    if (!geofs.airports || !geofs.airports.simple3DTileProvider || !geofs.runways) return;
    clearInterval(boot);
    fadeFactor = computeFade();
    log('ready (settings: Alt+L)');
    setInterval(taxiTick, 700);
    setInterval(runwaySlowTick, 1000);
    setInterval(runwayFastTick, 150);
    setInterval(fadeTick, 2000);
    setInterval(taxiCull, 200);
    setInterval(refreshStatus, 1000);
  }, 1000);
  })();


})();
