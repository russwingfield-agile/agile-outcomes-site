/* Outcome board: illustrative kanban. Hover or tap an outcome to trace the work serving it.
   Outcomes hit their target, celebrate, then roll to a new outcome, so the board runs forever. */
(function () {
  'use strict';
  var root = document.getElementById('ob');
  if (!root) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* three slots (colours), each cycling through outcomes with their own work */
  var THEMES = {
    o1: [
      { name: 'Outcomes', title: 'Agree three outcomes', target: 6, pool: ['Leadership outcomes session', 'Outcome measures baseline', 'Stakeholder interviews', 'Outcome one-pager', 'Success metrics sign-off', 'Outcome review cadence', 'Priorities trade-off workshop'] },
      { name: 'Alignment', title: 'Align leaders on priorities', target: 7, pool: ['Exec alignment session', 'One shared priority list', 'Stop-doing list', 'Quarterly outcome review', 'Decision log', 'Roadmap reset', 'Outcome language guide'] },
      { name: 'Measures', title: 'Put a number on every outcome', target: 7, pool: ['Baseline the metrics', 'Outcome measures dashboard', 'Data source mapping', 'Targets and thresholds', 'Weekly measure check-in', 'Leading indicators', 'Name a measure owner'] }
    ],
    o2: [
      { name: 'Ready', title: 'Make the backlog ready', target: 6, pool: ['Backlog in your own tools', 'Refine the top 20 items', 'Definition of ready', 'Slice big epics', 'Acceptance criteria templates', 'Estimate and sequence', 'Dependency map'] },
      { name: 'Linked', title: 'Link every item to an outcome', target: 7, pool: ['Link work to outcomes', 'Outcome tags in your tool', 'Retire work with no outcome', 'Weekly backlog triage', 'Outcome-based prioritising', 'Linked-work report', 'Backlog health check'] },
      { name: 'Adoption', title: 'Teams using it every week', target: 7, pool: ['Team training session', 'A champion in each squad', 'Ways of working guide', 'Weekly office hours', 'Usage dashboard', 'Adoption check-ins', 'Hand-over playbook'] }
    ],
    o3: [
      { name: 'Pace', title: 'Deliver at the pace you need', target: 5, pool: ['Throughput baseline', 'Lead time report', 'Delivery forecast', 'Flow metrics dashboard', 'Blocker review', 'Cycle time breakdown', 'Weekly delivery review'] },
      { name: 'Forecast', title: 'Forecast with confidence', target: 7, pool: ['Monte Carlo forecast', 'Release date confidence', 'Capacity model', 'Scope vs date trade-off', 'Forecast in your tool', 'Risk burn-up', 'Stakeholder update pack'] },
      { name: 'Capability', title: 'Leave capability you keep', target: 7, pool: ['Coach the team leads', 'Reporting you own', 'Runbook for the metrics', 'Train the next owner', 'Tooling handed over', 'Quarterly health check', 'Momentum follow-up'] }
    ]
  };
  /* the measure each outcome moves as work ships; b < a means it comes down */
  var METRIC = {
    'Outcomes': { l: 'outcomes agreed', a: 0, b: 3, f: 'num' }, 'Alignment': { l: 'leaders aligned', a: 40, b: 100, f: 'pct' }, 'Measures': { l: 'outcomes measured', a: 0, b: 100, f: 'pct' },
    'Ready': { l: 'items ready', a: 12, b: 80, f: 'pct' }, 'Linked': { l: 'work linked', a: 35, b: 100, f: 'pct' }, 'Adoption': { l: 'weekly active', a: 5, b: 90, f: 'pct' },
    'Pace': { l: 'lead time', a: 21, b: 7, f: 'days' }, 'Forecast': { l: 'forecast accuracy', a: 50, b: 90, f: 'pct' }, 'Capability': { l: 'self-run reviews', a: 0, b: 6, f: 'num' }
  };
  var FMT = {
    pct: function (v) { return Math.round(v) + '%'; }, num: function (v) { return String(Math.round(v)); },
    gbp: function (v) { return '£' + Math.round(v) + 'k'; }, k: function (v) { return Math.round(v) + 'k'; },
    days: function (v) { return (Math.round(v * 10) / 10).toFixed(1) + ' days'; }
  };
  var SHARED = ['Adoption coaching', 'Shared metrics glossary', 'Reporting pack', 'Exec read-out', 'Playbook for your team', 'Working in your own tools', 'Fortnightly check-in'];
  var UNLINKED = ['Slide deck nobody reads', 'Another status meeting', 'Tool migration, no goal', 'Rename the sprints', 'Re-skin the dashboard', 'Custom-built tracker'];
  var SLOTS = ['o1', 'o2', 'o3'];
  var ti = { o1: 0, o2: 0, o3: 0 };
  var done = { o1: 4, o2: 3, o3: 2 };
  var won = {};

  var SEED = [
    ['b', ['o3'], 'Delivery forecast'], ['b', [], 'Slide deck nobody reads'], ['b', ['o1', 'o2'], 'Adoption coaching'], ['b', ['o2'], 'Definition of ready'],
    ['d', ['o1'], 'Outcome measures baseline'], ['d', ['o2'], 'Refine the top 20 items'], ['d', ['o3'], 'Lead time report'], ['d', [], 'Another status meeting'],
    ['r', ['o1'], 'Leadership outcomes session'], ['r', ['o2', 'o3'], 'Reporting pack'], ['r', [], 'Rename the sprints'],
    ['x', ['o2'], 'Backlog in your own tools'], ['x', ['o1'], 'Stakeholder interviews'], ['x', [], 'Tool migration, no goal'], ['x', ['o3'], 'Throughput baseline']
  ];

  var order = ['b', 'd', 'r', 'x'];
  var COLN = { b: 'Backlog', d: 'In Progress', r: 'In Review', x: 'Done' };
  var cols = { b: [], d: [], r: [], x: [] };
  var box = {}, colN = {};
  order.forEach(function (k) {
    box[k] = root.querySelector('[data-col="' + k + '"] .col-cards');
    colN[k] = root.querySelector('[data-col="' + k + '"] .col-n');
  });
  var btn = {};
  [].forEach.call(root.querySelectorAll('.o'), function (b) { btn[b.dataset.o] = b; });
  var svg = root.querySelector('.ob-svg');
  var live = root.querySelector('.ob-sr');
  var seq = 140, busy = false, lastUser = 0, drag = null, picked = null, suppress = false;

  function theme(s) { return THEMES[s][ti[s]]; }
  function nameOf(s) { return s === 'u' ? 'No outcome' : theme(s).name; }
  function all() { return order.reduce(function (a, k) { return a.concat(cols[k]); }, []); }
  function colOf(c) { return order.filter(function (k) { return cols[k].indexOf(c) > -1; })[0]; }
  function byEl(el) { return all().filter(function (c) { return c.el === el; })[0]; }
  function serves(c, s) { return s === 'u' ? c.os.length === 0 : c.os.indexOf(s) > -1; }
  function rnd(a) { return a[Math.floor(Math.random() * a.length)]; }
  function onBoard(t) { return all().some(function (c) { return c.t === t; }); }
  function primary(c) { return c.os.length ? 'var(--' + c.os[0] + ')' : 'var(--muted)'; }
  function label(c) {
    var n = c.os.length ? c.os.map(nameOf).join(' and ') : 'no outcome';
    c.el.setAttribute('aria-label', c.t + ', serves ' + n + ', in ' + COLN[colOf(c)] + '. Arrow keys move it between columns.');
  }

  /* ---------- cards ---------- */
  function refresh(c, animate) {
    var el = c.el;
    el.dataset.o = c.os[0] || 'u';
    if (c.os.length > 1) el.setAttribute('data-multi', ''); else el.removeAttribute('data-multi');
    el.style.setProperty('--c', primary(c));
    el.style.setProperty('--c1', primary(c));
    el.style.setProperty('--c2', c.os[1] ? 'var(--' + c.os[1] + ')' : primary(c));
    var chip = el.querySelector('.kc-chip'); chip.textContent = '';
    (c.os.length ? c.os : ['u']).forEach(function (s) {
      var i = document.createElement('i');
      if (s !== 'u') i.style.background = 'var(--' + s + ')';
      chip.appendChild(i);
    });
    chip.appendChild(document.createTextNode(c.os.length ? c.os.map(nameOf).join(' + ') : 'No outcome'));
    var t = el.querySelector('.kc-t');
    if (t.textContent !== c.t) {
      t.textContent = c.t;
      if (animate && !reduce) t.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 500 });
    }
  }
  function make(os, t) {
    seq++; if (seq > 899) seq = 141;
    var el = document.createElement('article');
    el.className = 'kc'; el.tabIndex = 0;
    var top = document.createElement('div'); top.className = 'kc-top';
    var id = document.createElement('span'); id.className = 'kc-id'; id.textContent = 'AO-' + seq;
    var chip = document.createElement('span'); chip.className = 'kc-chip';
    top.appendChild(id); top.appendChild(chip);
    var p = document.createElement('p'); p.className = 'kc-t';
    el.appendChild(top); el.appendChild(p);
    var c = { os: os.slice(), t: t, el: el };
    refresh(c);
    return c;
  }
  function freeTitle(pool) {
    var free = pool.filter(function (t) { return !onBoard(t); });
    return rnd(free.length ? free : pool);
  }
  function spawnCard() {
    var r = Math.random();
    if (r < 0.24) return make([], freeTitle(UNLINKED));
    if (r < 0.42) {
      var a = rnd(SLOTS), b = rnd(SLOTS.filter(function (s) { return s !== a; }));
      return make([a, b], freeTitle(SHARED));
    }
    var s = rnd(SLOTS);
    return make([s], freeTitle(theme(s).pool));
  }

  SEED.forEach(function (s) {
    var c = make(s[1], s[2]);
    cols[s[0]].push(c);
    box[s[0]].appendChild(c.el);
  });

  /* ---------- little charts on the tiles ---------- */
  var W = 86, TOP = 3, H = 24;
  function chartHTML(id) {
    return '<span class="o-v"></span><span class="o-vl"></span>' +
      '<svg class="o-spark" width="88" height="30" viewBox="0 0 88 30" aria-hidden="true"><defs><linearGradient id="g-' + id + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" style="stop-color:var(--sc);stop-opacity:.4"/><stop offset="1" style="stop-color:var(--sc);stop-opacity:0"/></linearGradient></defs>' +
      '<line class="sg" x1="1" y1="' + TOP + '" x2="87" y2="' + TOP + '"/><path class="sa" fill="url(#g-' + id + ')"/><path class="sl"/><circle class="sd" r="3"/></svg>';
  }
  Object.keys(btn).forEach(function (k) {
    var w = document.createElement('span'); w.className = 'o-c'; w.innerHTML = chartHTML(k); btn[k].appendChild(w);
  });
  function smooth(p) {
    if (p.length < 2) return '';
    var d = 'M' + p[0].x + ',' + p[0].y;
    for (var i = 1; i < p.length - 1; i++) d += ' Q' + p[i].x + ',' + p[i].y + ' ' + (p[i].x + p[i + 1].x) / 2 + ',' + (p[i].y + p[i + 1].y) / 2;
    var l = p[p.length - 1];
    return d + ' L' + l.x + ',' + l.y;
  }
  function paint(k, pts, dd) {
    var t = btn[k], l = pts[pts.length - 1], d = dd !== undefined ? dd : smooth(pts);
    t.querySelector('.sl').setAttribute('d', d);
    t.querySelector('.sa').setAttribute('d', d ? d + ' L' + l.x + ',29 L' + pts[0].x + ',29 Z' : '');
    var c = t.querySelector('.sd'); c.setAttribute('cx', l.x); c.setAttribute('cy', l.y);
  }
  /* cumulative progress after each delivered card; steps are uneven, like real changes landing */
  function stepsOf(s) {
    var n = theme(s).target, w = [], t = 0, i, r;
    for (i = 1; i <= n; i++) { r = Math.abs(Math.sin(i * 12.9898 + ti[s] * 7.1 + s.charCodeAt(1) * 3.3) * 43758.5453) % 1; w.push(0.55 + r); t += w[i - 1]; }
    var c = [0], a = 0;
    w.forEach(function (x) { a += x; c.push(a / t); });
    return c;
  }
  function drawSpark(s) {
    var th = theme(s), m = METRIC[th.name], n = th.target, dn = Math.min(done[s], n), c = stepsOf(s);
    var lo = Math.min(m.a, m.b), hi = Math.max(m.a, m.b), down = m.b < m.a;
    function yOf(p) { var v = m.a + (m.b - m.a) * p; return TOP + H * (1 - (v - lo) / (hi - lo)); }
    var pts = [], d = '';
    for (var i = 0; i <= dn; i++) {
      pts.push({ x: 1 + W * (i / n), y: yOf(c[i]) });
      d += i === 0 ? 'M' + pts[0].x + ',' + pts[0].y : ' H' + pts[i].x + ' V' + pts[i].y;
    }
    paint(s, pts, dn > 0 ? d : '');
    var t = btn[s], goal = t.querySelector('.sg'), gy = down ? TOP + H : TOP;
    goal.setAttribute('y1', gy); goal.setAttribute('y2', gy);
    var v = t.querySelector('.o-v');
    v.textContent = FMT[m.f](m.a + (m.b - m.a) * c[dn]);
    v.dataset.d = down ? 'down' : 'up';
    t.querySelector('.o-vl').textContent = m.l;
  }
  /* value lost: money burned on work that serves no outcome keeps climbing */
  var lost = 18, lostH = [10, 11.2, 12.1, 13.6, 14.4, 15.9, 17, 18];
  function drawLost() {
    var mn = Math.min.apply(null, lostH), mx = Math.max.apply(null, lostH), rg = Math.max(6, mx - mn), pts = lostH.map(function (v, i) {
      return { x: 1 + W * (i / Math.max(1, lostH.length - 1)), y: TOP + H * (1 - (v - mn) / rg) };
    });
    paint('u', pts);
    btn.u.querySelector('.o-v').textContent = '£' + Math.round(lost) + 'k';
    btn.u.querySelector('.o-vl').textContent = 'spent, no outcome';
  }
  function burn() {
    var live = all().filter(function (c) { return !c.os.length && colOf(c) !== 'b'; }).length;
    lost += 0.6 + 0.9 * live * Math.random() + 0.4 * Math.random();
    if (lost >= 100) { lost = 7; lostH = [7]; }
    lostH.push(lost); if (lostH.length > 20) lostH.shift();
    drawLost();
  }

  /* ---------- tiles, stats, wins ---------- */
  function renderTiles() {
    SLOTS.forEach(function (s) { btn[s].querySelector('.o-t').textContent = theme(s).title; });
  }
  var lastDone = {};
  function stats() {
    SLOTS.forEach(function (s) {
      var th = theme(s), inflight = 0;
      cols.d.concat(cols.r).forEach(function (c) { if (serves(c, s)) inflight++; });
      var m = btn[s].querySelector('.o-m');
      if (won[s]) {
        m.textContent = '✓ Outcome achieved';
      } else {
        m.innerHTML = '<b></b>/' + th.target + ' shipped · ' + inflight + ' in flight';
        var b = m.querySelector('b');
        b.textContent = done[s];
        if (lastDone[s] !== undefined && done[s] > lastDone[s] && !reduce) b.classList.add('pop');
      }
      lastDone[s] = done[s];
      btn[s].querySelector('.o-bar b').style.setProperty('--p', Math.min(100, Math.round(100 * done[s] / th.target)) + '%');
      drawSpark(s);
      if (done[s] >= th.target && !won[s]) win(s);
    });
    var n = all().filter(function (c) { return !c.os.length; }).length;
    btn.u.querySelector('.o-m').textContent = n + (n === 1 ? ' card' : ' cards') + ' on this board';
    order.forEach(function (k) { colN[k].textContent = cols[k].length; });
    all().forEach(label);
  }
  function win(s) {
    won[s] = true;
    btn[s].classList.add('won');
    btn[s].querySelector('.o-m').textContent = '✓ Outcome achieved';
    if (live) live.textContent = 'Outcome achieved: ' + theme(s).title;
    setTimeout(function () { rotate(s); }, reduce ? 1500 : 3600);
  }
  function rotate(s) {
    ti[s] = (ti[s] + 1) % THEMES[s].length;
    done[s] = 0; lastDone[s] = 0; won[s] = false;
    btn[s].classList.remove('won');
    var t = btn[s].querySelector('.o-t');
    t.textContent = theme(s).title;
    if (!reduce) t.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.2,.8,.2,1)' });
    var gone = [];
    all().forEach(function (c) {
      if (c.os.indexOf(s) < 0) return;
      if (c.os.length > 1) { c.os = c.os.filter(function (x) { return x !== s; }); refresh(c, true); return; }
      if (colOf(c) === 'x') { gone.push(c); return; }
      c.t = freeTitle(theme(s).pool); refresh(c, true);
    });
    if (gone.length) {
      gone.forEach(function (c) { if (!reduce) c.el.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.92)' }], { duration: 300, fill: 'forwards' }); });
      setTimeout(function () {
        flip(function () { gone.forEach(function (c) { var i = cols.x.indexOf(c); if (i > -1) cols.x.splice(i, 1); c.el.remove(); }); });
      }, reduce ? 0 : 310);
    }
    all().forEach(function (c) { if (c.os.length > 1) refresh(c); });
    stats();
    apply();
  }

  /* ---------- FLIP move ---------- */
  function flip(mutate, over) {
    var first = new Map();
    all().forEach(function (c) { first.set(c, (over && over.get(c)) || c.el.getBoundingClientRect()); });
    mutate();
    if (!reduce) {
      all().forEach(function (c) {
        var f = first.get(c); if (!f) return;
        var l = c.el.getBoundingClientRect();
        var dx = f.left - l.left, dy = f.top - l.top;
        if (dx || dy) c.el.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 560, easing: 'cubic-bezier(.2,.8,.2,1)' });
      });
    }
    stats();
    setTimeout(function () { lines(fs()); }, 600);
  }
  /* shipped count follows cards entering and leaving Done */
  function track(c, from, to) {
    if (to === 'x' && from !== 'x') c.os.forEach(function (s) { done[s]++; });
    if (from === 'x' && to !== 'x') c.os.forEach(function (s) { done[s] = Math.max(0, done[s] - 1); });
  }
  function move(c, from, to) {
    cols[from].splice(cols[from].indexOf(c), 1);
    cols[to].push(c);
    box[to].appendChild(c.el);
    track(c, from, to);
  }
  /* move a card anywhere (drag, keyboard, tap) */
  function moveTo(c, to, idx, rect) {
    var from = colOf(c);
    lastUser = Date.now();
    flip(function () {
      cols[from].splice(cols[from].indexOf(c), 1);
      if (idx == null || idx > cols[to].length) idx = cols[to].length;
      cols[to].splice(idx, 0, c);
      var next = cols[to][idx + 1];
      box[to].insertBefore(c.el, next ? next.el : null);
      track(c, from, to);
    }, rect ? new Map([[c, rect]]) : null);
    if (live && from !== to) live.textContent = c.t + ' moved to ' + COLN[to];
  }

  function tick() {
    var acts = [];
    if (cols.x.length >= 4) acts.push('retire');
    if (cols.r.length && cols.x.length < 4) acts.push('rd');
    if (cols.d.length && cols.r.length < 3) acts.push('dr');
    if (cols.b.length && cols.d.length < 4) acts.push('bd');
    if (cols.b.length < 4) acts.push('spawn');
    if (!acts.length) return;
    var a = rnd(acts);
    if (a === 'retire') {
      var c = cols.x[0];
      busy = true;
      if (!reduce) c.el.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.92)' }], { duration: 280, fill: 'forwards' });
      setTimeout(function () {
        try { flip(function () { var i = cols.x.indexOf(c); if (i > -1) cols.x.splice(i, 1); c.el.remove(); }); }
        finally { busy = false; }
      }, 290);
    } else if (a === 'spawn') {
      var n = spawnCard();
      flip(function () { cols.b.push(n); box.b.appendChild(n.el); });
      if (!reduce) n.el.animate([{ opacity: 0, transform: 'translateY(12px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' });
    } else {
      var from = { rd: 'r', dr: 'd', bd: 'b' }[a], to = { rd: 'x', dr: 'r', bd: 'd' }[a];
      flip(function () { move(cols[from][0], from, to); });
    }
  }

  /* ---------- focus + connectors ---------- */
  var hoverSlot = null, hoverCard = null, pinned = null, pinnedCard = null;
  function cardFocus(c) { return { slots: c.os.length ? c.os.slice() : ['u'], card: c }; }
  function fs() {
    if (hoverCard) return cardFocus(hoverCard);
    if (hoverSlot) return { slots: [hoverSlot], card: null };
    if (pinnedCard) return cardFocus(pinnedCard);
    if (pinned) return { slots: [pinned], card: null };
    return null;
  }
  /* a focused card lights only itself and its outcome; a focused outcome lights all the work serving it */
  function isLit(c, f) { return f.card ? c === f.card : f.slots.some(function (s) { return serves(c, s); }); }

  function lines(f) {
    svg.innerHTML = '';
    if (!f || window.innerWidth <= 980) return;
    var rr = root.getBoundingClientRect();
    var NS = 'http://www.w3.org/2000/svg';
    var made = [], k = 0;
    f.slots.forEach(function (s) {
      var u = s === 'u';
      var br = btn[s].getBoundingClientRect();
      var x1 = br.left + br.width / 2 - rr.left, y1 = br.bottom - rr.top - 2;
      var targets = f.card ? (serves(f.card, s) ? [f.card] : []) : all().filter(function (c) { return serves(c, s); });
      targets.forEach(function (c) {
        var r = c.el.getBoundingClientRect();
        var x2 = r.left + r.width / 2 - rr.left, y2 = r.top - rr.top - 3;
        var my = (y1 + y2) / 2;
        var d = 'M' + x1 + ',' + y1 + ' C' + x1 + ',' + my + ' ' + x2 + ',' + my + ' ' + x2 + ',' + y2;
        var col = u ? 'var(--warn)' : 'var(--' + s + ')';
        (u ? ['core dash'] : ['glow', 'core']).forEach(function (cls) {
          var p = document.createElementNS(NS, 'path');
          p.setAttribute('d', d); p.setAttribute('class', cls); p.setAttribute('stroke', col);
          if (!u) p.setAttribute('pathLength', '1');
          p.dataset.i = k; svg.appendChild(p); made.push(p);
        });
        var dot = document.createElementNS(NS, 'circle');
        dot.setAttribute('cx', x2); dot.setAttribute('cy', y2); dot.setAttribute('r', 3); dot.setAttribute('fill', col);
        dot.dataset.i = k; svg.appendChild(dot); made.push(dot);
        k++;
      });
    });
    void svg.getBoundingClientRect();
    made.forEach(function (p) {
      if (!reduce) p.style.transitionDelay = (p.dataset.i * 60) + 'ms';
      p.classList.add('go');
    });
  }

  function apply() {
    if (hoverCard && !colOf(hoverCard)) hoverCard = null;
    if (pinnedCard && !colOf(pinnedCard)) pinnedCard = null;
    var f = fs();
    root.classList.toggle('has-focus', !!f);
    all().forEach(function (c) {
      var on = !!f && isLit(c, f), cc = primary(c);
      if (on && f.slots.length === 1 && c.os.length > 1 && serves(c, f.slots[0])) cc = 'var(--' + f.slots[0] + ')';
      c.el.classList.toggle('lit', on);
      c.el.style.setProperty('--c', cc);
    });
    Object.keys(btn).forEach(function (k) {
      btn[k].classList.toggle('lit', !!f && f.slots.indexOf(k) > -1);
      btn[k].setAttribute('aria-pressed', String(pinned === k));
    });
    lines(f);
  }
  function setHov(slot, card) {
    if (hoverSlot === slot && hoverCard === card) return;
    hoverSlot = slot; hoverCard = card; apply();
  }
  function togglePin(id) { pinned = pinned === id ? null : id; pinnedCard = null; apply(); }

  Object.keys(btn).forEach(function (k) {
    var b = btn[k];
    b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') setHov(k, null); });
    b.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') setHov(null, null); });
    b.addEventListener('focus', function () { if (b.matches(':focus-visible')) setHov(k, null); });
    b.addEventListener('blur', function () { setHov(null, null); });
    b.addEventListener('click', function () { togglePin(k); });
  });
  var board = root.querySelector('.ob-board');
  board.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse' || (drag && drag.on)) return;
    var k = e.target.closest('.kc');
    setHov(null, k ? byEl(k) : null);
    if (k) {
      var r = k.getBoundingClientRect();
      k.style.setProperty('--cx', (e.clientX - r.left) + 'px');
      k.style.setProperty('--cy', (e.clientY - r.top) + 'px');
    }
  });
  board.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') setHov(null, null); });

  /* drag with the mouse */
  function colAt(x, y) { var el = document.elementFromPoint(x, y); return el && el.closest ? el.closest('.col') : null; }
  function dropIndex(to, c, y) {
    var n = 0;
    cols[to].forEach(function (o) { if (o === c) return; var r = o.el.getBoundingClientRect(); if (r.top + r.height / 2 < y) n++; });
    return n;
  }
  function endDrag(e, cancel) {
    var d = drag; drag = null;
    root.classList.remove('dragging');
    [].forEach.call(root.querySelectorAll('.col.drop'), function (x) { x.classList.remove('drop'); });
    if (!d || !d.on) return;
    suppress = true; setTimeout(function () { suppress = false; }, 0);
    var c = d.c, rect = c.el.getBoundingClientRect();
    c.el.classList.remove('dragging'); c.el.style.transform = '';
    var from = colOf(c), col = cancel ? null : colAt(e.clientX, e.clientY);
    var to = col ? col.dataset.col : from;
    moveTo(c, to, col ? dropIndex(to, c, e.clientY) : cols[from].indexOf(c), rect);
  }
  board.addEventListener('pointerdown', function (e) {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    var k = e.target.closest('.kc'); if (!k) return;
    drag = { c: byEl(k), x: e.clientX, y: e.clientY, on: false, id: e.pointerId };
  });
  window.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.hypot(dx, dy) < 6) return;
      drag.on = true; hoverSlot = null; hoverCard = null;
      drag.c.el.classList.add('dragging'); root.classList.add('dragging');
      apply();
    }
    drag.c.el.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    var col = colAt(e.clientX, e.clientY);
    [].forEach.call(root.querySelectorAll('.col'), function (x) { x.classList.toggle('drop', x === col); });
  });
  window.addEventListener('pointerup', function (e) { if (drag && e.pointerId === drag.id) endDrag(e, false); });
  window.addEventListener('pointercancel', function (e) { if (drag && e.pointerId === drag.id) endDrag(e, true); });

  /* touch: tap a card to pick it up, tap a column to drop it */
  function putDown() { if (picked) picked.el.classList.remove('picked'); picked = null; root.classList.remove('has-pick'); }
  function pickUp(c) { putDown(); picked = c; c.el.classList.add('picked'); root.classList.add('has-pick'); }
  board.addEventListener('click', function (e) {
    if (suppress) return;
    var k = e.target.closest('.kc'), col = e.target.closest('.col');
    if (picked && col && !k) { var m = picked; putDown(); moveTo(m, col.dataset.col); return; }
    if (k) {
      var c = byEl(k);
      pinnedCard = pinnedCard === c ? null : c; pinned = null; apply();
      if (e.pointerType === 'touch' || e.pointerType === 'pen') { if (pinnedCard === c) pickUp(c); else putDown(); }
    }
  });
  board.addEventListener('focusin', function (e) {
    var k = e.target.closest && e.target.closest('.kc');
    if (k && k.matches(':focus-visible')) setHov(null, byEl(k));
  });
  board.addEventListener('focusout', function (e) { if (e.target.closest && e.target.closest('.kc')) setHov(null, null); });
  /* keyboard: arrow keys move the focused card between columns */
  board.addEventListener('keydown', function (e) {
    var k = e.target.closest && e.target.closest('.kc'); if (!k) return;
    var c = byEl(k), i = order.indexOf(colOf(c)), n;
    if (e.key === 'ArrowRight') n = i + 1; else if (e.key === 'ArrowLeft') n = i - 1; else return;
    if (n < 0 || n > 3) return;
    e.preventDefault(); moveTo(c, order[n]); c.el.focus();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (drag && drag.on) endDrag(e, true);
    putDown();
    if (pinned || pinnedCard) { pinned = null; pinnedCard = null; apply(); }
  });
  document.addEventListener('click', function (e) { if ((pinned || pinnedCard) && !root.contains(e.target)) { pinned = null; pinnedCard = null; apply(); } });

  /* spotlight */
  var raf = 0;
  root.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse' || raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      var r = root.getBoundingClientRect();
      root.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      root.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  });
  var rz = 0;
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { lines(fs()); }, 120); });

  /* ---------- autoplay ---------- */
  var hot = false, vis = false, paused = false;
  root.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') hot = true; });
  root.addEventListener('pointerleave', function () { hot = false; });
  root.addEventListener('focusin', function () { hot = true; });
  root.addEventListener('focusout', function () { hot = false; });
  if (reduce) { paused = true; root.classList.add('paused'); }

  setInterval(function () {
    if (reduce || paused || hot || pinned || pinnedCard || busy || drag || !vis || document.hidden || Date.now() - lastUser < 7000) return;
    try { tick(); burn(); } catch (err) { busy = false; if (window.console) console.warn('board tick', err); }
  }, 3000);

  var entered = false;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      vis = es[0].isIntersecting;
      if (vis && !entered) {
        entered = true;
        if (!reduce) all().forEach(function (c, i) {
          c.el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: i * 45, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
        });
      }
    }, { threshold: 0.25 }).observe(root);
  } else { vis = true; }

  /* "in weeks": a week ruler fills. */
  function running() { return !(reduce || paused || hot || pinned || pinnedCard || drag || !vis || document.hidden); }
  var wk = [].slice.call(root.querySelectorAll('.ob-weeks i')), wfill = root.querySelector('.ob-weeks u'), prog = 0;
  function ruler(w) {
    wfill.style.width = Math.min(100, w) + '%';
    wk.forEach(function (el, i) { el.classList.toggle('on', w >= i * 33.3 - 0.01); });
  }
  if (reduce) ruler(100);
  else {
    ruler(0);
    setInterval(function () { if (!running()) return; prog = (prog + 0.5) % 108; ruler(prog); }, 200);
  }

  renderTiles();
  stats();
  drawLost();
  apply();
})();
