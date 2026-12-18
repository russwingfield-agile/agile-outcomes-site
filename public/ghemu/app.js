/* GHEMU presentation: one pannable canvas, eleven stations, four live models.
   No network calls, no dependencies. Data comes from data.js. */
(function () {
  'use strict';
  var D = window.GHEMU_DATA;
  if (!D) { return; }

  /* ---------- helpers ---------- */
  var NS = 'http://www.w3.org/2000/svg';
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function mk(ns, tag, attrs, kids) {
    var e = ns ? document.createElementNS(NS, tag) : document.createElement(tag);
    for (var k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.setAttribute('class', v);
      else if (k === 'style') e.style.cssText = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    (function add(list) {
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c == null || c === false) continue;
        if (Array.isArray(c)) add(c);
        else e.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
      }
    })(kids || []);
    return e;
  }
  function h(tag, attrs) { return mk(false, tag, attrs || {}, Array.prototype.slice.call(arguments, 2)); }
  function s(tag, attrs) { return mk(true, tag, attrs || {}, Array.prototype.slice.call(arguments, 2)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function pct(v) { return Math.round(v); }
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (window.matchMedia) {
    try { matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', function (e) { reduce = e.matches; }); } catch (e) {}
  }
  function hexRgb(x) { x = x.replace('#', ''); return [parseInt(x.substr(0, 2), 16), parseInt(x.substr(2, 2), 16), parseInt(x.substr(4, 2), 16)]; }
  function lum(hex) { var c = hexRgb(hex).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function mix(a, b, t) { var A = hexRgb(a), B = hexRgb(b); return '#' + A.map(function (v, i) { return ('0' + Math.round(v + (B[i] - v) * t).toString(16)).slice(-2); }).join(''); }
  function textOn(hex) { return lum(hex) > 0.3 ? '#16212b' : '#ffffff'; }
  function safe(fn, label) { try { fn(); } catch (e) { if (window.console) console.warn('ghemu:', label, e); } }

  var GROUP_NAMES = D.groups;
  var GROUP_COL = { A: '#1c6fa3', B: '#b5541b', C: '#6b4aa3', D: '#7a6a00' };
  var GROUP_SHAPE = { A: 'circle', B: 'square', C: 'diamond', D: 'triangle' };
  var STATUS = [
    { key: 'mapped', label: 'Mapped', glyph: 'M', col: '#e4ddc9' },
    { key: 'rehearsed', label: 'Rehearsed', glyph: 'R', col: '#aebbe3' },
    { key: 'cutover', label: 'Cut over', glyph: 'C', col: '#6c7fd0' },
    { key: 'verified', label: 'Verified', glyph: 'V', col: '#3a4ba8' },
    { key: 'retired', label: 'Retired', glyph: '✓', col: '#1a2166' }
  ];

  /* ---------- the model (complexity, zones, cohorts, waves) ---------- */
  var KEYS = [
    ['repos', 'Repos'], ['workflows', 'Workflows'], ['service_accounts', 'Service accounts'],
    ['external_collaborators', 'External collaborators'], ['shared_repos', 'Shared repos'],
    ['self_hosted_runners', 'Self-hosted runners'], ['integrations', 'Integrations']
  ];
  var SQUADS = D.squads.map(function (q) { var c = {}; for (var k in q) c[k] = q[k]; c.shared_repos = (q.shares_repos_with || []).length; return c; });
  var SHORT = {}; D.squads.forEach(function (q) { SHORT[q.squad] = q.short || q.squad; });
  function sn(n) { return SHORT[n] || n; }
  var CODES = (function () { // one unique letter per squad for the small chips (hover gives the full name)
    var used = {}, out = {};
    SQUADS.forEach(function (q) {
      var letters = sn(q.squad).toUpperCase().replace(/[^A-Z]/g, '').split('').concat('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''));
      for (var i = 0; i < letters.length; i++) { if (!used[letters[i]]) { used[letters[i]] = 1; out[q.squad] = letters[i]; break; } }
    });
    return out;
  })();
  var BYNAME = {}; SQUADS.forEach(function (q) { BYNAME[q.squad] = q; });
  var MAXV = {}; KEYS.forEach(function (k) { MAXV[k[0]] = Math.max.apply(null, SQUADS.map(function (q) { return q[k[0]]; }).concat([1])); });

  // cohorts: connected groups of squads that share repos
  var COHORTS = (function () {
    var parent = {};
    function f(x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; }
    SQUADS.forEach(function (q) { parent[q.squad] = q.squad; });
    SQUADS.forEach(function (q) { (q.shares_repos_with || []).forEach(function (o) { if (parent[o] !== undefined) parent[f(q.squad)] = f(o); }); });
    var groups = {};
    SQUADS.forEach(function (q) { var r = f(q.squad); (groups[r] = groups[r] || []).push(q.squad); });
    var list = Object.keys(groups).map(function (k) { return groups[k].sort(); }).filter(function (g) { return g.length > 1; });
    list.sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
    return list.map(function (m, i) { return { id: i + 1, members: m }; });
  })();
  var COHORT_OF = {}; COHORTS.forEach(function (c) { c.members.forEach(function (n) { COHORT_OF[n] = c; }); });
  var LINKS = (function () {
    var seen = {}, out = [];
    SQUADS.forEach(function (q) { (q.shares_repos_with || []).forEach(function (o) { if (!BYNAME[o]) return; var key = [q.squad, o].sort().join('|'); if (!seen[key]) { seen[key] = 1; out.push([q.squad, o]); } }); });
    return out;
  })();

  function compute(st) {
    var sumW = 0; KEYS.forEach(function (k) { sumW += st.weights[k[0]]; });
    var Z = D.zones;
    SQUADS.forEach(function (q) {
      var tot = 0; KEYS.forEach(function (k) { tot += st.weights[k[0]] * q[k[0]] / MAXV[k[0]]; });
      q.cx = sumW ? 100 * tot / sumW : 0;
      var complex = q.cx >= Z.complexity_line, critical = q.criticality >= Z.critical_from;
      q.zone = complex ? (critical ? 4 : 1) : (critical ? 3 : 2);
      q.rank = q.zone; q.dragger = null; q.dragged = false;
    });
    var splitIds = {};
    COHORTS.forEach(function (c) { splitIds[c.id] = c.members.some(function (n) { return st.split.has(n); }); c.split = splitIds[c.id]; c.dragLines = null; });
    if (st.cohorts) {
      COHORTS.forEach(function (c) {
        if (c.split) return;
        var mem = c.members.map(function (n) { return BYNAME[n]; });
        var top = mem.slice().sort(function (a, b) { return b.zone - a.zone || b.criticality - a.criticality || b.cx - a.cx; })[0];
        mem.forEach(function (q) { if (q.zone < top.zone) { q.rank = top.zone; q.dragged = true; q.dragger = top.squad; } });
        var moved = mem.filter(function (q) { return q.dragged; }).map(function (q) { return q.squad; }).sort();
        c.dragLines = moved.length ? { by: top.squad, moved: moved, wave: top.zone } : null;
      });
    }
    // number the waves (a cap on squads per wave splits a big wave)
    var waveInfo = [], n = 0;
    for (var r = 1; r <= 4; r++) {
      var grp = SQUADS.filter(function (q) { return q.rank === r; });
      grp.sort(function (a, b) { var ca = COHORT_OF[a.squad] ? COHORT_OF[a.squad].id : 99, cb = COHORT_OF[b.squad] ? COHORT_OF[b.squad].id : 99; return ca - cb || b.cx - a.cx || (a.squad < b.squad ? -1 : 1); });
      for (var i = 0; i < grp.length; i += st.cap) { n++; var part = grp.slice(i, i + st.cap); part.forEach(function (q) { q.wave = n; }); waveInfo[n] = { zone: r, count: part.length }; }
    }
    return { waves: n, waveInfo: waveInfo };
  }
  function orderedSquads() {
    return SQUADS.slice().sort(function (a, b) {
      var ca = COHORT_OF[a.squad] ? COHORT_OF[a.squad].id : 99, cb = COHORT_OF[b.squad] ? COHORT_OF[b.squad].id : 99;
      return a.wave - b.wave || ca - cb || b.cx - a.cx || (a.squad < b.squad ? -1 : 1);
    });
  }
  function makeSchedule(key) {
    var sc = D.schedules[key], order = orderedSquads(), cw = {}, i = 0;
    Object.keys(sc.cutover).map(Number).sort(function (a, b) { return a - b; }).forEach(function (wk) {
      for (var j = 0; j < sc.cutover[wk] && i < order.length; j++) cw[order[i++].squad] = wk;
    });
    order.forEach(function (q) { if (cw[q.squad] == null) cw[q.squad] = sc.last_week; });
    function status(name, week) {
      if (week >= sc.retired_week) return 4;
      var c = cw[name];
      if (week > c) return 3;
      if (week === c) return 2;
      if (week >= c - sc.rehearse_weeks_before) return 1;
      return 0;
    }
    function counts(week) { var a = [0, 0, 0, 0, 0]; order.forEach(function (q) { a[status(q.squad, week)]++; }); return a; }
    function perWeek() { var m = {}; order.forEach(function (q) { m[cw[q.squad]] = (m[cw[q.squad]] || 0) + 1; }); return m; }
    return { sc: sc, cw: cw, status: status, counts: counts, perWeek: perWeek, order: order };
  }

  /* ---------- station layout and camera ---------- */
  var SW = 1920, SH = 1080, GX = 2300, GY = 1500;
  var stations = $$('.station');
  var N = stations.length;
  var viewport = $('#viewport'), world = $('#world');
  // row A is the journey, left to right, with the timeline scenes joined edge to edge; row B is the backstage: the map, then the backup detail
  var GAP = 380, ROWB = SH + 640;
  var isScene = stations.map(function (el) { return el.classList.contains('scene'); });
  var rects = [], xa = 0, xb = SW + GAP;
  stations.forEach(function (el, i) {
    var rowB = el.getAttribute('data-row') === 'b', x, y;
    if (rowB) { var s21 = document.getElementById('s21'); x = s21 ? rects[stations.indexOf(s21)].x : xb; y = ROWB; xb += SW + GAP; } else { x = xa; y = 0; xa += SW + ((isScene[i] && isScene[i + 1]) ? 0 : GAP); }
    el.style.left = x + 'px'; el.style.top = y + 'px';
    rects.push({ x: x, y: y, w: SW, h: SH, cx: x + SW / 2, cy: y + SH / 2, rowB: rowB });
  });
  var SCENES = []; isScene.forEach(function (v, i) { if (v) SCENES.push(i); });
  var titles = stations.map(function (el) { var t = $('h1,h2', el); return t ? t.textContent.replace(/\s+/g, ' ').trim() : ''; });

  safe(function () {
    var svg = $('#path'), d = '';
    for (var i = 0; i < N - 1; i++) { if (rects[i].rowB || rects[i + 1].rowB || (isScene[i] && isScene[i + 1])) continue; d += 'M' + rects[i].cx + ',' + rects[i].cy + ' L' + rects[i + 1].cx + ',' + rects[i + 1].cy + ' '; }
    svg.appendChild(s('path', { d: d }));
  }, 'path');

  var vw = innerWidth, vh = innerHeight;
  var cam = { x: rects[0].cx, y: rects[0].cy, k: 1 };
  var current = 0, overview = false, flight = null, lastStation = 0;
  function fitStationK() { return Math.min(vw / SW, vh / SH) * 0.965; }
  function bounds() {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    rects.forEach(function (r) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); });
    return { x0: x0, y0: y0, x1: x1, y1: y1 };
  }
  function overviewTarget() {
    var b = bounds(), w = (b.x1 - b.x0) * 1.06, hh = (b.y1 - b.y0) * 1.08;
    return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, k: Math.min(vw / w, vh / hh) };
  }
  function apply() {
    world.style.transform = 'translate(' + (vw / 2 - cam.x * cam.k) + 'px,' + (vh / 2 - cam.y * cam.k) + 'px) scale(' + cam.k + ')';
    viewport.classList.toggle('zoomed-out', cam.k < fitStationK() * 0.6);
    hudTick();
  }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function flyTo(t, ms, done) {
    if (flight) { cancelAnimationFrame(flight.raf); flight = null; }
    if (reduce || ms === 0) { cam.x = t.x; cam.y = t.y; cam.k = t.k; apply(); if (done) done(); return; }
    var f = { x: cam.x, y: cam.y, k: cam.k }, t0 = performance.now();
    flight = { raf: 0 };
    (function step(now) {
      var p = clamp((now - t0) / ms, 0, 1), e = ease(p);
      cam.x = f.x + (t.x - f.x) * e; cam.y = f.y + (t.y - f.y) * e;
      cam.k = Math.exp(Math.log(f.k) + (Math.log(t.k) - Math.log(f.k)) * e);
      apply();
      if (p < 1) flight.raf = requestAnimationFrame(step); else { flight = null; if (done) done(); }
    })(t0);
  }
  function stationTarget(i) { return { x: rects[i].cx, y: rects[i].cy, k: fitStationK() }; }
  function setCurrent(i) {
    if (i === current) return;
    current = i; markRail(); onStationChange();
  }
  function activate(i) {
    stations.forEach(function (el, j) { el.classList.toggle('active', j === i); });
  }
  function goTo(i, instant) {
    i = clamp(i, 0, N - 1);
    overview = false; onMap = false;
    current = i; markRail(); onStationChange();
    flyTo(stationTarget(i), instant ? 0 : 820, function () { activate(i); });
    if (reduce || instant) activate(i);
  }
  function lastA() { var n = N - 1; while (n > 0 && rects[n].rowB) n--; return n; }
  function next() { if (!overview && !rects[current].rowB && current >= lastA()) return; goTo(overview ? current : Math.min(current + 1, N - 1)); }
  function prev() { goTo(overview ? current : Math.max(current - 1, 0)); }
  function toggleOverview() {
    if (overview) { goTo(current); return; }
    overview = true; flyTo(overviewTarget(), 900);
  }
  function nearest() {
    var best = 0, bd = Infinity;
    rects.forEach(function (r, i) { var d = Math.hypot(r.cx - cam.x, r.cy - cam.y); if (d < bd) { bd = d; best = i; } });
    return best;
  }

  /* pan and zoom */
  var drag = null, moved = false;
  viewport.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.target.closest('button,input,a,[role=button],.card-hover,label,.aid')) return;
    drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, id: e.pointerId };
    moved = false;
  });
  window.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) > 6) { moved = true; viewport.classList.add('dragging'); if (flight) { cancelAnimationFrame(flight.raf); flight = null; } }
    if (moved) { cam.x = drag.cx - dx / cam.k; cam.y = drag.cy - dy / cam.k; apply(); }
  });
  window.addEventListener('pointerup', function (e) {
    if (!drag) return;
    var wasMoved = moved; drag = null; viewport.classList.remove('dragging');
    if (wasMoved) { overview = false; afterFree(); suppressClick = true; setTimeout(function () { suppressClick = false; }, 0); return; }
  });
  var suppressClick = false;
  window.addEventListener('click', function (e) { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);
  // a click on a station while zoomed out flies in to it
  viewport.addEventListener('click', function (e) {
    if (cam.k < fitStationK() * 0.6) {
      var el = e.target.closest('.station');
      if (el) { e.preventDefault(); e.stopPropagation(); goTo(stations.indexOf(el)); }
    }
  }, true);
  viewport.addEventListener('wheel', function (e) {
    e.preventDefault();
    if (flight) { cancelAnimationFrame(flight.raf); flight = null; }
    var f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015) * (e.deltaMode === 1 ? 16 : 1));
    var k2 = clamp(cam.k * f, overviewTarget().k * 0.8, fitStationK() * 3.2);
    var px = e.clientX - vw / 2, py = e.clientY - vh / 2;
    var wx = cam.x + px / cam.k, wy = cam.y + py / cam.k;
    cam.k = k2; cam.x = wx - px / k2; cam.y = wy - py / k2;
    overview = false; apply(); clearTimeout(afterFree.t); afterFree.t = setTimeout(afterFree, 250);
  }, { passive: false });
  function afterFree() {
    var n = nearest();
    if (cam.k >= fitStationK() * 0.6) { if (n !== current) { current = n; markRail(); onStationChange(); } activate(n); }
  }
  addEventListener('resize', function () {
    vw = innerWidth; vh = innerHeight;
    if (overview) { var t = overviewTarget(); cam.x = t.x; cam.y = t.y; cam.k = t.k; } else if (Math.abs(cam.k - fitStationK()) < 1e-6 || true) { /* keep zoom ratio */ var t2 = stationTarget(current); if (cam.k >= fitStationK() * 0.6 && cam.k <= fitStationK() * 1.05) { cam.k = t2.k; } }
    apply();
  });
  // keyboard focus pulls the camera to the station that holds it
  document.addEventListener('focusin', function (e) {
    var el = e.target.closest && e.target.closest('.station');
    if (!el) return;
    var i = stations.indexOf(el);
    if (i !== current && !flight) goTo(i);
  });

  /* ---------- rail ---------- */
  var rail = $('#rail');
  var railBtns = stations.map(function (el, i) {
    var b = h('button', { type: 'button', 'aria-label': 'Station ' + (i + 1) + ': ' + titles[i], title: (i + 1) + '. ' + titles[i] }, h('i'));
    b.addEventListener('click', function () { goTo(i); b.blur(); });
    rail.appendChild(b); return b;
  });
  function markRail() { mapMark(); railBtns.forEach(function (b, i) { if (i === current) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }); }


  var onMap = false;
  function mapMark() {}

  var helpEl = $('#keys-help');
  function onStationChange() {}

  /* ---------- keyboard ---------- */
  var digitBuf = '', digitT = null;
  addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target, kb = t && t.matches && t.matches('button,[role=button],a,summary') && t.matches(':focus-visible');
    var k = e.key;
    if (k === 'ArrowRight' || k === 'PageDown' || k === 'ArrowDown') { e.preventDefault(); next(); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'ArrowUp') { e.preventDefault(); prev(); }
    else if (k === ' ' || k === 'Spacebar') { if (kb) return; e.preventDefault(); next(); }
    else if (k === 'Escape') { e.preventDefault(); toggleOverview(); }
    else if (k === 'Home') { e.preventDefault(); goTo(0); }
    else if (k === 'End') { e.preventDefault(); goTo(lastA()); }
    else if (k === 'l' || k === 'L') { e.preventDefault(); var ls = stations.indexOf(document.getElementById('s30')); if (ls >= 0) goTo(rects[current].rowB ? 3 : ls); }
    else if (/^[0-9]$/.test(k)) {
      if (t && t.tagName === 'INPUT' && t.type !== 'range') return;
      digitBuf += k; clearTimeout(digitT);
      var commit = function () { var n = parseInt(digitBuf, 10); digitBuf = ''; if (n >= 1 && n <= N) goTo(n - 1); };
      if (digitBuf.length >= 2 || parseInt(digitBuf, 10) > 1) commit(); else digitT = setTimeout(commit, 450);
    }
    else if (k === 'h' || k === 'H' || k === '?') { helpEl.hidden = !helpEl.hidden; }
  });
  // buttons clicked with the mouse should not keep the keyboard
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button');
    if (b && e.detail > 0) setTimeout(function () { try { b.blur(); } catch (x) {} }, 0);
  });

  /* ---------- station 4: discovery flow ---------- */
  safe(function () {
    var flow = $('#flow'); if (!flow) return;
    var nodes = [
      ['1', 'Org owner', 'one per org'],
      ['2', 'Read-only script', 'security agrees it first'],
      ['3', 'Central data', 'one place'],
      ['4', 'AI merge', 'merges, flags the odd'],
      ['5', 'Squad confirms', 'five minutes']
    ];
    nodes.forEach(function (n, i) {
      flow.appendChild(h('div', { class: 'node anim', style: '--d:' + (0.2 + i * 0.5) + 's' }, h('i', {}, n[0]), h('b', {}, n[1]), h('span', {}, n[2])));
      if (i < nodes.length - 1) {
        flow.appendChild(s('svg', { class: 'arrow', viewBox: '0 0 70 40', 'aria-hidden': 'true' },
          s('path', { d: 'M4,20 H62 M48,8 L62,20 L48,32', pathLength: '1', style: '--d:' + (0.55 + i * 0.5) + 's' })));
      }
    });
    flow.appendChild(h('div', { class: 'fallback anim', style: '--d:2.3s' }, 'Fallback: a technical survey'));
  }, 's4');

  /* ---------- station 5: the landscape quadrant ---------- */
  var QUAD = null;
  function buildQuadrant() {
    var root = $('#quad'); root.innerHTML = '';
    var st = { weights: JSON.parse(JSON.stringify(D.weights)), cap: 99, cohorts: false, mode: 'wave', split: new Set(D.split_cohorts || []), week: 0, activeWave: null, pinned: null, hover: null, timer: null };
    QUAD = st;
    var PX = 90, PY = 150, PW = 1050, PH = 740, X0 = 72, X1 = 1040, Y0 = 14, Y1 = 650;
    var Z = D.zones;
    function xOf(c) { return X0 + (c / 100) * (X1 - X0); }
    function yOf(c) { return Y0 + (5.8 - c) / 5.4 * (Y1 - Y0); }
    var svg = s('svg', { width: PW, height: PH, viewBox: '0 0 ' + PW + ' ' + PH, style: 'left:' + PX + 'px;top:' + PY + 'px', role: 'group', 'aria-label': 'Quadrant of ' + SQUADS.length + ' squads. Across: complexity from the visible rules. Up: criticality, 1 to 5. A table of the same values follows.' });
    root.appendChild(svg);
    var xl = xOf(Z.complexity_line), yl = yOf(Z.critical_from - 0.5);
    var zoneR = {
      1: { x: xl, y: yl, w: X1 - xl, h: Y1 - yl }, 2: { x: X0, y: yl, w: xl - X0, h: Y1 - yl },
      3: { x: X0, y: Y0, w: xl - X0, h: yl - Y0 }, 4: { x: xl, y: Y0, w: X1 - xl, h: yl - Y0 }
    };
    var zoneLab = { 1: ['1 · Hardest, safest', 'end', 'b'], 2: ['2 · Easy, low risk', 'start', 'b'], 3: ['3 · Easy, critical', 'start', 't'], 4: ['4 · Hard, critical', 'end', 't'] };
    var gZones = s('g'); svg.appendChild(gZones);
    var toggleZoneRef = function (z) { toggleZone(z); };
    [1, 2, 3, 4].forEach(function (z) {
      var r = zoneR[z], L = zoneLab[z], end = L[1] === 'end';
      var by = L[2] === 'b' ? r.y + r.h - 14 : r.y + 32, bx = end ? r.x + r.w - 32 : r.x + 32;
      var g = s('g', { role: 'button', tabindex: 0, 'aria-label': 'Zone ' + z + ': ' + L[0].slice(4) + '. Press to highlight.', style: 'cursor:pointer' },
        s('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: (z % 2 ? '#efeadc' : '#f8f5ee'), stroke: '#c9c2b1', 'stroke-width': 2 }),
        s('circle', { cx: bx, cy: by - 10, r: 22, fill: '#16212b' }),
        s('text', { x: bx, y: by, 'text-anchor': 'middle', 'font-size': 30, 'font-weight': 700, fill: '#fff' }, z),
        s('text', { x: end ? bx - 34 : bx + 34, y: by, 'text-anchor': end ? 'end' : 'start', 'font-size': 28, 'font-weight': 700, fill: '#46525e' }, L[0].slice(4)));
      g.addEventListener('click', function () { toggleZoneRef(z); });
      g.addEventListener('keydown', function (e) { if (e.key === 'Enter') toggleZoneRef(z); });
      gZones.appendChild(g);
    });
    var band = s('rect', { x: 0, y: 0, width: 0, height: 0, fill: '#0b6b6b', 'fill-opacity': 0.14, stroke: '#0b6b6b', 'stroke-width': 6, opacity: 0, style: reduce ? '' : 'transition:all .6s ease' });
    svg.appendChild(band);
    // axes
    for (var c = 1; c <= 5; c++) svg.appendChild(s('text', { x: X0 - 12, y: yOf(c) + 10, 'text-anchor': 'end', 'font-size': 28, fill: '#46525e' }, c));
    svg.appendChild(s('text', { transform: 'translate(14,' + (Y0 + (Y1 - Y0) / 2) + ') rotate(-90)', 'text-anchor': 'middle', 'font-size': 28, 'font-weight': 600, fill: '#16212b' }, 'Criticality (production impact) →'));
    svg.appendChild(s('text', { x: X0, y: Y1 + 36, 'font-size': 28, fill: '#46525e' }, 'Simple'));
    svg.appendChild(s('text', { x: X1, y: Y1 + 36, 'text-anchor': 'end', 'font-size': 28, fill: '#46525e' }, 'Complex'));
    svg.appendChild(s('text', { x: (X0 + X1) / 2, y: Y1 + 76, 'text-anchor': 'middle', 'font-size': 28, 'font-weight': 600, fill: '#16212b' }, 'Complexity, from the rules →'));
    var gBlob = s('g'), gLink = s('g'), gDots = s('g'), gLab = s('g'), gCoh = s('g');
    svg.appendChild(gBlob); svg.appendChild(gLink); svg.appendChild(gDots); svg.appendChild(gLab); svg.appendChild(gCoh);

    var n = SQUADS.length, R = clamp(24 * Math.sqrt(24 / n), 11, 24);
    var dots = {};
    function shapePath(g, r) {
      if (g === 'circle') return 'M' + (-r) + ',0 a' + r + ',' + r + ' 0 1,0 ' + (2 * r) + ',0 a' + r + ',' + r + ' 0 1,0 ' + (-2 * r) + ',0Z';
      if (g === 'square') { var a = r * 0.9; return 'M' + (-a) + ',' + (-a) + ' h' + (2 * a) + ' v' + (2 * a) + ' h' + (-2 * a) + 'Z'; }
      if (g === 'diamond') { var d = r * 1.3; return 'M0,' + (-d) + ' L' + d + ',0 L0,' + d + ' L' + (-d) + ',0Z'; }
      var t = r * 1.25; return 'M0,' + (-t) + ' L' + (t * 1.05) + ',' + (t * 0.8) + ' L' + (-t * 1.05) + ',' + (t * 0.8) + 'Z';
    }
    SQUADS.forEach(function (q) {
      var shape = 'circle';
      var path = s('path', { class: 'shape', d: shapePath(shape, R), stroke: '#16212b', 'stroke-width': 2.5 });
      var ring = s('circle', { r: R + 9, fill: 'none', stroke: '#16212b', 'stroke-width': 3, 'stroke-dasharray': '5 5', opacity: 0 });
      var glyph = s('text', { 'text-anchor': 'middle', 'font-size': Math.max(15, Math.min(28, R * 1.2)), 'font-weight': 700, dy: shape === 'triangle' ? 12 : 9, 'pointer-events': 'none' });
      var g = s('g', { class: 'dot', tabindex: 0, role: 'button', 'aria-label': q.squad, style: 'transition:opacity .4s' }, ring, path, glyph);
      g.addEventListener('mouseenter', function () { st.hover = q.squad; showCard(); });
      g.addEventListener('mouseleave', function () { st.hover = null; showCard(); });
      g.addEventListener('focus', function () { st.hover = q.squad; showCard(); });
      g.addEventListener('blur', function () { st.hover = null; showCard(); });
      g.addEventListener('click', function (e) { e.stopPropagation(); st.pinned = st.pinned === q.squad ? null : q.squad; showCard(); });
      g.addEventListener('keydown', function (e) { if ((e.key === 'Enter') && !e.ctrlKey) { e.preventDefault(); st.pinned = st.pinned === q.squad ? null : q.squad; showCard(); } });
      gDots.appendChild(g);
      var lab = s('text', { 'font-size': 28, 'font-weight': 700, fill: '#16212b', stroke: '#f6f3ec', 'stroke-width': 6, 'paint-order': 'stroke', 'pointer-events': 'none', opacity: 0 }, sn(q.squad));
      gLab.appendChild(lab);
      dots[q.squad] = { g: g, glyph: glyph, path: path, ring: ring, lab: lab, x: 0, y: 0, lastWave: null };
    });
    svg.addEventListener('click', function () { if (st.pinned) { st.pinned = null; showCard(); } });

    var card = h('div', { class: 'card-hover', hidden: true, role: 'status' });
    root.appendChild(card);
    var sr = h('div', { class: 'srtable', 'aria-label': 'Squads with scores and waves' });
    root.appendChild(sr);

    // right-hand panel
    var panel = h('div', { class: 'panel' });
    root.appendChild(panel);
    var ZNAME = { 1: 'Hardest, safest', 2: 'Easy, low risk', 3: 'Easy, critical', 4: 'Hard, critical' };
    var tabOrder = h('button', { type: 'button', class: 'btn', 'aria-pressed': 'true' }, 'Order of work');
    var tabRules = h('button', { type: 'button', class: 'btn', 'aria-pressed': 'false' }, 'Complexity rules');
    var viewOrder = h('div'), viewRules = h('div', { hidden: true });  // rules view kept in code, not shown
    panel.appendChild(viewOrder); panel.appendChild(viewRules);
    function showView(v) {
      viewOrder.hidden = v !== 'order'; viewRules.hidden = v !== 'rules';
      tabOrder.setAttribute('aria-pressed', v === 'order' ? 'true' : 'false'); tabRules.setAttribute('aria-pressed', v === 'rules' ? 'true' : 'false');
    }
    tabOrder.addEventListener('click', function () { showView('order'); });
    tabRules.addEventListener('click', function () { showView('rules'); });

    var zoneBtns = {};
    function toggleZone(z) { st.activeWave = st.activeWave === z ? null : z; render(); }
    [1, 2, 3, 4].forEach(function (z) {
      var cnt = h('span', { class: 'zc' });
      var b = h('button', { type: 'button', class: 'zbtn', 'aria-pressed': 'false' }, h('b', {}, z), h('span', { class: 'zl' }, ZNAME[z]), cnt);
      b.addEventListener('click', function () { toggleZone(z); });
      zoneBtns[z] = { b: b, cnt: cnt }; viewOrder.appendChild(b);
    });

    viewRules.appendChild(h('p', { class: 'hint' }, 'Each input as a share of the biggest squad, weighted. Move a weight: every dot re-plots.'));
    KEYS.forEach(function (k) {
      var id = 'w-' + k[0];
      var out = h('output', { for: id }, st.weights[k[0]]);
      var inp = h('input', { type: 'range', id: id, min: 0, max: 5, step: 1, value: st.weights[k[0]], 'aria-label': k[1] + ' weight' });
      inp.addEventListener('input', function () { st.weights[k[0]] = +inp.value; out.textContent = inp.value; render(); });
      viewRules.appendChild(h('div', { class: 'srow' }, h('label', { for: id }, k[1]), inp, out));
    });

    var bottom = h('div', { style: 'position:absolute;left:0;top:600px;width:660px' });
    panel.appendChild(bottom);
    var modeBtns = {};
    var row2 = h('div', { class: 'btns', style: 'margin-top:14px' });
    var resetBtn = h('button', { type: 'button', class: 'btn' }, 'Reset');
    resetBtn.addEventListener('click', function () { buildQuadrant(); buildPace(); });
    var cohBtn = h('button', { type: 'button', class: 'btn', 'aria-pressed': 'false' }, 'Cohorts');
    cohBtn.addEventListener('click', function () { st.cohorts = !st.cohorts; render(true); });
    row2.appendChild(resetBtn); row2.appendChild(cohBtn);
    bottom.appendChild(row2);

    var legend = h('div', { class: 'legend' });
    root.appendChild(legend);
    function stopPlay() {}

    var computeInfo = { waves: 4, waveInfo: [] };
    function layout() {
      // positions in px, then a light push-apart so dots stay readable
      var P = SQUADS.map(function (q) { return { q: q, x: xOf(q.cx), y: yOf(q.criticality), ox: xOf(q.cx), oy: yOf(q.criticality) }; });
      var gap = 2 * R + 3, maxMove = 2.2 * R;
      for (var it = 0; it < 60; it++) {
        for (var i = 0; i < P.length; i++) for (var j = i + 1; j < P.length; j++) {
          var a = P[i], b = P[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
          if (d < gap) {
            if (d < 0.01) { dx = 1; dy = 0.3 * (i - j); d = 1.05; }
            var push = (gap - d) / 2, ux = dx / d, uy = dy / d;
            a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
          }
        }
        P.forEach(function (p) {
          var mx = p.x - p.ox, my = p.y - p.oy, m = Math.hypot(mx, my);
          if (m > maxMove) { p.x = p.ox + mx / m * maxMove; p.y = p.oy + my / m * maxMove; }
          p.x = clamp(p.x, X0 + R, X1 - R); p.y = clamp(p.y, Y0 + R, Y1 - R);
        });
      }
      return P;
    }
    function hull(pts) {
      pts = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
      if (pts.length < 3) return pts;
      function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
      var lo = [], up = [], i;
      for (i = 0; i < pts.length; i++) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], pts[i]) <= 0) lo.pop(); lo.push(pts[i]); }
      for (i = pts.length - 1; i >= 0; i--) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], pts[i]) <= 0) up.pop(); up.push(pts[i]); }
      up.pop(); lo.pop(); return lo.concat(up);
    }

    function fillFor(q) {
      if (st.mode === 'group') { var c = GROUP_COL[q.group] || '#444'; return { fill: c, text: '#fff', glyph: q.group }; }
      if (st.mode === 'wave') {
        var W = Math.max(computeInfo.waves, 2), t = (q.wave - 1) / (W - 1), c2 = mix('#a9d6d0', '#0a3f40', t);
        return { fill: c2, text: textOn(c2), glyph: String(q.wave) };
      }
      return { fill: '#ccc', text: '#16212b', glyph: '' };
    }
    var posCache = {};
    function render(cohortChanged) {
      computeInfo = compute(st);
      var P = layout();
      P.forEach(function (p) { posCache[p.q.squad] = p; });
      var labelled = new Set(D.labelled || []);
      // dots
      SQUADS.forEach(function (q) {
        var d = dots[q.squad], p = posCache[q.squad], f = fillFor(q);
        d.g.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)';
        d.path.setAttribute('fill', f.fill);
        d.glyph.setAttribute('fill', f.text); d.glyph.textContent = f.glyph;
        d.g.style.opacity = (st.activeWave != null && q.wave !== st.activeWave) ? 0.2 : 1;
        d.ring.setAttribute('opacity', 0);
        d.g.setAttribute('aria-label', q.squad + ', group ' + q.group + ', complexity ' + pct(q.cx) + ', criticality ' + q.criticality + ', wave ' + q.wave + (q.dragged ? ' (moved by ' + q.dragger + ')' : ''));
        d.g.setAttribute('aria-pressed', st.pinned === q.squad ? 'true' : 'false');
        var show = labelled.has(q.squad) || st.pinned === q.squad;
        d.show = show;
        d.lab.setAttribute('opacity', show && !(st.activeWave != null && q.wave !== st.activeWave) ? 1 : (show ? 0.2 : 0));
        if (d.lastWave != null && d.lastWave !== q.wave && !reduce) {
          d.path.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.45)' }, { transform: 'scale(1)' }], { duration: 600, easing: 'ease-out' });
        }
        d.path.style.transformBox = 'fill-box'; d.path.style.transformOrigin = 'center';
        d.lastWave = q.wave;
      });
      // links
      gLink.innerHTML = '';
      if (st.cohorts) LINKS.forEach(function (l) {
        var a = posCache[l[0]], b = posCache[l[1]];
        gLink.appendChild(s('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: '#16212b', 'stroke-opacity': 0.45, 'stroke-width': 2.5 }));
      });
      // cohort outlines
      gBlob.innerHTML = ''; gCoh.innerHTML = ''; var cohLabels = [];
      if (st.cohorts) {
        var inks = [], papers = [];
        COHORTS.forEach(function (c) {
          var pts = c.members.map(function (m) { return [posCache[m].x, posCache[m].y]; });
          var hp = hull(pts);
          var dstr = hp.length === 1 ? 'M' + hp[0][0] + ',' + hp[0][1] + 'l0.01,0' : 'M' + hp.map(function (p) { return p[0] + ',' + p[1]; }).join(' L') + (hp.length > 2 ? 'Z' : '');
          inks.push(dstr); papers.push(dstr);
          var ctext = s('text', { 'font-size': 28, 'font-weight': 700, fill: '#064a4a', stroke: '#f6f3ec', 'stroke-width': 6, 'paint-order': 'stroke' }, 'C' + c.id + (c.split ? ' split' : ''));
          cohLabels.push({ el: ctext, text: 'C' + c.id + (c.split ? ' split' : ''), anchors: c.members });
          var t = s('g', { role: 'button', tabindex: 0, 'aria-pressed': c.split ? 'true' : 'false', 'aria-label': 'Cohort ' + c.id + ': ' + c.members.join(', ') + (c.split ? '. Split by leaders.' : '. Moves together.') + ' Press to ' + (c.split ? 'rejoin' : 'split') + '.', style: 'cursor:pointer' }, ctext);
          var toggle = function (e) { e.stopPropagation(); var any = c.members[0]; var has = c.split; c.members.forEach(function (m) { st.split.delete(m); }); if (!has) st.split.add(any); render(); };
          t.addEventListener('click', toggle);
          t.addEventListener('keydown', function (e) { if (e.key === 'Enter') toggle(e); });
          // C labels hidden for simplicity
        });
        if (false) inks.forEach(function (dd) { gBlob.appendChild(s('path', { d: dd, fill: '#0b6b6b', stroke: '#0b6b6b', 'stroke-width': 2 * R + 14, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', opacity: 0.55 })); });
        if (false) papers.forEach(function (dd) { gBlob.appendChild(s('path', { d: dd, fill: '#e3efec', stroke: '#e3efec', 'stroke-width': 2 * R + 6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' })); });
      }
      placeLabels(cohLabels);
      // band
      if (st.activeWave != null && computeInfo.waveInfo[st.activeWave]) {
        var zr = zoneR[computeInfo.waveInfo[st.activeWave].zone];
        band.setAttribute('x', zr.x); band.setAttribute('y', zr.y); band.setAttribute('width', zr.w); band.setAttribute('height', zr.h); band.setAttribute('opacity', 1);
      } else band.setAttribute('opacity', 0);
      // controls
      Object.keys(modeBtns).forEach(function (k) { modeBtns[k].setAttribute('aria-pressed', st.mode === k ? 'true' : 'false'); });
      cohBtn.setAttribute('aria-pressed', st.cohorts ? 'true' : 'false');
      cohBtn.textContent = 'Cohorts: ' + (st.cohorts ? 'on' : 'off');
      [1, 2, 3, 4].forEach(function (z) { var n = SQUADS.filter(function (q) { return q.wave === z; }).length; zoneBtns[z].cnt.textContent = n + ' squads'; zoneBtns[z].b.setAttribute('aria-pressed', st.activeWave === z ? 'true' : 'false'); });
      drawLegend(); drawCard(); drawSR();
    }

    // put each label where it overlaps the least: above, right, below or left of its dot
    function placeLabels(cohLabels) {
      var occupied = [];
      SQUADS.forEach(function (q) { var p = posCache[q.squad]; occupied.push([p.x - R - 3, p.y - R - 3, p.x + R + 3, p.y + R + 3, 8]); });
      [1, 2, 3, 4].forEach(function (z) { // keep clear of the zone names
        var r = zoneR[z], L = zoneLab[z], w = 340;
        var x0 = L[1] === 'end' ? r.x + r.w - 12 - w : r.x + 12, y0 = L[2] === 'b' ? r.y + r.h - 44 : r.y + 4;
        occupied.push([x0, y0, x0 + w, y0 + 40, 4]);
      });
      function area(a, b) { var w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), hh = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return w > 0 && hh > 0 ? w * hh : 0; }
      function put(el, text, centres, anchor) {
        var tw = text.length * 15 + 10, th = 30, best = null;
        centres.forEach(function (p) {
          [[p.x - tw / 2, p.y - R - 8 - th], [p.x + R + 8, p.y - th / 2], [p.x - tw / 2, p.y + R + 8], [p.x - R - 8 - tw, p.y - th / 2],
            [p.x + R * 0.4, p.y - R - 8 - th], [p.x - R * 0.4 - tw, p.y - R - 8 - th], [p.x + R * 0.4, p.y + R + 8], [p.x - R * 0.4 - tw, p.y + R + 8],
            [p.x + R + 8, p.y - th - 2], [p.x + R + 8, p.y + 2], [p.x - R - 8 - tw, p.y - th - 2], [p.x - R - 8 - tw, p.y + 2]].forEach(function (c, i) {
            var box = [c[0], c[1], c[0] + tw, c[1] + th], sc = i * 15;
            if (box[0] < X0 || box[2] > X1 || box[1] < Y0 || box[3] > Y1) sc += 1e5;
            occupied.forEach(function (o) { sc += area(box, o) * o[4]; });
            if (!best || sc < best.sc) best = { sc: sc, box: box };
          });
        });
        el.setAttribute('x', best.box[0]); el.setAttribute('y', best.box[3] - 7); el.setAttribute('text-anchor', 'start');
        occupied.push([best.box[0] - 4, best.box[1], best.box[2] + 4, best.box[3], 20]);
      }
      cohLabels.forEach(function (l) { put(l.el, l.text, l.anchors.map(function (n) { return posCache[n]; })); });
      var shown = SQUADS.filter(function (q) { return dots[q.squad].show; }).sort(function (a, b) { return (st.pinned === a.squad ? 1 : 0) - (st.pinned === b.squad ? 1 : 0); });
      shown.forEach(function (q) { put(dots[q.squad].lab, sn(q.squad), [posCache[q.squad]]); });
    }

    function drawLegend() {
      legend.innerHTML = '';
      var row = h('div', { class: 'row' });
      if (false) {
      } else if (st.mode === 'wave') {
        for (var w = 1; w <= computeInfo.waves; w++) {
          var cnt2 = SQUADS.filter(function (q) { return q.wave === w; }).length;
          var col = mix('#a9d6d0', '#0a3f40', (w - 1) / Math.max(computeInfo.waves - 1, 1));
          row.appendChild(h('span', { class: 'it' }, h('b', { style: 'display:inline-block;min-width:34px;height:34px;border-radius:50%;text-align:center;line-height:34px;background:' + col + ';color:' + textOn(col) }, w), cnt2 + (cnt2 === 1 ? ' squad' : ' squads')));
        }
      }
      legend.appendChild(row);
      if (st.cohorts) {
        legend.appendChild(h('div', { class: 'flag' }, 'Lines join squads that share repos. They move together, in the wave of the latest.'));
        var shown = 0;
        COHORTS.forEach(function (c) {
          if (c.dragLines && shown < 2) {
            shown++;
            legend.appendChild(h('div', { class: 'flag' }, h('b', {}, sn(c.dragLines.by)), ' drags ' + c.dragLines.moved.map(sn).join(', ') + ' to wave ' + (BYNAME[c.dragLines.moved[0]].wave) + '.'));
          }
        });
      } else {
      }
    }
    function showCard() { drawCard(); }
    function drawCard() {
      var name = st.pinned || st.hover;
      if (!name) { card.hidden = true; return; }
      var q = BYNAME[name], p = posCache[name]; if (!q || !p) { card.hidden = true; return; }
      card.hidden = false; card.innerHTML = '';
      card.classList.toggle('pinned', !!st.pinned);
      var coh = COHORT_OF[name];
      card.appendChild(h('div', {}, h('b', {}, q.squad), ' · ' + (GROUP_NAMES[q.group] || q.group) + (st.pinned === name ? '  (pinned)' : '')));
      card.appendChild(h('div', {}, 'Complexity ' + pct(q.cx) + ' · Criticality ' + q.criticality));
      card.appendChild(h('div', {}, 'Repos ' + q.repos + ' · Workflows ' + q.workflows + ' · Service accts ' + q.service_accounts));
      card.appendChild(h('div', {}, 'External ' + q.external_collaborators + ' · Shared ' + q.shared_repos + ' · Runners ' + q.self_hosted_runners + ' · Integrations ' + q.integrations));
      card.appendChild(h('div', { class: 'pin' }, (coh ? 'Cohort C' + coh.id + ' · ' : 'No cohort · ') + 'Wave ' + q.wave + (q.dragged ? ', dragged by ' + q.dragger : '')));
      var left = PX + p.x + R + 24, top = PY + p.y - 60;
      if (left + 600 > PX + PW) left = PX + p.x - R - 24 - 600;
      top = clamp(top, PY, PY + PH - 190);
      card.style.left = left + 'px'; card.style.top = top + 'px';
    }
    function drawSR() {
      sr.innerHTML = '';
      var ul = h('ul');
      orderedSquads().forEach(function (q) { ul.appendChild(h('li', {}, 'Wave ' + q.wave + ': ' + q.squad + ', group ' + q.group + ', complexity ' + pct(q.cx) + ', criticality ' + q.criticality + (COHORT_OF[q.squad] ? ', cohort ' + COHORT_OF[q.squad].id : ''))); });
      sr.appendChild(ul);
    }
    render();
  }

  /* ---------- station 6: hub and spokes ---------- */
  function buildHub() {
    var root = $('#hub'); root.innerHTML = '';
    var W = 1060, H = 640, cx = W / 2, cy = 330, rx = 340, ry = 245;
    var svg = s('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, style: 'position:absolute;left:90px;top:0;overflow:visible', role: 'img', 'aria-label': 'The enablement team in the middle, with four owners around it: delivery group leads, central identity, central GitHub team, and a named contact in each squad.' });
    var owners = [
      [['Delivery group', 'leads']], [['Central', 'identity']], [['Central', 'GitHub team']], [['A named contact', 'per squad']]
    ];
    var angles = [-90, 0, 90, 180];
    owners.forEach(function (o, i) {
      var a = angles[i] * Math.PI / 180, x = cx + rx * Math.cos(a), y = cy + ry * Math.sin(a), d = 0.4 + i * 0.5;
      var spoke = s('path', { d: 'M' + cx + ',' + cy + ' L' + x + ',' + y, stroke: '#16212b', 'stroke-width': 4, fill: 'none', pathLength: 1, class: 'spoke', style: '--d:' + (d - 0.2) + 's' });
      svg.appendChild(spoke);
    });
    owners.forEach(function (o, i) {
      var a = angles[i] * Math.PI / 180, x = cx + rx * Math.cos(a), y = cy + ry * Math.sin(a), d = 0.4 + i * 0.5;
      var g = s('g', { transform: 'translate(' + x + ',' + y + ')' },
        s('g', { class: 'anim', style: '--d:' + d + 's' },
          s('rect', { x: -160, y: -44, width: 320, height: 88, rx: 12, fill: '#f6f3ec', stroke: '#16212b', 'stroke-width': 3 }),
          s('text', { 'text-anchor': 'middle', y: -4, 'font-size': 30, 'font-weight': 700, fill: '#16212b' }, o[0][0]),
          s('text', { 'text-anchor': 'middle', y: 32, 'font-size': 30, 'font-weight': 700, fill: '#16212b' }, o[0][1])));
      svg.appendChild(g);
    });
    svg.appendChild(s('g', { transform: 'translate(' + cx + ',' + cy + ')' }, s('g', { class: 'anim', style: '--d:0s' },
      s('circle', { r: 128, fill: '#0b6b6b' }),
      s('text', { 'text-anchor': 'middle', y: -4, 'font-size': 40, 'font-weight': 700, fill: '#fff' }, 'Enablement'),
      s('text', { 'text-anchor': 'middle', y: 40, 'font-size': 40, 'font-weight': 700, fill: '#fff' }, 'team'))));
    root.appendChild(svg);
    var style = h('style', {}, '.spoke{stroke-dasharray:1;transition:stroke-dashoffset .6s ease var(--d,0s)}.js .station:not(.active) .spoke{stroke-dashoffset:1}@media print{.js .station:not(.active) .spoke{stroke-dashoffset:0!important}}');
    root.appendChild(style);
    var side = h('div', { class: 'side anim', style: '--d:2.6s' },
      h('h3', {}, 'Two ways to run it'),
      h('p', {}, h('b', {}, 'A. The team does it all. '), 'The enablement team does every migration. Squads give little time, but the team is large.'),
      h('p', { class: 'rec' }, h('b', {}, 'B. The team leads, squads do it. '), 'The team does the first few, writes detailed runbooks, then supports each squad as they do their own. ', h('span', { class: 'recl' }, 'Recommended.')));
    root.appendChild(side);
  }

  /* ---------- station 7: weekly report and decisions ---------- */
  function buildReport() {
    var root = $('#report'); root.innerHTML = '';
    var table = h('table', { class: 'rep' });
    table.appendChild(h('thead', {}, h('tr', {}, ['Squad', 'Stage', 'What the data says'].map(function (t) { return h('th', { scope: 'col' }, t); }))));
    var tb = h('tbody'); table.appendChild(tb);
    D.report.forEach(function (r, i) {
      var diff = !!r.differs;
      tb.appendChild(h('tr', { class: 'anim' + (diff ? ' differs' : ''), style: '--d:' + (0.2 + i * 0.12) + 's' },
        h('td', { class: 'name', title: r.squad }, sn(r.squad)),
        h('td', {}, r.stage),
        h('td', {}, diff ? h('span', { class: 'flagw' }, '\u26a0 ' + r.differs) : h('span', { class: 'okw' }, '\u2713 Matches'))));
    });
    root.appendChild(table);
    var lad = h('div', { class: 'ladder anim', style: '--d:1.4s' }, h('h3', {}, 'When it differs, a named leader decides'));
    D.ladder.forEach(function (rg, i) {
      lad.appendChild(h('div', { class: 'rung' }, h('b', {}, rg.who), h('small', {}, 'within ' + rg.days + ' working days')));
    });
    root.appendChild(lad);
  }

  /* ---------- station 10: three weeks ---------- */
  function buildWeeks() {
    var root = $('#weeks'); root.innerHTML = '';
    var cfg = D.weeks123, LW = 330, W = 1740, dayW = (W - LW) / 15;
    for (var wk = 0; wk < 3; wk++) {
      root.appendChild(h('div', { style: 'position:absolute;top:0;height:50px;left:' + (LW + wk * 5 * dayW) + 'px;width:' + (5 * dayW - 6) + 'px;border-bottom:4px solid #16212b;font:700 34px var(--sans);color:#064a4a' }, 'Week ' + (wk + 1)));
      for (var d = 0; d < 5; d++) root.appendChild(h('div', { style: 'position:absolute;top:56px;left:' + (LW + (wk * 5 + d) * dayW) + 'px;width:' + dayW + 'px;height:640px;border-left:2px solid ' + (d === 0 ? '#a89f88' : '#e3ddcd') }));
    }
    cfg.lanes.forEach(function (ln, i) {
      var y = 84 + i * 196;
      root.appendChild(h('div', { style: 'position:absolute;top:' + y + 'px;left:0;width:' + (LW - 20) + 'px;height:156px;display:flex;align-items:center;font:700 38px/1.1 var(--sans)' }, ln.lane));
      ln.items.forEach(function (it) {
        root.appendChild(h('div', { class: 'anim bar', style: '--d:' + (0.2 + it.from * 0.12) + 's;position:absolute;top:' + y + 'px;height:156px;left:' + (LW + (it.from - 1) * dayW + 3) + 'px;width:' + ((it.to - it.from + 1) * dayW - 8) + 'px;background:#0b6b6b;color:#fff;border-radius:10px;padding:10px 14px;font:600 34px/1.12 var(--sans);display:flex;align-items:center;transform-origin:left center' }, it.text));
      });
    });
    var dx = LW + cfg.decision.day * dayW;
    root.appendChild(h('div', { class: 'anim', style: '--d:2.4s;position:absolute;top:56px;left:' + (dx - 3) + 'px;height:640px;border-left:5px solid #b3261e' }));
    root.appendChild(h('div', { class: 'anim', style: '--d:2.6s;position:absolute;top:712px;right:0;display:flex;align-items:center;gap:16px;font:700 44px var(--sans);color:#16212b' },
      h('span', { style: 'display:inline-block;width:44px;height:44px;background:#b3261e;transform:rotate(45deg)' }), cfg.decision.text));
    root.appendChild(h('style', {}, '.js .station:not(.active) .bar.anim{transform:scaleX(0)}@media print{.js .station:not(.active) .bar.anim{transform:none!important}}'));
  }


  /* ---------- the programme timeline: one model, a live data bar, and eight scenes ---------- */
  var PROG = null, HUD = null;
  var SCENE_WEEK = [1.3, 2.0, 3.2, 5.0, 7.0, 8.9, 12.0, 15.0, 18.5];
  function weekAt(x) {
    var c = SCENES.map(function (i) { return rects[i].cx; });
    if (x <= c[0]) return SCENE_WEEK[0];
    for (var k = 0; k < c.length - 1; k++) if (x <= c[k + 1]) return SCENE_WEEK[k] + (SCENE_WEEK[k + 1] - SCENE_WEEK[k]) * (x - c[k]) / (c[k + 1] - c[k]);
    return SCENE_WEEK[c.length - 1];
  }
  function xAtWeek(w) {
    var c = SCENES.map(function (i) { return rects[i].cx; });
    if (w <= SCENE_WEEK[0]) return c[0];
    for (var k = 0; k < c.length - 1; k++) if (w <= SCENE_WEEK[k + 1]) return c[k] + (c[k + 1] - c[k]) * (w - SCENE_WEEK[k]) / (SCENE_WEEK[k + 1] - SCENE_WEEK[k]);
    return c[c.length - 1];
  }
  function buildProg() {
    var cfg = D.room;
    // order the squads as the agreed rules would (cohorts on), without disturbing the quadrant's own state
    var keep = SQUADS.map(function (q) { return [q.zone, q.rank, q.wave, q.cx, q.dragged, q.dragger]; });
    compute({ weights: JSON.parse(JSON.stringify(D.weights)), cap: 99, cohorts: true, split: new Set(D.split_cohorts || []) });
    var sch = makeSchedule('steady'), order = sch.order.slice();
    var pos = {}, zoneOf = {}, waveOf = {};
    SQUADS.forEach(function (q) { pos[q.squad] = { cx: q.cx, crit: q.criticality, zone: q.zone, wave: q.wave, dragged: q.dragged, dragger: q.dragger }; zoneOf[q.squad] = q.zone; waveOf[q.squad] = q.wave; });
    SQUADS.forEach(function (q, i) { q.zone = keep[i][0]; q.rank = keep[i][1]; q.wave = keep[i][2]; q.cx = keep[i][3]; q.dragged = keep[i][4]; q.dragger = keep[i][5]; });
    var cw = {}; order.forEach(function (q) { cw[q.squad] = sch.cw[q.squad]; });
    // the pilot: two easy, low-risk squads go first (week 4) to prove the path before the hardest-and-safest start
    var pilots = order.filter(function (q) { return zoneOf[q.squad] === 2 && !/Identity|Admin/.test(q.squad); }).sort(function (a, b) { return pos[a.squad].cx - pos[b.squad].cx; }).slice(0, 2);
    pilots.forEach(function (q) { cw[q.squad] = 4; });
    // spread the rest in a bell shape, easiest-first order kept: no empty weeks between 5 and 16
    (function () {
      var tgt = [1, 1, 2, 2, 3, 3, 3, 2, 2, 1, 2], wk = 5, left = tgt[0], ti = 0, pil = {};
      pilots.forEach(function (q) { pil[q.squad] = 1; });
      order.map(function (q, i) { return [q, i]; }).sort(function (x, y) { return zoneOf[x[0].squad] - zoneOf[y[0].squad] || x[1] - y[1]; }).forEach(function (pq) {
        var q = pq[0]; if (pil[q.squad]) return;
        while (left === 0 && ti < tgt.length - 1) { ti++; left = tgt[ti]; wk++; }
        cw[q.squad] = wk; left--;
      });
    })();
    // real programmes slip: six squads, building to a peak at week 11-12 and clearing by week 16, each told early and replanned
    var SLIPS = [[9, 2, 8], [10, 2, 9], [11, 2, 11], [13, 2, 13], [15, 1, 15]], slips = [], used = {};
    (pilots || []).forEach(function (q) { used[q.squad] = 1; });
    SLIPS.forEach(function (sp) { // [original cutover week, weeks later, week it comes to light]
      var cand = order.filter(function (o) { return !used[o.squad] && zoneOf[o.squad] >= 3 && !/Identity|Admin/.test(o.squad) && cw[o.squad] + sp[1] <= 16; }).sort(function (a, b) { return Math.abs(cw[a.squad] - sp[0]) - Math.abs(cw[b.squad] - sp[0]); });
      var q = cand[0]; if (!q) return;
      used[q.squad] = 1; slips.push({ squad: q.squad, due: sp[2], to: cw[q.squad] + sp[1] }); cw[q.squad] += sp[1];
    });
    var bad = BYNAME[slips[0].squad];
    var RET = sch.sc.retired_week, PREP = sch.sc.rehearse_weeks_before;
    function stat(name, w) { // 0 collected, 1 rehearsing, 2 cutover, 3 verified, 4 retired
      if (w < 3) return 0;
      if (w >= RET) return 4; var c = cw[name];
      if (w > c) return 3; if (w === c) return 2; if (w >= c - PREP) return 1; return 0;
    }
    PROG = { cfg: cfg, order: order, cw: cw, bad: bad, slips: slips, pilots: pilots.map(function (q) { return q.squad; }), stat: stat, pos: pos, zoneOf: zoneOf, waveOf: waveOf, sch: sch, hooks: [], fill: function (t) { return t.replace(/\{squad\}/g, sn(bad.squad)).replace(/\{s(\d)\}/g, function (m, k) { return slips[k - 1] ? sn(slips[k - 1].squad) : 'A squad'; }); }, slipNow: function (wk) { return slips.filter(function (x) { return wk >= x.due && wk <= x.to; }); } };
  }
  var WK2SC = [0, 1, 2, 3, 3, 4, 4, 5, 5, 5, 6, 6, 6, 6, 7, 7, 8, 8];
  function buildHud() {
    var cfg = PROG.cfg, root = $('#hud'); root.innerHTML = '';
    var ZN = { 1: 'Hardest, safest', 2: 'Easy, low risk', 3: 'Easy, critical', 4: 'Hard, critical' };
    var inner = h('div', { class: 'hin' }); root.appendChild(inner);
    var RX0 = 270, RW = 1560, CW = RW / cfg.weeks;
    var wkBig = h('div', { class: 'hwk' }, h('small', {}, 'Week'), h('b', {}, '1'));
    var cells = h('div', { class: 'hcells', style: 'left:' + RX0 + 'px;width:' + RW + 'px' });
    var cellEls = [];
    for (var w = 1; w <= cfg.weeks; w++) {
      (function (w) {
        var ph = cfg.phases.filter(function (p) { return w >= p.from && w <= p.to; })[0];
        var c = h('button', { type: 'button', class: 'hcl ph' + (cfg.phases.indexOf(ph) + 1) + (cfg.weekly[w - 1].mood === 'bad' ? ' wbad' : '') + (cfg.weekly[w - 1].send ? ' wsnd' : ''), tabindex: -1, 'aria-label': 'Go to week ' + w }, w);
        c.addEventListener('click', function () { var k = WK2SC[w - 1], tx = rects[SCENES[k]].cx; overview = false; HUD.ovr = { w: w, x: tx }; flyTo({ x: tx, y: rects[SCENES[0]].cy, k: fitStationK() }, 900, afterFree); });
        cells.appendChild(c); cellEls.push(c);
      })(w);
    }
    var phl = h('div', { class: 'hphs', style: 'left:' + RX0 + 'px;width:' + RW + 'px' });
    cfg.phases.forEach(function (p) { phl.appendChild(h('span', { style: 'left:' + ((p.from - 1) * CW) + 'px;width:' + ((p.to - p.from + 1) * CW) + 'px' }, p.name)); });
    var mark = h('div', { class: 'hmark', style: 'left:' + RX0 + 'px' });
    var line = h('div', { class: 'hline' });
    inner.appendChild(wkBig); inner.appendChild(cells); inner.appendChild(phl); inner.appendChild(mark); inner.appendChild(line);
    // the estate
    var band = h('div', { class: 'hband' }), dotEls = [];
    var zones = {}, TOT = (cfg.total_squads || 70), zn = {}, byZ = {1: [], 2: [], 3: [], 4: []};
    PROG.order.forEach(function (q) { byZ[PROG.zoneOf[q.squad]].push(q); });
    // scale the 24 sample squads to 70 dots (largest remainder), each dot standing in for one sample squad's state
    var raw = [1, 2, 3, 4].map(function (z) { return byZ[z].length * TOT / PROG.order.length; }), fl = raw.map(Math.floor), left = TOT - fl.reduce(function (a, b) { return a + b; }, 0);
    raw.map(function (r, i) { return [r - Math.floor(r), i]; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, left).forEach(function (p) { fl[p[1]]++; });
    [1, 2, 3, 4].forEach(function (z) {
      var n = fl[z - 1];
      var g = h('div', { class: 'hz', style: 'flex:' + n }, h('div', { class: 'hzt' }, h('b', {}, z), ' ' + ZN[z]), h('div', { class: 'hzd' }));
      band.appendChild(g); zones[z] = $('.hzd', g);
      for (var j = 0; j < n; j++) { var q = byZ[z][Math.min(byZ[z].length - 1, Math.floor(j * byZ[z].length / n))], d = h('i', { class: 'dt' }); dotEls.push({ el: d, name: q.squad, first: j === 0 || Math.floor((j - 1) * byZ[z].length / n) !== Math.floor(j * byZ[z].length / n) }); zones[z].appendChild(d); }
    });
    var cnt = h('div', { class: 'hcnt' }), cOld = h('b', {}), cNew = h('b', { class: 'nw' }), cSl = h('b', {});
    cnt.appendChild(h('div', {}, cOld, h('span', {}, 'to do'))); cnt.appendChild(h('div', { class: 'nw' }, cNew, h('span', {}, 'done'))); var slW = h('div', {}, cSl, h('span', {}, 'slipping')); cnt.appendChild(slW);
    cnt.appendChild(h('p', { class: 'hnote' }, '70 squads')); band.appendChild(cnt); inner.appendChild(band);
    HUD = { ovr: null, root: root, inner: inner, mark: mark, wkBig: $('b', wkBig), cells: cellEls, line: line, dots: dotEls, last: -1, RX0: RX0, RW: RW, cOld: cOld, cNew: cNew, cSl: cSl, slW: slW, vis: 0 };
  }
  function hudWeek(wk) {
    var cfg = PROG.cfg, cur = cfg.weekly[wk - 1];
    HUD.last = wk; HUD.wkBig.textContent = wk;
    HUD.cells.forEach(function (c, i) { c.classList.toggle('on', i + 1 === wk); c.classList.toggle('past', i + 1 < wk); });
    HUD.line.className = 'hline ' + cur.mood; HUD.line.textContent = PROG.fill(cur.head);
    var nNew = 0, nSlip = 0, act = {}, sn2 = PROG.slipNow(wk);
    sn2.forEach(function (x) { act[x.squad] = 1; });
    HUD.dots.forEach(function (o) {
      var s2 = PROG.stat(o.name, wk), badNow = !!act[o.name];
      o.el.className = 'dt s' + (badNow ? 1 : s2) + (wk < 3 ? ' pre' : '') + (badNow ? ' warn' : '');
      if (badNow) nSlip++; else if (s2 >= 3) nNew++;
    });
    HUD.snap = { nNew: nNew, nSlip: nSlip, old: HUD.dots.length - nNew - nSlip, slips: sn2.map(function (x) { return sn(x.squad); }) };
    HUD.cOld.textContent = HUD.snap.old; HUD.cNew.textContent = nNew; HUD.cSl.textContent = nSlip; HUD.slW.className = nSlip ? 'sl' : '';
    PROG.hooks.forEach(function (fn) { fn(wk); });
  }
  function hudTick() {
    if (!HUD || !PROG) return;
    var c0 = rects[SCENES[0]].cx, c1 = rects[SCENES[SCENES.length - 1]].cx;
    var fk = fitStationK(), kOk = cam.k > fk * 0.78 && cam.k < fk * 1.4;
    var onRow = Math.abs(cam.y - rects[SCENES[0]].cy) < SH * 0.55;
    var edge = Math.max(c0 - cam.x, cam.x - c1, 0);
    var alpha = (kOk && onRow) ? clamp(1 - edge / (SW * 0.55), 0, 1) : 0;
    if (Math.abs(alpha - HUD.vis) > 0.001) { HUD.vis = alpha; HUD.root.style.opacity = alpha; HUD.root.style.visibility = alpha > 0.02 ? 'visible' : 'hidden'; }
    HUD.inner.style.transform = 'translate(-50%,-50%) scale(' + fk + ')';
    var t = weekAt(cam.x), wk = clamp(Math.floor(t), 1, 18);
    if (HUD.ovr) { if (Math.abs(cam.x - HUD.ovr.x) < 30 && Math.abs(cam.y - rects[SCENES[0]].cy) < 60) { wk = HUD.ovr.w; t = wk + 0.5; } else if (!flight) HUD.ovr = null; }
    HUD.mark.style.left = (HUD.RX0 + (clamp(t, 1, 19) - 1) / PROG.cfg.weeks * HUD.RW) + 'px';
    if (wk !== HUD.last) hudWeek(wk);
    SCENES.forEach(function (si) { var p = (cam.x - rects[si].cx) / SW; if (Math.abs(p) < 1.6) stations[si].style.setProperty('--p', p.toFixed(3)); });
  }

  /* ---------- backup: the landscape once the scripts have run (illustrative) ---------- */
  function buildLandscape() {
    var c = $('#s30-c'); if (!c) return; c.innerHTML = '';
    var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    c.appendChild(h('p', { class: 'scs' }, 'What comes back before anyone confirms it. Each dot is about four repos.'));
    var W = 1180, H = 600;
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, class: 'ls-svg', role: 'img', 'aria-label': 'Orgs as bubbles of repos. Most match. Some are flagged for a check. A few have no owner.' });
    var ORGS = [
      ['Submissions', 150, 150, 92, 46], ['Usage', 380, 110, 70, 26], ['Discovery', 560, 170, 86, 40], ['Entitlements', 800, 120, 78, 34], ['Reader', 1020, 175, 84, 38],
      ['Data Feeds', 230, 390, 96, 50], ['Accessibility', 470, 430, 66, 22], ['Identity', 690, 400, 80, 36], ['Content API', 930, 430, 88, 42], ['Search', 1070, 330, 40, 10]
    ];
    var links = [], tallies = { dots: 0, flag: 0, none: 0 }, delay = 0.3, PA = [];
    ORGS.forEach(function (o, oi) {
      var g = s('g', { class: 'ls-org anim', style: '--d:' + (0.2 + oi * 0.18) + 's' });
      g.appendChild(s('circle', { cx: o[1], cy: o[2], r: o[3], class: 'ls-bub' }));
      for (var i = 0; i < o[4]; i++) {
        var rr = 9.5 * Math.sqrt(i + 0.6), an = i * 2.39996 + oi, x = o[1] + rr * Math.cos(an), y = o[2] + rr * Math.sin(an), f = rnd();
        var cls = f < 0.07 ? 'ls-d none' : (f < 0.24 ? 'ls-d flag' : 'ls-d ok');
        tallies.dots++; if (f < 0.07) tallies.none++; else if (f < 0.24) tallies.flag++;
        g.appendChild(s('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 4.6, class: cls, style: '--t:' + (1.6 + rnd() * 1.4).toFixed(2) + 's' }));
      }
      g.appendChild(s('text', { x: o[1], y: o[2] + o[3] + 28, 'text-anchor': 'middle', class: 'ls-lbl' }, o[0]));
      svg.appendChild(g);
    });
    // personal accounts: small squares outside the bubbles, each tied to an org
    [[0, 200, 3], [0, 250, 3], [1, 330, 2], [2, 250, 3], [3, 330, 2], [4, 345, 3], [5, 160, 3], [5, 215, 2], [6, 210, 2], [7, 320, 3], [8, 255, 3], [9, 320, 2]].forEach(function (p, i) {
      var o = ORGS[p[0]], an = p[1] * Math.PI / 180, d = o[3] + 30;
      for (var k = 0; k < p[2]; k++) {
        var a2 = an + (k - (p[2] - 1) / 2) * 0.28, px = o[1] + d * Math.cos(a2), py = o[2] + d * Math.sin(a2);
        svg.insertBefore(s('line', { x1: px.toFixed(1), y1: py.toFixed(1), x2: o[1] + o[3] * Math.cos(a2), y2: o[2] + o[3] * Math.sin(a2), class: 'ls-ln anim', style: '--d:' + (2.2 + i * 0.08) + 's' }), svg.firstChild);
        svg.appendChild(s('rect', { x: px - 6, y: py - 6, width: 12, height: 12, rx: 2, class: 'ls-p anim', style: '--d:' + (2.0 + i * 0.08) + 's' }));
      }
    });
    c.appendChild(svg);
    var side = h('div', { class: 'ls-side' });
    side.appendChild(h('p', { class: 'scl anim', style: '--d:.3s' }, 'What the scripts find'));
    [['10', 'orgs'], ['1,380', 'repos'], ['3,100', 'identities'], ['180', 'service accounts and tokens']].forEach(function (t, i) {
      side.appendChild(h('div', { class: 'ls-num anim', style: '--d:' + (0.5 + i * 0.2) + 's' }, h('b', {}, t[0]), h('span', {}, t[1])));
    });
    side.appendChild(h('p', { class: 'scl anim', style: '--d:2.2s' }, 'What the reconciliation flags'));
    var key = h('ul', { class: 'ls-key' });
    [['ok', 'Matches the squad\u2019s own picture'], ['flag', 'Needs a quick check'], ['none', 'No owner found']].forEach(function (t, i) {
      key.appendChild(h('li', { class: 'anim', style: '--d:' + (2.4 + i * 0.2) + 's' }, h('i', { class: t[0] }), t[1]));
    });
    side.appendChild(key);
    side.appendChild(h('p', { class: 'cap anim', style: '--d:3.1s' }, 'Squares are personal accounts, tied to the org they work in. Illustrative.'));
    c.appendChild(side);
  }

  function buildScenes() {
    var D2 = D, W0 = 1740;
    function sc(id) { var el = $('#' + id + '-c'); el.innerHTML = ''; return el; }
    function wm(id, t) { var sec = document.getElementById(id); $$('.wm', sec).forEach(function (n) { n.remove(); }); sec.insertBefore(h('div', { class: 'wm', 'aria-hidden': 'true' }, t), sec.firstChild); }
    function sub(t) { return h('p', { class: 'scs' }, t); }
    function bars(n) { return h('span', { class: 'meter', 'data-n': n }, h('i'), h('i'), h('i'), h('i')); }
    function spark(vals, bad) {
      var w = 300, hh = 90, lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), pad = 8;
      var X = function (i) { return pad + i * (w - 2 * pad) / (vals.length - 1); }, Y = function (v) { return hh - pad - (v - lo) / (hi - lo || 1) * (hh - 2 * pad); };
      var base = vals.slice(0, vals.length - 2).reduce(function (x, y) { return x + y; }, 0) / (vals.length - 2);
      return s('svg', { viewBox: '0 0 ' + w + ' ' + hh, class: 'spk', 'aria-hidden': 'true', preserveAspectRatio: 'none' },
        s('line', { x1: 0, x2: w, y1: Y(base), y2: Y(base), stroke: '#46525e', 'stroke-width': 2, 'stroke-dasharray': '6 5' }),
        s('polyline', { points: vals.map(function (v, k) { return X(k) + ',' + Y(v); }).join(' '), fill: 'none', stroke: bad ? '#a85d00' : '#0b6b6b', 'stroke-width': 5, 'stroke-linejoin': 'round' }),
        s('circle', { cx: X(vals.length - 1), cy: Y(vals[vals.length - 1]), r: 7, fill: bad ? '#a85d00' : '#0b6b6b' }));
    }

    /* 0. What we assume */
    (function () {
      var c = sc('s20'); wm('s20', '1');
      var left = h('div', { class: 'sleft wide' });
      left.appendChild(h('p', { class: 'scl' }, 'What we assume'));
      ['On GitHub.com, personal accounts, several orgs grown team by team.', 'Target: a new, company-controlled enterprise with managed accounts.', 'A consolidation as much as a migration: one identity source.', 'Central identity and the GitHub team are the critical path.', 'Pipelines, runners and the route to production stay as they are.'].forEach(function (t, i) {
        left.appendChild(h('div', { class: 'tick anim', style: '--d:' + (0.2 + i * 0.3) + 's' }, h('i', {}, '\u2713'), h('div', {}, h('b', {}, t))));
      });
      c.appendChild(left);
      var right = h('div', { class: 'sright' });
      right.appendChild(h('p', { class: 'scl anim', style: '--d:1.8s' }, 'What week one confirms'));
      ['The exact starting setup.', 'Who owns each org and repo.', 'Availability from central identity and the GitHub team.'].forEach(function (t, i) {
        right.appendChild(h('div', { class: 'tick anim', style: '--d:' + (2.1 + i * 0.35) + 's' }, h('i', {}, i + 1), h('div', {}, h('b', {}, t))));
      });
            c.appendChild(right);
    })();

    /* 1. Map the landscape */
    (function () {
      var c = sc('s21'); wm('s21', '2');
      c.appendChild(sub('Discover first. Confirm second.'));
      var flow = h('div', { class: 'flow' });
      [['1', 'Org owner', 'one per org'], ['2', 'Read-only script', 'security agrees it first'], ['3', 'Central data', 'one place'], ['4', 'Automated reconciliation', 'consolidated data'], ['5', 'Squad confirms', 'a quick check']].forEach(function (n, i, arr) {
        flow.appendChild(h('div', { class: 'node anim', style: '--d:' + (0.2 + i * 0.4) + 's' }, h('i', {}, n[0]), h('b', {}, n[1]), h('span', {}, n[2])));
        if (i < arr.length - 1) flow.appendChild(s('svg', { class: 'arrow', viewBox: '0 0 70 40', 'aria-hidden': 'true' }, s('path', { d: 'M4,20 H62 M48,8 L62,20 L48,32', pathLength: '1', style: '--d:' + (0.45 + i * 0.4) + 's' })));
      });
      c.appendChild(flow);
      c.appendChild(h('p', { class: 'scl anim', style: '--d:2s' }, 'What moves'));
      var four = h('div', { class: 'four' });
      [['Identities', 'Who each person is, and how they sign in.'], ['Orgs and repos', 'The code and its history.'], ['Everything attached', 'Workflows, secrets, apps, tokens.'], ['The exceptions', 'Service accounts, external collaborators.']].forEach(function (t, i) {
        four.appendChild(h('div', { class: 'tile anim', style: '--d:' + (2.2 + i * 0.15) + 's' }, h('h3', {}, t[0]), h('p', {}, t[1])));
      });
      c.appendChild(four);
    })();

    /* 2. Agree the order: the landscape on a page */
    (function () {
      var c = sc('s22'); wm('s22', '3');
      var QW = 1040, QH = 620, PL = 70, PT = 20, PR = QW - 20, PB = 530, MX = (PL + PR) / 2, MY = (PT + PB) / 2;
      var svg = s('svg', { viewBox: '0 0 ' + QW + ' ' + QH, width: QW, height: QH, class: 'anim', style: '--d:.1s;position:absolute;left:0;top:0', role: 'group', 'aria-label': 'The squads plotted by complexity and criticality in four equal zones. A sample of 24 of the 70 squads.' });
      var Z = D2.zones, LB = Z.critical_from - 0.5, LN = Z.complexity_line;
      var xOf = function (cx) { var f = cx <= LN ? 0.5 * cx / LN : 0.5 + 0.5 * (cx - LN) / (100 - LN); return PL + f * (PR - PL); };
      var yOf = function (cr) { var f = cr >= LB ? 0.5 * (5.2 - cr) / (5.2 - LB) : 0.5 + 0.5 * (LB - cr) / (LB - 0.8); return PT + f * (PB - PT); };
      var QZ = { 3: [PL, PT, MX, MY], 4: [MX, PT, PR, MY], 2: [PL, MY, MX, PB], 1: [MX, MY, PR, PB] };
      var QL = { 1: 'Hardest, safest', 2: 'Easy, low risk', 3: 'Easy, critical', 4: 'Hard, critical' };
      var zoneG = {}, dotG = {}, active = 0, lineEls = [];
      var qg = s('g', {}); svg.appendChild(qg);
      [3, 4, 2, 1].forEach(function (z) {
        var r = QZ[z], g = s('g', { class: 'qz', tabindex: 0, role: 'button', 'aria-pressed': 'false', 'aria-label': 'Zone ' + z + ': ' + QL[z] });
        g.appendChild(s('rect', { x: r[0], y: r[1], width: r[2] - r[0], height: r[3] - r[1], fill: (z === 3 || z === 1) ? '#ece6d6' : '#f6f3ec', stroke: '#c9c2b1', 'stroke-width': 2 }));
        var bx = (z === 3 || z === 2) ? r[0] + 32 : r[2] - 32, by = r[1] + 32;
        g.appendChild(s('circle', { cx: bx, cy: by, r: 20, fill: '#16212b' }));
        g.appendChild(s('text', { x: bx, y: by + 8, 'text-anchor': 'middle', 'font-size': 24, 'font-weight': 700, fill: '#fff' }, String(z)));
        var tx = (z === 3 || z === 2) ? bx + 30 : bx - 30;
        g.appendChild(s('text', { x: tx, y: by + 8, 'text-anchor': (z === 3 || z === 2) ? 'start' : 'end', 'font-size': 22, 'font-weight': 600, fill: '#46525e' }, QL[z]));
        function pick() { active = active === z ? 0 : z; refresh(); }
        g.addEventListener('click', pick);
        g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pick(); } });
        zoneG[z] = g; qg.appendChild(g);
      });
      // axes
      var AX = '#46525e';
      svg.appendChild(s('path', { d: 'M' + PL + ',552 H' + (PR - 6) + ' M' + (PR - 22) + ',542 L' + (PR - 4) + ',552 L' + (PR - 22) + ',562', fill: 'none', stroke: AX, 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      svg.appendChild(s('text', { x: PL, y: 596, 'font-size': 24, fill: AX }, 'Simple'));
      svg.appendChild(s('text', { x: MX, y: 596, 'font-size': 26, 'font-weight': 700, fill: '#16212b', 'text-anchor': 'middle' }, 'Complexity'));
      svg.appendChild(s('text', { x: PR, y: 596, 'font-size': 24, fill: AX, 'text-anchor': 'end' }, 'Complex'));
      svg.appendChild(s('path', { d: 'M44,' + PB + ' V' + (PT + 6) + ' M34,' + (PT + 22) + ' L44,' + (PT + 4) + ' L54,' + (PT + 22), fill: 'none', stroke: AX, 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      [['Low', PB - 4, 'start'], ['Criticality', MY, 'middle'], ['High', PT + 4, 'end']].forEach(function (t) {
        svg.appendChild(s('text', { x: 0, y: 0, transform: 'translate(20,' + t[1] + ') rotate(-90)', 'font-size': t[0] === 'Criticality' ? 26 : 24, 'font-weight': t[0] === 'Criticality' ? 700 : 400, fill: t[0] === 'Criticality' ? '#16212b' : AX, 'text-anchor': t[2] }, t[0]));
      });
      var pts = D2.squads.map(function (q) { var p = PROG.pos[q.squad]; return { n: q.squad, z: PROG.zoneOf[q.squad], x: xOf(p.cx) + (D2.squads.indexOf(q) % 5) * 0.7, y: yOf(p.crit) + (D2.squads.indexOf(q) % 3) * 0.7 }; });
      function clampP(p) { var r = QZ[p.z]; p.x = clamp(p.x, r[0] + 26, r[2] - 26); p.y = clamp(p.y, r[1] + 70, r[3] - 26); }
      pts.forEach(clampP);
      for (var it = 0; it < 200; it++) { for (var u = 0; u < pts.length; u++) for (var v = u + 1; v < pts.length; v++) {
        var dx = pts[v].x - pts[u].x, dy = pts[v].y - pts[u].y, d = Math.hypot(dx, dy); if (d < 1) { dx = 1; dy = 0.3; d = Math.hypot(dx, dy); }
        if (d < 74) { var m = (74 - d) / 2; pts[u].x -= dx / d * m; pts[u].y -= dy / d * m; pts[v].x += dx / d * m; pts[v].y += dy / d * m; }
      } pts.forEach(clampP); }
      var P = {}; pts.forEach(function (p) { P[p.n] = p; });
      LINKS.forEach(function (l) { var p1 = P[l[0]], p2 = P[l[1]]; if (p1 && p2) { var ln = s('line', { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, stroke: '#16212b', 'stroke-opacity': 0.35, 'stroke-width': 3, 'pointer-events': 'none' }); ln._z = [p1.z, p2.z]; lineEls.push(ln); svg.appendChild(ln); } });
      var zc = { 1: '#0a3f40', 2: '#a9d6d0', 3: '#5aa7a0', 4: '#0b6b6b' };
      pts.forEach(function (p) {
        var col = zc[p.z], g = s('g', { 'pointer-events': 'none' });
        g.appendChild(s('circle', { cx: p.x, cy: p.y, r: 21, fill: col, stroke: '#16212b', 'stroke-width': 2 }));
        if (PROG.pilots.indexOf(p.n) >= 0) g.appendChild(s('circle', { cx: p.x, cy: p.y, r: 29, fill: 'none', stroke: '#a85d00', 'stroke-width': 4, 'stroke-dasharray': '6 5' }));
        g.appendChild(s('text', { x: p.x, y: p.y + 8, 'text-anchor': 'middle', 'font-size': 22, 'font-weight': 700, fill: textOn(col) }, PROG.pilots.indexOf(p.n) >= 0 ? '0' : String(p.z)));
        dotG[p.n] = g; svg.appendChild(g);
      });
      var pp = PROG.pilots.map(function (n) { return P[n]; }).filter(Boolean);
      if (pp.length) svg.appendChild(s('text', { x: Math.max.apply(null, pp.map(function (p) { return p.x; })) + 40, y: pp[0].y + 8, 'font-size': 24, 'font-weight': 700, fill: '#a85d00', stroke: '#f6f3ec', 'stroke-width': 6, 'paint-order': 'stroke', 'pointer-events': 'none' }, 'Pilots'));
      function refresh() {
        [1, 2, 3, 4].forEach(function (z) { zoneG[z].setAttribute('aria-pressed', active === z ? 'true' : 'false'); zoneG[z].firstChild.setAttribute('fill', active === z ? '#d5e8e5' : ((z === 3 || z === 1) ? '#ece6d6' : '#f6f3ec')); });
        pts.forEach(function (p) { dotG[p.n].style.opacity = (!active || p.z === active) ? 1 : 0.2; });
        lineEls.forEach(function (ln) { ln.style.opacity = (!active || (ln._z[0] === active && ln._z[1] === active)) ? 1 : 0.1; });
      }
      PROG.hooks.push(function (wk) { if (wk === 1 && active) { active = 0; refresh(); } });
      c.appendChild(svg);
      var side = h('div', { class: 'sside' });
      side.appendChild(h('p', { class: 'scl anim', style: '--d:.5s' }, 'Leaders agree three things'));
      [['The rules', 'What counts as complex, and what counts as critical.'], ['The order', 'Two easy squads first, to prove the path. Then zones 1, 2, 3 and 4.'], ['The capacity', 'A time commitment from each squad, agreed up front.']].forEach(function (t, i) {
        side.appendChild(h('div', { class: 'tick anim', style: '--d:' + (0.8 + i * 0.35) + 's' }, h('i', {}, '\u2713'), h('div', {}, h('b', {}, t[0]), h('span', {}, t[1]))));
      });
      c.appendChild(side);
      c.appendChild(h('p', { class: 'dep anim', style: '--d:1s;position:absolute;right:0;top:-56px;margin:0' }, 'A sample: 24 of the 70 squads.'));
    })();

    /* 3. The first moves */
    (function () {
      var c = sc('s23'); wm('s23', '4');
      var left = h('div', { class: 'sleft' });
      left.appendChild(h('p', { class: 'scl' }, 'Cutover, in four lines'));
      var ol = h('ol', { class: 'fl4' });
      ['Prepare everything beforehand.', 'Rehearse it.', 'Freeze, briefly.', 'Verify. Then make the old repo read-only.'].forEach(function (t, i) { ol.appendChild(h('li', { class: 'anim', style: '--d:' + (0.2 + i * 0.4) + 's' }, h('b', {}, i + 1), h('span', {}, t))); });
      left.appendChild(ol); c.appendChild(left);
      var right = h('div', { class: 'sright' });
      right.appendChild(h('p', { class: 'scl' }, 'What I need in place'));
      [['The enablement team', 'Runs the first two, easy squads. Learns the traps.'], ['Central identity and the GitHub team', 'Named people, with availability.'], ['A named contact in each squad', 'Signs off their own move.']].forEach(function (t, i) { right.appendChild(h('div', { class: 'tick anim', style: '--d:' + (1.8 + i * 0.35) + 's' }, h('i', {}, '\u25cf'), h('div', {}, h('b', {}, t[0]), h('span', {}, t[1])))); });
      c.appendChild(right);
      c.appendChild(h('div', { class: 'env anim', style: '--d:3s' }, h('small', {}, 'Weekly update \u00b7 to every squad'), h('b', {}, 'The first two are across.'), h('span', {}, 'What we learned. What is next.')));
    })();

    /* 4. Squads take over: pace */
    (function () {
      var c = sc('s24'); wm('s24', '6');
      var left = h('div', { class: 'sleft' });
      left.appendChild(h('p', { class: 'scl' }, 'The team leads. Squads do it.'));
      [['Detailed runbooks', 'Written from the first moves.'], ['Support beside every squad', 'We are there, they drive.'], ['Feedback from every squad', 'What worked, and what to fix in the runbook and the plan.']].forEach(function (t, i) { left.appendChild(h('div', { class: 'tick anim', style: '--d:' + (0.3 + i * 0.35) + 's' }, h('i', {}, '\u2713'), h('div', {}, h('b', {}, t[0]), h('span', {}, t[1])))); });
      c.appendChild(left);
      var CWK = 16, cnt = []; for (var w = 1; w <= CWK; w++) cnt[w] = HUD.dots.filter(function (o) { return PROG.cw[o.name] === w; }).length;
      var mx = Math.max.apply(null, cnt.slice(1)), BW = 800, BH = 420, bw = (BW - 40) / CWK;
      var svg = s('svg', { viewBox: '0 0 ' + BW + ' ' + (BH + 60), class: 'bars anim', style: '--d:.5s;position:absolute;right:0;top:0', width: BW, height: BH + 60, role: 'img', 'aria-label': 'Squads across per week' });
      var rects2 = [];
      for (var w2 = 1; w2 <= CWK; w2++) {
        var bh = cnt[w2] / mx * (BH - 40);
        var r2 = s('rect', { x: 20 + (w2 - 1) * bw + 4, y: BH - bh, width: bw - 8, height: Math.max(bh, 0), rx: 4, class: 'bar0' });
        svg.appendChild(r2); rects2.push(r2);
        if (cnt[w2]) svg.appendChild(s('text', { x: 20 + (w2 - 1) * bw + bw / 2, y: BH - bh - 8, 'text-anchor': 'middle', 'font-size': 24, 'font-weight': 700, fill: '#16212b' }, String(cnt[w2])));
        svg.appendChild(s('text', { x: 20 + (w2 - 1) * bw + bw / 2, y: BH + 32, 'text-anchor': 'middle', 'font-size': 22, fill: '#46525e' }, String(w2)));
      }
      svg.appendChild(s('line', { x1: 20, x2: BW - 20, y1: BH, y2: BH, stroke: '#16212b', 'stroke-width': 3 }));
      c.appendChild(svg);
      c.appendChild(h('p', { class: 'cap', style: 'position:absolute;right:0;top:' + (BH + 70) + 'px;width:' + BW + 'px;text-align:center' }, 'Squads across each week. All 70 shown.'));
      PROG.hooks.push(function (wk) { rects2.forEach(function (r3, k) { r3.setAttribute('class', (k + 1) < wk ? 'bar1' : 'bar0'); }); });
    })();

    /* 5. Not to plan */
    (function () {
      var c = sc('s25'); wm('s25', '8');
      var table = h('table', { class: 'rep sm' });
      table.appendChild(h('thead', {}, h('tr', {}, ['Squad', 'Stage', 'What the data says'].map(function (t) { return h('th', { scope: 'col' }, t); }))));
      var tb = h('tbody'); table.appendChild(tb);
      D2.report.slice(0, 6).forEach(function (r4, i) {
        var diff = !!r4.differs;
        tb.appendChild(h('tr', { class: 'anim' + (diff ? ' differs' : ''), style: '--d:' + (0.2 + i * 0.12) + 's' }, h('td', { class: 'name' }, sn(i === 0 ? PROG.bad.squad : r4.squad)), h('td', {}, r4.stage), h('td', {}, diff ? h('span', { class: 'flagw' }, '\u26a0 ' + r4.differs) : h('span', { class: 'okw' }, '\u2713 Matches'))));
      });
      var left = h('div', { class: 'sleft wide w5' }); left.appendChild(table);
      left.appendChild(h('p', { class: 'dep anim', style: '--d:1.6s' }, h('b', {}, 'When the data differs:'), ' the options go to the named leader, early, with a date.')); c.appendChild(left);
      var right = h('div', { class: 'sright' });
      var ds = D2.delivery.squads[2];
      right.appendChild(h('div', { class: 'safety bigsafe anim', style: '--d:1.2s' }, h('p', { class: 'scl' }, 'The safety net'), h('p', { class: 'cap' }, 'Live delivery data: deploys and lead time, week by week.'), h('div', { class: 'sk' }, h('div', {}, h('span', {}, 'Deploys'), spark(ds.deploys, true)), h('div', {}, h('span', {}, 'Lead time'), spark(ds.lead_days, true)))));
      c.appendChild(right);
    })();

    /* 6. A steady rhythm: what each audience hears, live for the week on screen */
    (function () {
      var c = sc('s26'); wm('s26', '11');
      c.appendChild(sub('Communication: the same data, a different zoom for each audience.'));
      var grid = h('div', { class: 'msgs' }), M = [];
      [['Squads', 'Weekly'], ['Group leaders', 'Weekly'], ['Central teams', 'Weekly'], ['Senior leaders', 'Fortnightly']].forEach(function (a2, i) {
        var subj = h('b', { class: 'ms' }), body = h('span', { class: 'mb' });
        grid.appendChild(h('div', { class: 'msg anim', style: '--d:' + (0.2 + i * 0.3) + 's' }, h('div', { class: 'mh' }, h('b', {}, a2[0]), h('em', {}, a2[1])), subj, body));
        M.push([subj, body]);
      });
      c.appendChild(grid);
      PROG.hooks.push(function (wk) {
        var sn1 = HUD.snap || { nNew: 0, nSlip: 0, slips: [] }, nxt = PROG.order.filter(function (q) { return PROG.cw[q.squad] > wk; })[0], soon = PROG.order.filter(function (q) { var w9 = PROG.cw[q.squad]; return w9 > wk && w9 <= wk + 3; }).length;
        var slipTxt = sn1.slips.length ? sn1.slips.join(' and ') : '', soon70 = Math.round(soon * 70 / PROG.order.length);
        M[0][0].textContent = nxt ? sn(nxt.squad) + ': cutover in week ' + PROG.cw[nxt.squad] : 'All squads are across.';
        M[0][1].textContent = nxt ? 'Rehearsed. Two accounts to confirm. Ask the enablement team.' : 'Thank you. Your old org is retired.';
        M[1][0].textContent = 'Your squads: ' + sn1.nNew + ' done, ' + soon70 + ' due in three weeks.';
        M[1][1].textContent = sn1.slips.length ? 'Slipping: ' + slipTxt + '. Blockers that need you, with options and a date.' : 'Nothing slipping. Nothing needs you this week.';
        M[2][0].textContent = 'Next three weeks: about ' + soon70 + ' squads cut over.';
        M[2][1].textContent = soon70 ? 'Identity and GitHub requests, with the availability we need.' : 'No new requests.';
        M[3][0].textContent = Math.round(sn1.nNew * 100 / 70) + '% complete. ' + (sn1.nSlip >= 9 ? 'Behind plan, recovering.' : 'On track.');
        M[3][1].textContent = 'One page. Decisions only if we need them.';
      });
    })();

    /* 7. The last squads: the quadrant again, with what is still to do */
    (function () {
      var c = sc('s27'); wm('s27', '15');
      var left = h('div', { class: 'sleft spread', style: 'width:700px' });
      left.appendChild(h('p', { class: 'scl' }, 'Hardest and most critical, last'));
      ['Runbooks are proven by now.', 'Each one is rehearsed before it counts.', 'Each one is verified against the data.'].forEach(function (t, i) { left.appendChild(h('div', { class: 'tick anim', style: '--d:' + (0.3 + i * 0.35) + 's' }, h('i', {}, '\u2713'), h('div', {}, h('b', {}, t))))});
      c.appendChild(left);
      var QW = 1040, QH = 620, PL = 70, PT = 20, PR = QW - 20, PB = 530, MX = (PL + PR) / 2, MY = (PT + PB) / 2;
      var svg = s('svg', { viewBox: '0 0 ' + QW + ' ' + QH, width: 900, height: Math.round(900 * QH / QW), class: 'anim', style: '--d:.3s;position:absolute;right:0;top:0', role: 'img', 'aria-label': 'The same quadrant, showing only the squads still to do' });
      var Z = D2.zones, LB = Z.critical_from - 0.5, LN = Z.complexity_line;
      var xOf = function (cx) { var f = cx <= LN ? 0.5 * cx / LN : 0.5 + 0.5 * (cx - LN) / (100 - LN); return PL + f * (PR - PL); };
      var yOf = function (cr) { var f = cr >= LB ? 0.5 * (5.2 - cr) / (5.2 - LB) : 0.5 + 0.5 * (LB - cr) / (LB - 0.8); return PT + f * (PB - PT); };
      var QZ = { 3: [PL, PT, MX, MY], 4: [MX, PT, PR, MY], 2: [PL, MY, MX, PB], 1: [MX, MY, PR, PB] };
      var QL = { 1: 'Hardest, safest', 2: 'Easy, low risk', 3: 'Easy, critical', 4: 'Hard, critical' };
      [3, 4, 2, 1].forEach(function (z) {
        var r = QZ[z];
        svg.appendChild(s('rect', { x: r[0], y: r[1], width: r[2] - r[0], height: r[3] - r[1], fill: z === 4 ? '#d5e8e5' : '#f6f3ec', stroke: '#c9c2b1', 'stroke-width': 2 }));
        svg.appendChild(s('circle', { cx: r[0] + 32, cy: r[1] + 32, r: 20, fill: '#16212b' }));
        svg.appendChild(s('text', { x: r[0] + 32, y: r[1] + 40, 'text-anchor': 'middle', 'font-size': 24, 'font-weight': 700, fill: '#fff' }, String(z)));
        svg.appendChild(s('text', { x: r[0] + 62, y: r[1] + 40, 'font-size': 22, 'font-weight': 600, fill: z === 4 ? '#16212b' : '#46525e' }, QL[z]));
      });
      var AX = '#46525e';
      svg.appendChild(s('path', { d: 'M' + PL + ',552 H' + (PR - 6) + ' M' + (PR - 22) + ',542 L' + (PR - 4) + ',552 L' + (PR - 22) + ',562', fill: 'none', stroke: AX, 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      svg.appendChild(s('text', { x: PL, y: 596, 'font-size': 24, fill: AX }, 'Simple'));
      svg.appendChild(s('text', { x: MX, y: 596, 'font-size': 26, 'font-weight': 700, fill: '#16212b', 'text-anchor': 'middle' }, 'Complexity'));
      svg.appendChild(s('text', { x: PR, y: 596, 'font-size': 24, fill: AX, 'text-anchor': 'end' }, 'Complex'));
      svg.appendChild(s('path', { d: 'M44,' + PB + ' V' + (PT + 6) + ' M34,' + (PT + 22) + ' L44,' + (PT + 4) + ' L54,' + (PT + 22), fill: 'none', stroke: AX, 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      [['Low', PB - 4, 'start'], ['Criticality', MY, 'middle'], ['High', PT + 4, 'end']].forEach(function (t) {
        svg.appendChild(s('text', { x: 0, y: 0, transform: 'translate(20,' + t[1] + ') rotate(-90)', 'font-size': t[0] === 'Criticality' ? 26 : 24, 'font-weight': t[0] === 'Criticality' ? 700 : 400, fill: t[0] === 'Criticality' ? '#16212b' : AX, 'text-anchor': t[2] }, t[0]));
      });
      var pts = D2.squads.map(function (q, ix) { var p = PROG.pos[q.squad]; return { n: q.squad, z: PROG.zoneOf[q.squad], x: xOf(p.cx) + (ix % 5) * 0.7, y: yOf(p.crit) + (ix % 3) * 0.7 }; });
      function clampP(p) { var r = QZ[p.z]; p.x = clamp(p.x, r[0] + 40, r[2] - 40); p.y = clamp(p.y, r[1] + 70, r[3] - 40); }
      pts.forEach(clampP);
      for (var it = 0; it < 200; it++) { for (var u = 0; u < pts.length; u++) for (var v = u + 1; v < pts.length; v++) {
        var dx = pts[v].x - pts[u].x, dy = pts[v].y - pts[u].y, d = Math.hypot(dx, dy); if (d < 1) { dx = 1; dy = 0.3; d = Math.hypot(dx, dy); }
        if (d < 84) { var m = (84 - d) / 2; pts[u].x -= dx / d * m; pts[u].y -= dy / d * m; pts[v].x += dx / d * m; pts[v].y += dy / d * m; }
      } pts.forEach(clampP); }
      var P = {}; pts.forEach(function (p) { P[p.n] = p; });
      var seen = {}, dotEls = [];
      HUD.dots.forEach(function (o) {
        var p = P[o.name]; if (!p) return;
        var k = seen[o.name] = (seen[o.name] || 0) + 1, tot = HUD.dots.filter(function (x) { return x.name === o.name; }).length, an = 2 * Math.PI * (k - 1) / tot - Math.PI / 2, rr = tot > 1 ? 17 : 0;
        var ci = s('circle', { cx: p.x + rr * Math.cos(an), cy: p.y + rr * Math.sin(an), r: 11, fill: '#fdfbf6', stroke: '#0b6b6b', 'stroke-width': 3, style: 'transition:all .5s' });
        svg.appendChild(ci); dotEls.push([o.name, ci]);
      });
      c.appendChild(svg);
      c.appendChild(h('p', { class: 'cap', style: 'position:absolute;right:0;top:' + (Math.round(900 * QH / QW) + 6) + 'px;width:900px;text-align:center' }, ''));
      PROG.hooks.push(function (wk) {
        var act = {}; PROG.slipNow(wk).forEach(function (x) { act[x.squad] = 1; });
        dotEls.forEach(function (e) {
          var st = PROG.stat(e[0], wk), ci = e[1];
          if (st >= 3) { ci.setAttribute('fill', '#0b6b6b'); ci.setAttribute('stroke', '#0b6b6b'); ci.style.opacity = 0.12; }
          else if (act[e[0]]) { ci.setAttribute('fill', '#f8e3c5'); ci.setAttribute('stroke', '#a85d00'); ci.style.opacity = 1; }
          else { ci.setAttribute('fill', '#fdfbf6'); ci.setAttribute('stroke', '#0b6b6b'); ci.style.opacity = 1; }
        });
      });
    })();

    /* 8. Old orgs retired */
    (function () {
      var c = sc('s28'); wm('s28', '17');
      c.appendChild(sub('What done means.'));
      var two = h('div', { class: 'two' });
      two.appendChild(h('div', { class: 'tile anim', style: '--d:.3s' }, h('h3', {}, 'For a squad'), h('p', {}, 'Builds, deploys and reaches production as before. Signed off by the squad.')));
      two.appendChild(h('div', { class: 'tile anim', style: '--d:.7s' }, h('h3', {}, 'For the programme'), h('p', {}, 'The old orgs are retired. Every account is a managed identity, under company control.')));
      c.appendChild(two);
      c.appendChild(h('p', { class: 'scl anim', style: '--d:1.3s;margin-top:40px' }, 'And then'));
      ['Lessons go into the next plan.', 'The landscape stays current: the same data, rerun.'].forEach(function (t, i) { c.appendChild(h('div', { class: 'tick anim', style: '--d:' + (1.6 + i * 0.35) + 's' }, h('i', {}, '\u2713'), h('div', {}, h('b', {}, t)))); });
    })();
  }
  function buildTimeline() { buildProg(); buildHud(); buildScenes(); safe(buildLandscape, 'landscape'); hudWeek(1); hudTick(); }

  /* ---------- station 11: old org to new, pace, asks ---------- */
  var PACE = null;
  function buildPace() {
    var root = $('#pace'); root.innerHTML = '';
    var st = { key: 'steady', week: 0, timer: null }; PACE = st;
    var sched = null;
    // controls row
    var seg = h('div', { class: 'segment abs', style: 'left:90px;top:0' });
    var btns = {};
    ['steady', 'push'].forEach(function (k) {
      var b = h('button', { type: 'button', class: 'btn', 'aria-pressed': k === st.key ? 'true' : 'false' }, D.schedules[k].short);
      b.addEventListener('click', function () { st.key = k; stopTimer(); draw(); });
      btns[k] = b; seg.appendChild(b);
    });
    root.appendChild(seg);
    var stats = h('div', { class: 'abs stat', style: 'left:800px;top:-4px;display:flex;gap:40px;align-items:baseline' });
    root.appendChild(stats);
    // panels
    var PL = 90, PT = 80, PWd = 530, gapP = 24;
    var oldP = h('div', { class: 'opanel', style: 'left:' + PL + 'px;top:' + PT + 'px;width:' + PWd + 'px' }, h('h3', {}, 'Old orgs'),
      h('div', { class: 'cols' }, h('span', {}, 'Mapped'), h('span', {}, 'Rehearsed')), h('div', { class: 'stamp' }, 'Retired'));
    var newP = h('div', { class: 'opanel new', style: 'left:' + (PL + PWd + gapP) + 'px;top:' + PT + 'px;width:' + PWd + 'px' }, h('h3', {}, 'New enterprise'),
      h('div', { class: 'cols' }, h('span', {}, 'Cut over'), h('span', {}, 'Verified')));
    root.appendChild(oldP); root.appendChild(newP);
    var chips = {};
    SQUADS.forEach(function (q) {
      var c = h('div', { class: 'sq ' + q.group, title: q.squad + ', ' + (GROUP_NAMES[q.group] || q.group) }, CODES[q.squad]);
      root.appendChild(c); chips[q.squad] = c;
    });
    var ctrWrap = h('div', { class: 'abs counters', style: 'left:' + PL + 'px;top:' + (PT + 418) + 'px;width:' + (2 * PWd + gapP) + 'px' });
    root.appendChild(ctrWrap);
    // chart on the right
    var CL = 1290, CW = 540, CT = 70, CH = 400;
    var chart = s('svg', { class: 'abs', width: CW + 60, height: CH + 120, style: 'left:' + (CL - 40) + 'px;top:' + CT + 'px;overflow:visible', role: 'img', 'aria-label': 'Squads in cutover per week for the chosen schedule' });
    root.appendChild(chart);
    // week control
    var weekOut = h('output', { for: 'pweek' }, 'week 0');
    var weekIn = h('input', { type: 'range', id: 'pweek', min: 0, max: D.schedules.steady.last_week, step: 1, value: 0, 'aria-label': 'Programme week', style: 'flex:1' });
    weekIn.addEventListener('input', function () { stopTimer(); st.week = +weekIn.value; draw(); });
    var play = h('button', { type: 'button', class: 'btn go' }, '▶ Play');
    play.addEventListener('click', function () { if (st.timer) { stopTimer(); } else { startTimer(); } });
    root.appendChild(h('div', { class: 'abs', style: 'left:' + PL + 'px;top:' + (PT + 520) + 'px;width:1140px;display:flex;gap:20px;align-items:center;font:600 30px var(--sans)' }, play, weekIn, h('span', { style: 'min-width:120px;text-align:right' }, weekOut)));
    function startTimer() {
      if (st.week >= +weekIn.max) st.week = 0;
      play.textContent = '■ Stop';
      st.timer = setInterval(function () { if (st.week >= +weekIn.max) { stopTimer(); return; } st.week++; draw(); }, reduce ? 600 : 420);
    }
    function stopTimer() { if (st.timer) { clearInterval(st.timer); st.timer = null; } play.textContent = '▶ Play'; }
    st.stop = stopTimer;
    // asks
    var asks = h('div', { class: 'abs asks', style: 'left:90px;right:90px;top:' + (PT + 640) + 'px' },
      ['Named owners and availability for central identity and the GitHub team.', 'Agree the scoring rules and the capacity range.', 'People for a small enablement team.'].map(function (t, i) { return h('div', { class: 'ask' }, h('b', {}, i + 1), h('span', {}, t)); }));
    root.appendChild(h('div', { class: 'abs', style: 'left:90px;top:' + (PT + 600) + 'px;font:700 28px var(--sans);color:#064a4a;letter-spacing:.04em' }, 'THE ASK'));
    root.appendChild(asks);

    function place() {
      var colX = [PL + 16, PL + 16 + 265, PL + PWd + gapP + 16, PL + PWd + gapP + 16 + 265], y0 = PT + 100;
      var seen = [0, 0, 0, 0];
      sched.order.forEach(function (q) {
        var sidx = sched.status(q.squad, st.week), col = sidx === 0 ? 0 : sidx === 1 ? 1 : sidx === 2 ? 2 : 3;
        var i = seen[col]++, px = colX[col] + (i % 5) * 52, py = y0 + Math.floor(i / 5) * 56;
        chips[q.squad].style.transform = 'translate(' + px + 'px,' + py + 'px)';
        
      });
    }
    function drawChart() {
      chart.innerHTML = '';
      var pw = sched.perWeek(), weeks = sched.sc.last_week, ymax = 20, ox = 40, oy = 40, bw = CW / weeks;
      var X = function (w) { return ox + (w - 1) * bw; }, Y = function (v) { return oy + CH - v / ymax * CH; };
      chart.appendChild(s('text', { x: ox, y: oy - 14, 'font-size': 28, 'font-weight': 700, fill: '#16212b' }, 'Squads in cutover per week'));
      [0, 10, 20].forEach(function (v) {
        chart.appendChild(s('line', { x1: ox, x2: ox + CW, y1: Y(v), y2: Y(v), stroke: '#c9c2b1', 'stroke-width': 2 }));
        chart.appendChild(s('text', { x: ox - 8, y: Y(v) + 9, 'text-anchor': 'end', 'font-size': 28, fill: '#46525e' }, v));
      });
      var prep = sched.sc.prep_weeks;
      chart.appendChild(s('rect', { x: X(1), y: oy, width: prep * bw - 2, height: CH, fill: '#ebe6da' }));
      chart.appendChild(s('text', { x: X(1) + 6, y: oy + 34, 'font-size': 28, 'font-weight': 700, fill: '#46525e' }, sched.sc.prep_label));
      var peak = 0, peakW = 0;
      for (var w = 1; w <= weeks; w++) {
        var v = pw[w] || 0; if (v > peak) { peak = v; peakW = w; }
        if (v) chart.appendChild(s('rect', { x: X(w) + 2, y: Y(v), width: bw - 4, height: CH * v / ymax, fill: '#0b6b6b' }));
      }
      if (peak) chart.appendChild(s('text', { x: clamp(X(peakW) + bw / 2, ox + 30, ox + CW - 20), y: Y(peak) - 8, 'text-anchor': 'middle', 'font-size': 32, 'font-weight': 700, fill: '#16212b' }, peak));
      [4, 8, 12, 16].forEach(function (w) { chart.appendChild(s('text', { x: X(w) + bw / 2, y: oy + CH + 34, 'text-anchor': 'middle', 'font-size': 28, fill: '#46525e' }, w)); });
      chart.appendChild(s('text', { x: ox + CW, y: oy + CH + 70, 'text-anchor': 'end', 'font-size': 28, fill: '#46525e' }, 'week'));
      if (st.week >= 1) chart.appendChild(s('rect', { x: X(st.week), y: oy - 4, width: bw, height: CH + 8, fill: 'none', stroke: '#b3261e', 'stroke-width': 4 }));
      return { peak: peak };
    }
    function draw() {
      sched = makeSchedule(st.key);
      Object.keys(btns).forEach(function (k) { btns[k].setAttribute('aria-pressed', k === st.key ? 'true' : 'false'); });
      weekIn.value = st.week; weekOut.textContent = 'week ' + st.week;
      place();
      var cs = sched.counts(st.week);
      ctrWrap.innerHTML = '';
      STATUS.forEach(function (S, i) { ctrWrap.appendChild(h('div', { class: 'ctr' }, S.label, h('b', {}, cs[i]))); });
      oldP.classList.toggle('retired', st.week >= sched.sc.retired_week);
      var info = drawChart();
      stats.innerHTML = '';
      stats.appendChild(h('span', {}, h('b', {}, info.peak), 'peak squads in a week'));
      stats.appendChild(h('span', {}, h('b', {}, 'wk ' + sched.sc.retired_week), 'old orgs retired'));
    }
    draw();
  }

  /* ---------- build, print, start ---------- */
  function resetModels() {
    safe(function () { if (QUAD && QUAD.stop) QUAD.stop(); }, 'stop');
    safe(function () { if (PACE && PACE.stop) PACE.stop(); }, 'stop');
    safe(function () {  }, 'stop');
    safe(buildTimeline, 'timeline'); safe(buildPace, 'pace');
  }
  resetModels();
  addEventListener('beforeprint', resetModels);

  // static meter and other bits need nothing. Start on station 1.
  safe(function () { var t = stationTarget(0); cam.x = t.x; cam.y = t.y; cam.k = t.k; apply(); activate(0); markRail(); }, 'start');
  // jump straight to a station with #5 in the address, handy for testing
  safe(function () { var m = /^#(\d+)$/.exec(location.hash); if (m && +m[1] >= 1 && +m[1] <= N) goTo(+m[1] - 1, true); }, 'hash');
  window.ghemu = { goTo: goTo, overview: toggleOverview };
})();
