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
  var WOB = [0, 120, -60, 100, 80, -80, 120, -40, 0, 100, -60];
  var stations = $$('.station');
  var N = stations.length;
  var viewport = $('#viewport'), world = $('#world');
  var rects = stations.map(function (el, i) {
    var row = i < 4 ? 0 : (i < 8 ? 1 : 2);
    var c = row === 0 ? i : (row === 1 ? 7 - i : i - 8);
    var r = { x: c * GX, y: row * GY + WOB[i], w: SW, h: SH };
    el.style.left = r.x + 'px'; el.style.top = r.y + 'px';
    r.cx = r.x + SW / 2; r.cy = r.y + SH / 2;
    return r;
  });
  var titles = stations.map(function (el) { var t = $('h1,h2', el); return t ? t.textContent.replace(/\s+/g, ' ').trim() : ''; });

  safe(function () {
    var svg = $('#path'), d = '';
    for (var i = 0; i < N - 1; i++) {
      var a = rects[i], b = rects[i + 1];
      if (Math.abs(a.y - b.y) > 700) { // row change: bottom centre to top centre
        d += 'M' + a.cx + ',' + (a.y + SH) + ' C' + a.cx + ',' + (a.y + SH + 260) + ' ' + b.cx + ',' + (b.y - 260) + ' ' + b.cx + ',' + b.y + ' ';
      } else if (b.x > a.x) {
        d += 'M' + (a.x + SW) + ',' + a.cy + ' C' + (a.x + SW + 200) + ',' + a.cy + ' ' + (b.x - 200) + ',' + b.cy + ' ' + b.x + ',' + b.cy + ' ';
      } else {
        d += 'M' + a.x + ',' + a.cy + ' C' + (a.x - 200) + ',' + a.cy + ' ' + (b.x + SW + 200) + ',' + b.cy + ' ' + (b.x + SW) + ',' + b.cy + ' ';
      }
    }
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
    overview = false;
    current = i; markRail(); onStationChange();
    flyTo(stationTarget(i), instant ? 0 : 820, function () { activate(i); });
    if (reduce || instant) activate(i);
  }
  function next() { goTo(overview ? current : Math.min(current + 1, N - 1)); }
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
  function markRail() { railBtns.forEach(function (b, i) { if (i === current) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }); }

  /* ---------- presenter aids ---------- */
  var timerEl = $('#timer'), notesEl = $('#notes'), helpEl = $('#keys-help');
  var t0 = null, stationSince = Date.now(), timerTick = null;
  function fmt(sec) { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2); }
  var plannedStart = (function () { var a = [0], tot = 0; D.timing.forEach(function (t) { tot += t; a.push(tot); }); return a; })();
  function drawTimer() {
    if (timerEl.hidden) return;
    var el = t0 ? (Date.now() - t0) / 1000 : 0, on = (Date.now() - stationSince) / 1000, target = D.timing[current] || 0;
    var total = plannedStart[plannedStart.length - 1], diff = Math.round(el - plannedStart[current]);
    timerEl.innerHTML = '';
    timerEl.appendChild(h('b', {}, fmt(el) + ' / ' + fmt(total)));
    timerEl.appendChild(h('div', {}, 'Station ' + (current + 1) + ': target ' + fmt(target) + ', on it ' + fmt(on)));
    timerEl.appendChild(h('div', { class: diff > 20 ? 'over' : '' }, !t0 ? 'Starts on your first move' : (diff > 20 ? fmt(diff) + ' behind plan' : (diff < -20 ? fmt(-diff) + ' ahead of plan' : 'On plan'))));
  }
  function onStationChange() {
    if (!t0 && current > 0) t0 = Date.now();
    stationSince = Date.now();
    drawTimer(); drawNotes();
  }
  function drawNotes() { if (!notesEl.hidden) notesEl.textContent = (current + 1) + '. ' + (D.notes[current] || ''); }
  function toggleAid(el, draw) { el.hidden = !el.hidden; if (!el.hidden) draw(); }
  setInterval(drawTimer, 1000);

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
    else if (k === 'End') { e.preventDefault(); goTo(N - 1); }
    else if (/^[0-9]$/.test(k)) {
      if (t && t.tagName === 'INPUT' && t.type !== 'range') return;
      digitBuf += k; clearTimeout(digitT);
      var commit = function () { var n = parseInt(digitBuf, 10); digitBuf = ''; if (n >= 1 && n <= N) goTo(n - 1); };
      if (digitBuf.length >= 2 || parseInt(digitBuf, 10) > 1) commit(); else digitT = setTimeout(commit, 450);
    }
    else if (k === 't' || k === 'T') { toggleAid(timerEl, drawTimer); }
    else if (k === 'n' || k === 'N') { toggleAid(notesEl, drawNotes); }
    else if (k === 'r' || k === 'R') { t0 = null; stationSince = Date.now(); drawTimer(); }
    else if (k === 'h' || k === 'H' || k === '?') { helpEl.hidden = !helpEl.hidden; }
  });
  // buttons clicked with the mouse should not keep the keyboard
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button');
    if (b && e.detail > 0) setTimeout(function () { try { b.blur(); } catch (x) {} }, 0);
  });

  /* ---------- station 4: discovery flow ---------- */
  safe(function () {
    var flow = $('#flow');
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
    flow.appendChild(h('div', { class: 'fallback anim', style: '--d:2.3s' }, 'Fallback: a ten-question survey'));
  }, 's4');

  /* ---------- station 5: the landscape quadrant ---------- */
  var QUAD = null;
  function buildQuadrant() {
    var root = $('#quad'); root.innerHTML = '';
    var st = { weights: JSON.parse(JSON.stringify(D.weights)), cap: 12, cohorts: true, mode: 'group', split: new Set(D.split_cohorts || []), week: 0, activeWave: null, pinned: null, hover: null, timer: null };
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
    [1, 2, 3, 4].forEach(function (z) {
      var r = zoneR[z];
      gZones.appendChild(s('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: (z % 2 ? '#efeadc' : '#f8f5ee'), stroke: '#c9c2b1', 'stroke-width': 2 }));
      var L = zoneLab[z];
      gZones.appendChild(s('text', { x: L[1] === 'end' ? r.x + r.w - 12 : r.x + 12, y: L[2] === 'b' ? r.y + r.h - 14 : r.y + 32, 'text-anchor': L[1], 'font-size': 28, 'font-weight': 700, fill: '#46525e' }, L[0]));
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
      var shape = GROUP_SHAPE[q.group] || 'circle';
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
    panel.appendChild(h('h3', {}, 'Complexity rules'));
    panel.appendChild(h('p', { class: 'hint' }, 'Each input as a share of the biggest squad, weighted. Move a weight: every dot re-plots.'));
    var outs = {};
    KEYS.forEach(function (k) {
      var id = 'w-' + k[0];
      var out = h('output', { for: id }, st.weights[k[0]]);
      var inp = h('input', { type: 'range', id: id, min: 0, max: 5, step: 1, value: st.weights[k[0]], 'aria-label': k[1] + ' weight' });
      inp.addEventListener('input', function () { st.weights[k[0]] = +inp.value; out.textContent = inp.value; render(); });
      outs[k[0]] = { inp: inp, out: out };
      panel.appendChild(h('div', { class: 'srow' }, h('label', { for: id }, k[1]), inp, out));
    });
    panel.appendChild(h('span', { class: 'lab' }, 'Colour by'));
    var modeBtns = {};
    var seg = h('div', { class: 'btns' });
    [['group', 'Group'], ['wave', 'Wave'], ['status', 'Status']].forEach(function (m) {
      var b = h('button', { type: 'button', class: 'btn', 'aria-pressed': m[0] === st.mode ? 'true' : 'false' }, m[1]);
      b.addEventListener('click', function () { st.mode = m[0]; stopPlay(); st.activeWave = null; render(); });
      modeBtns[m[0]] = b; seg.appendChild(b);
    });
    panel.appendChild(seg);
    var row2 = h('div', { class: 'btns', style: 'margin-top:12px' });
    var cohBtn = h('button', { type: 'button', class: 'btn', 'aria-pressed': 'true' }, 'Cohorts');
    cohBtn.addEventListener('click', function () { st.cohorts = !st.cohorts; render(true); });
    var playBtn = h('button', { type: 'button', class: 'btn go' }, '▶ Play');
    playBtn.addEventListener('click', function () { if (st.timer) stopPlay(); else startPlay(); });
    var resetBtn = h('button', { type: 'button', class: 'btn' }, 'Reset');
    resetBtn.addEventListener('click', function () { buildQuadrant(); buildPace(); });
    row2.appendChild(cohBtn); row2.appendChild(playBtn); row2.appendChild(resetBtn);
    panel.appendChild(row2);
    var capOut = h('output', { for: 'cap' }, st.cap);
    var capIn = h('input', { type: 'range', id: 'cap', min: 3, max: 12, step: 1, value: st.cap, 'aria-label': 'Squads per wave' });
    capIn.addEventListener('input', function () { st.cap = +capIn.value; capOut.textContent = capIn.value; render(); });
    panel.appendChild(h('div', { class: 'srow', style: 'margin-top:8px' }, h('label', { for: 'cap' }, 'Max squads per wave'), capIn, capOut));
    var weekOut = h('output', { for: 'week' }, '0');
    var weekIn = h('input', { type: 'range', id: 'week', min: 0, max: D.schedules.steady.last_week, step: 1, value: 0, 'aria-label': 'Programme week' });
    weekIn.addEventListener('input', function () { st.week = +weekIn.value; weekOut.textContent = weekIn.value; render(); });
    var weekRow = h('div', { class: 'srow', hidden: true }, h('label', { for: 'week' }, 'Programme week'), weekIn, weekOut);
    panel.appendChild(weekRow);

    var legend = h('div', { class: 'legend' });
    root.appendChild(legend);

    /* play: sweep the waves, or step through weeks in status mode */
    function stopPlay() { if (st.timer) { clearInterval(st.timer); st.timer = null; } st.activeWave = null; playBtn.textContent = '▶ Play'; render(); }
    function startPlay() {
      playBtn.textContent = '■ Stop';
      if (st.mode === 'status') {
        st.week = 0; weekIn.value = 0; weekOut.textContent = '0'; render();
        st.timer = setInterval(function () {
          if (st.week >= +weekIn.max) { clearInterval(st.timer); st.timer = null; playBtn.textContent = '▶ Play'; return; }
          st.week++; weekIn.value = st.week; weekOut.textContent = st.week; render();
        }, reduce ? 700 : 450);
      } else {
        st.activeWave = 1; render();
        st.timer = setInterval(function () {
          if (st.activeWave >= computeInfo.waves) { stopPlay(); return; }
          st.activeWave++; render();
        }, 1700);
      }
    }

    var computeInfo = { waves: 4, waveInfo: [] };
    var sched = null;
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
      var sidx = sched.status(q.squad, st.week), S = STATUS[sidx];
      return { fill: S.col, text: textOn(S.col), glyph: S.glyph };
    }
    var posCache = {};
    function render(cohortChanged) {
      computeInfo = compute(st);
      sched = makeSchedule('steady');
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
        d.ring.setAttribute('opacity', q.dragged ? 1 : 0);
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
      LINKS.forEach(function (l) {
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
          gCoh.appendChild(t);
        });
        inks.forEach(function (dd) { gBlob.appendChild(s('path', { d: dd, fill: '#0b6b6b', stroke: '#0b6b6b', 'stroke-width': 2 * R + 14, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', opacity: 0.55 })); });
        papers.forEach(function (dd) { gBlob.appendChild(s('path', { d: dd, fill: '#e3efec', stroke: '#e3efec', 'stroke-width': 2 * R + 6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' })); });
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
      weekRow.hidden = st.mode !== 'status';
      drawLegend(); drawCard(); drawSR();
    }

    // put each label where it overlaps the least: above, right, below or left of its dot
    function placeLabels(cohLabels) {
      var occupied = [];
      SQUADS.forEach(function (q) { var p = posCache[q.squad]; occupied.push([p.x - R - 3, p.y - R - 3, p.x + R + 3, p.y + R + 3, 8]); });
      [1, 2, 3, 4].forEach(function (z) { // keep clear of the zone names
        var r = zoneR[z], L = zoneLab[z], w = 300;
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
      if (st.mode === 'group') {
        Object.keys(GROUP_NAMES).forEach(function (g) {
          var cnt = SQUADS.filter(function (q) { return q.group === g; }).length;
          var sw = s('svg', { width: 40, height: 40, viewBox: '-20 -20 40 40', 'aria-hidden': 'true' }, s('path', { d: shapePath(GROUP_SHAPE[g], 14), fill: GROUP_COL[g], stroke: '#16212b', 'stroke-width': 2 }));
          row.appendChild(h('span', { class: 'it' }, sw, g + ' · ' + cnt + ' squads'));
        });
      } else if (st.mode === 'wave') {
        for (var w = 1; w <= computeInfo.waves; w++) {
          var cnt2 = SQUADS.filter(function (q) { return q.wave === w; }).length;
          var col = mix('#a9d6d0', '#0a3f40', (w - 1) / Math.max(computeInfo.waves - 1, 1));
          row.appendChild(h('span', { class: 'it' }, h('b', { style: 'display:inline-block;min-width:34px;height:34px;border-radius:50%;text-align:center;line-height:34px;background:' + col + ';color:' + textOn(col) }, w), cnt2 + ' squads'));
        }
      } else {
        var cs = sched.counts(st.week);
        STATUS.forEach(function (S, i) {
          row.appendChild(h('span', { class: 'it' }, h('b', { style: 'display:inline-block;min-width:34px;height:34px;border-radius:50%;text-align:center;line-height:34px;background:' + S.col + ';color:' + textOn(S.col) }, S.glyph), S.label + ' ' + cs[i]));
        });
      }
      legend.appendChild(row);
      if (st.cohorts) {
        legend.appendChild(h('div', { class: 'flag' }, 'Rule: a cohort moves with its latest member, unless leaders split it. Click C1 to C4.'));
        var shown = 0;
        COHORTS.forEach(function (c) {
          if (c.dragLines && shown < 2) {
            shown++;
            legend.appendChild(h('div', { class: 'flag' }, h('b', {}, sn(c.dragLines.by)), ' drags ' + c.dragLines.moved.map(sn).join(', ') + ' to wave ' + (BYNAME[c.dragLines.moved[0]].wave) + '.'));
          }
        });
      } else {
        legend.appendChild(h('div', { class: 'flag' }, 'Cohorts off: order follows the zones only.'));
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
    st.stop = stopPlay;
    render();
  }

  /* ---------- station 6: hub and spokes ---------- */
  function buildHub() {
    var root = $('#hub'); root.innerHTML = '';
    var W = 1060, H = 640, cx = W / 2, cy = 330, rx = 400, ry = 245;
    var svg = s('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, style: 'position:absolute;left:90px;top:0;overflow:visible', role: 'img', 'aria-label': 'The enablement team in the middle, with five owners around it: delivery group leads, central identity, central GitHub team, an exceptions owner, and a named contact in each squad.' });
    var owners = [
      [['Delivery group', 'leads']], [['Central', 'identity']], [['Central', 'GitHub team']], [['Exceptions', 'owner']], [['A named contact', 'per squad']]
    ];
    var angles = [-90, -18, 54, 126, 198];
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
      s('text', { 'text-anchor': 'middle', y: -14, 'font-size': 40, 'font-weight': 700, fill: '#fff' }, 'Enablement'),
      s('text', { 'text-anchor': 'middle', y: 28, 'font-size': 40, 'font-weight': 700, fill: '#fff' }, 'team'),
      s('text', { 'text-anchor': 'middle', y: 70, 'font-size': 28, fill: '#fff' }, 'two people'))));
    root.appendChild(svg);
    var style = h('style', {}, '.spoke{stroke-dasharray:1;transition:stroke-dashoffset .6s ease var(--d,0s)}.js .station:not(.active) .spoke{stroke-dashoffset:1}@media print{.js .station:not(.active) .spoke{stroke-dashoffset:0!important}}');
    root.appendChild(style);
    var side = h('div', { class: 'side anim', style: '--d:2.6s' },
      h('h3', {}, 'What the team does'),
      h('p', {}, 'Does the first migrations. Learns the traps. Then coaches the squads, who keep their own knowledge.'),
      h('h3', {}, 'The capacity ask'),
      h('p', {}, 'A rough range per squad, a few days each, agreed up front.'));
    root.appendChild(side);
    var sc = D.schedules.steady, fr = {}; Object.keys(sc.cutover).forEach(function (w) { fr[w] = 1; });
    var wk = h('div', { class: 'weeks' });
    for (var w = 1; w <= 18; w++) wk.appendChild(h('div', { class: fr[w] ? 'fr' : '', title: fr[w] ? 'Week ' + w + ': freeze' : 'Week ' + w }, w));
    root.appendChild(h('div', { class: 'strip anim', style: '--d:3s' }, h('h3', {}, 'Freeze calendar, in weeks'), wk, h('p', { class: 'keynote' }, 'Filled weeks: some squads are in a short freeze. Illustrative.')));
  }

  /* ---------- station 8: report, ladder, delivery strip ---------- */
  function buildReport() {
    var root = $('#report'); root.innerHTML = '';
    var rows = D.report, st = { sel: null, confirm: {}, block: {}, rung: 0 };
    rows.forEach(function (r) { if (r.differs && st.sel == null) st.sel = r.squad; });
    var table = h('table', { class: 'rep' });
    var head = h('tr', {}, ['Squad', 'Stage', 'Changed since last week', 'Data check', 'Squad says', 'Blocker'].map(function (t) { return h('th', { scope: 'col' }, t); }));
    table.appendChild(h('thead', {}, head));
    var tb = h('tbody'); table.appendChild(tb);
    var blockrow = h('div', { class: 'blockrow' });
    var ladder = h('div', { class: 'ladder' });
    var health = h('div', { class: 'health' });
    root.appendChild(table); root.appendChild(blockrow); root.appendChild(ladder); root.appendChild(health);

    function drawRows() {
      tb.innerHTML = '';
      rows.forEach(function (r) {
        var diff = !!r.differs;
        var tr = h('tr', { class: (diff ? 'differs' : '') + (st.sel === r.squad ? ' sel' : ''), 'data-squad': r.squad });
        tr.appendChild(h('td', { class: 'name', title: r.squad }, sn(r.squad)));
        tr.appendChild(h('td', {}, r.stage));
        tr.appendChild(h('td', { title: r.changed }, r.changed));
        tr.appendChild(h('td', {}, diff ? h('span', { class: 'flagw' }, '⚠ differs') : h('span', { class: 'okw' }, '✓ matches')));
        var cf = st.confirm[r.squad];
        var bc = h('button', { type: 'button', class: 'btn small', 'aria-pressed': cf === 'c' ? 'true' : 'false', 'aria-label': 'Confirm ' + r.squad }, cf === 'c' ? '✓ Confirm' : 'Confirm');
        var bx = h('button', { type: 'button', class: 'btn small', 'aria-pressed': cf === 'x' ? 'true' : 'false', 'aria-label': 'Correct ' + r.squad }, cf === 'x' ? '✎ Correct' : 'Correct');
        bc.addEventListener('click', function (e) { e.stopPropagation(); st.confirm[r.squad] = cf === 'c' ? null : 'c'; drawRows(); });
        bx.addEventListener('click', function (e) { e.stopPropagation(); st.confirm[r.squad] = cf === 'x' ? null : 'x'; drawRows(); });
        tr.appendChild(h('td', { class: 'ctl' }, h('div', {}, bc, bx)));
        var bl = h('button', { type: 'button', class: 'btn small', 'aria-pressed': st.block[r.squad] ? 'true' : 'false', 'aria-label': 'Blocker flag for ' + r.squad }, st.block[r.squad] ? '⚑ Blocked' : 'Flag');
        bl.addEventListener('click', function (e) { e.stopPropagation(); st.block[r.squad] = !st.block[r.squad]; drawRows(); });
        tr.appendChild(h('td', { class: 'ctl' }, h('div', {}, bl)));
        if (diff) {
          tr.tabIndex = 0; tr.setAttribute('role', 'button'); tr.setAttribute('aria-label', r.squad + ' differs. Open the escalation ladder.');
          tr.addEventListener('click', function () { st.sel = r.squad; st.rung = 0; drawRows(); }); // eslint-disable-line
          tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') { st.sel = r.squad; st.rung = 0; drawRows(); } });
        }
        tb.appendChild(tr);
      });
      var blocked = rows.filter(function (r) { return st.block[r.squad]; }).map(function (r) { return r.squad; });
      blockrow.innerHTML = '';
      blockrow.appendChild(h('span', {}, h('b', {}, 'Blockers: ' + blocked.length), blocked.length ? ' (' + blocked.map(sn).join(', ') + '). Each goes to a named leader, with a date.' : '. Flag one: it goes to a named leader, with a date.'));
      drawLadder();
    }
    function drawLadder() {
      ladder.innerHTML = '';
      ladder.appendChild(h('h3', {}, 'Escalation ladder'));
      var r = rows.filter(function (x) { return x.squad === st.sel; })[0];
      ladder.appendChild(h('div', { class: 'issue' }, r ? [h('b', {}, sn(r.squad) + ': '), r.differs] : 'Click an amber row.'));
      D.ladder.forEach(function (rg, i) {
        var b = h('button', { type: 'button', class: 'rung', 'aria-pressed': r && st.rung === i ? 'true' : 'false' }, rg.who, h('small', {}, 'within ' + rg.days + ' working days'));
        b.addEventListener('click', function () { st.rung = i; drawLadder(); });
        ladder.appendChild(b);
      });
    }
    function drawHealth() {
      var cfg = D.delivery, slip = {};
      health.innerHTML = '';
      health.appendChild(h('h3', {}, 'Delivery health', h('small', {}, 'Same dashboard, used as a safety net. Click a squad to try a slip.')));
      var cards = h('div', { class: 'hcards' });
      health.appendChild(cards);
      cfg.squads.forEach(function (sq) { cards.appendChild(h('div')); });
      function line(vals, base, bad, w, hgt) {
        var all = vals.concat([base * 0.7, base * 1.5]), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = 6;
        var X = function (i) { return pad + i * (w - 2 * pad) / (vals.length - 1); }, Y = function (v) { return hgt - pad - (v - lo) / (hi - lo || 1) * (hgt - 2 * pad); };
        var pts = vals.map(function (v, i) { return X(i) + ',' + Y(v); }).join(' ');
        return s('svg', { viewBox: '0 0 ' + w + ' ' + hgt, 'aria-hidden': 'true', preserveAspectRatio: 'none' },
          s('line', { x1: 0, x2: w, y1: Y(base), y2: Y(base), stroke: '#46525e', 'stroke-width': 2, 'stroke-dasharray': '6 5' }),
          s('polyline', { points: pts, fill: 'none', stroke: bad ? '#b3261e' : '#0b6b6b', 'stroke-width': 4, 'stroke-linejoin': 'round' }),
          s('circle', { cx: X(vals.length - 1), cy: Y(vals[vals.length - 1]), r: 6, fill: bad ? '#b3261e' : '#0b6b6b' }));
      }
      function paint() {
        $$('.hcards > *', health).forEach(function (el, idx) {
          var sq = cfg.squads[idx], dep = sq.deploys.slice(), led = sq.lead_days.slice();
          var base = function (a) { var b = a.slice(0, a.length - cfg.weeks_running); return b.reduce(function (x, y) { return x + y; }, 0) / b.length; };
          var bd = base(dep), bl = base(led);
          if (slip[sq.squad]) { for (var j = dep.length - cfg.weeks_running; j < dep.length; j++) { dep[j] = bd * cfg.slip.deploys; led[j] = bl * cfg.slip.lead_days; } }
          var worseD = dep.slice(-cfg.weeks_running).every(function (v) { return v < bd * (1 - cfg.threshold_pct / 100); });
          var worseL = led.slice(-cfg.weeks_running).every(function (v) { return v > bl * (1 + cfg.threshold_pct / 100); });
          var bad = worseD || worseL;
          var b = h('button', { type: 'button', class: 'hc' + (bad ? ' bad' : ''), 'aria-pressed': slip[sq.squad] ? 'true' : 'false', 'aria-label': sq.squad + (bad ? ', slipping for ' + cfg.weeks_running + ' weeks' : ', steady') + '. Click to ' + (slip[sq.squad] ? 'clear' : 'simulate') + ' a slip.' },
            h('div', { class: 'nm', title: sq.squad }, sn(sq.squad), h('span', {}, bad ? '⚑ Slipping ' + cfg.weeks_running + ' wks' : '')),
            h('div', { class: 'pair' },
              h('div', { class: worseD ? 'w' : '' }, 'Deploys', line(dep, bd, worseD, 180, 72)),
              h('div', { class: worseL ? 'w' : '' }, 'Lead time', line(led, bl, worseL, 180, 72))));
          b.addEventListener('click', function () { slip[sq.squad] = !slip[sq.squad]; paint(); });
          el.replaceWith(b);
        });
      }
      paint();
    }
    drawRows(); drawHealth();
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
      ['Named owners and dates for central identity and the GitHub team.', 'Agree the scoring rules and the capacity range.', 'Two people for the enablement team.'].map(function (t, i) { return h('div', { class: 'ask' }, h('b', {}, i + 1), h('span', {}, t)); }));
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
    safe(buildQuadrant, 'quadrant'); safe(buildHub, 'hub'); safe(buildReport, 'report'); safe(buildWeeks, 'weeks'); safe(buildPace, 'pace');
  }
  resetModels();
  addEventListener('beforeprint', resetModels);

  // static meter and other bits need nothing. Start on station 1.
  safe(function () { var t = stationTarget(0); cam.x = t.x; cam.y = t.y; cam.k = t.k; apply(); activate(0); markRail(); }, 'start');
  // jump straight to a station with #5 in the address, handy for testing
  safe(function () { var m = /^#(\d+)$/.exec(location.hash); if (m && +m[1] >= 1 && +m[1] <= N) goTo(+m[1] - 1, true); }, 'hash');
  window.ghemu = { goTo: goTo, overview: toggleOverview };
})();
