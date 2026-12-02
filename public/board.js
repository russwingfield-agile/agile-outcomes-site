/* Outcome board: illustrative kanban. Hover or tap an outcome to trace the work serving it. */
(function () {
  'use strict';
  var root = document.getElementById('ob');
  if (!root) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var NAMES = { o1: 'Onboarding', o2: 'Renewals', o3: 'Germany', u: 'No outcome' };
  var BASE = { o1: 6, o2: 4, o3: 3 };
  var POOL = {
    o1: ['Self-serve account setup', 'Guided data import', 'Welcome checklist', 'Automated ID check', 'In-app progress tracker', 'Remove manual approval step'],
    o2: ['Renewal reminder emails', 'Usage health score', 'One-click renewal flow', 'Account manager alerts', 'Annual plan discount', 'Churn-risk dashboard'],
    o3: ['German language pack', 'GDPR consent flow', 'EUR pricing and VAT', 'Local payment methods', 'Legal pages in German', 'Frankfurt data hosting'],
    u: ['Refactor legacy reports', 'Upgrade build tooling', 'Tweak footer layout', 'Rewrite admin help text']
  };
  var SEED = [
    ['b', 'o3', 'GDPR consent flow'], ['b', 'u', 'Refactor legacy reports'], ['b', 'o2', 'Churn-risk dashboard'],
    ['d', 'o1', 'Guided data import'], ['d', 'o2', 'One-click renewal flow'], ['d', 'o3', 'EUR pricing and VAT'],
    ['r', 'o1', 'Self-serve account setup'], ['r', 'o3', 'German language pack'],
    ['x', 'o2', 'Renewal reminder emails'], ['x', 'o1', 'Welcome checklist'], ['x', 'u', 'Upgrade build tooling']
  ];

  var order = ['b', 'd', 'r', 'x'];
  var cols = { b: [], d: [], r: [], x: [] };
  var box = {}, colN = {};
  order.forEach(function (k) {
    box[k] = root.querySelector('[data-col="' + k + '"] .col-cards');
    colN[k] = root.querySelector('[data-col="' + k + '"] .col-n');
  });
  var btn = {};
  [].forEach.call(root.querySelectorAll('.o'), function (b) { btn[b.dataset.o] = b; });
  var svg = root.querySelector('.ob-svg');
  var retired = { o1: 0, o2: 0, o3: 0 };
  var seq = 140, busy = false;

  function all() { return order.reduce(function (a, k) { return a.concat(cols[k]); }, []); }
  var COLN = { b: 'Backlog', d: 'Doing', r: 'Review', x: 'Done' };
  var lastUser = 0, drag = null, picked = null, suppress = false;
  var live = root.querySelector('.ob-sr');
  function colOf(c) { return order.filter(function (k) { return cols[k].indexOf(c) > -1; })[0]; }
  function byEl(el) { return all().filter(function (c) { return c.el === el; })[0]; }
  function label(c) { c.el.setAttribute('aria-label', c.t + ', ' + NAMES[c.o] + ', in ' + COLN[colOf(c)] + '. Arrow keys move it between columns.'); }

  function make(o, t) {
    seq++;
    var el = document.createElement('article');
    el.className = 'kc';
    el.dataset.o = o;
    el.tabIndex = 0;
    el.style.setProperty('--c', o === 'u' ? 'var(--muted)' : 'var(--' + o + ')');
    var top = document.createElement('div'); top.className = 'kc-top';
    var id = document.createElement('span'); id.className = 'kc-id'; id.textContent = 'AO-' + seq;
    var chip = document.createElement('span'); chip.className = 'kc-chip';
    var dot = document.createElement('i'); chip.appendChild(dot); chip.appendChild(document.createTextNode(NAMES[o]));
    top.appendChild(id); top.appendChild(chip);
    var p = document.createElement('p'); p.className = 'kc-t'; p.textContent = t;
    el.appendChild(top); el.appendChild(p);
    return { o: o, t: t, el: el };
  }

  function onBoard(t) { return all().some(function (c) { return c.t === t; }); }
  function pick() {
    var r = Math.random();
    var o = r < 0.16 ? 'u' : ['o1', 'o2', 'o3'][Math.floor(Math.random() * 3)];
    var free = POOL[o].filter(function (t) { return !onBoard(t); });
    if (!free.length) return pick();
    return make(o, free[Math.floor(Math.random() * free.length)]);
  }

  SEED.forEach(function (s) {
    var c = make(s[1], s[2]);
    cols[s[0]].push(c);
    box[s[0]].appendChild(c.el);
  });

  /* ---------- stats ---------- */
  var lastShipped = {};
  function stats() {
    ['o1', 'o2', 'o3'].forEach(function (o) {
      var shipped = BASE[o] + retired[o], inflight = 0, queued = 0;
      cols.x.forEach(function (c) { if (c.o === o) shipped++; });
      cols.d.concat(cols.r).forEach(function (c) { if (c.o === o) inflight++; });
      cols.b.forEach(function (c) { if (c.o === o) queued++; });
      var m = btn[o].querySelector('.o-m');
      m.innerHTML = '<b></b> shipped · ' + inflight + ' in flight';
      var b = m.querySelector('b');
      b.textContent = shipped;
      if (lastShipped[o] !== undefined && shipped > lastShipped[o] && !reduce) { b.classList.add('pop'); }
      lastShipped[o] = shipped;
      btn[o].querySelector('.o-bar b').style.setProperty('--p', Math.round(100 * shipped / (shipped + inflight + queued)) + '%');
    });
    var n = all().filter(function (c) { return c.o === 'u'; }).length;
    btn.u.querySelector('.o-m').textContent = n + (n === 1 ? ' card' : ' cards') + ' on this board';
    order.forEach(function (k) { colN[k].textContent = cols[k].length; });
    all().forEach(label);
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
    setTimeout(function () { lines(focusId()); }, 600);
  }
  function move(c, from, to) {
    cols[from].splice(cols[from].indexOf(c), 1);
    cols[to].push(c);
    box[to].appendChild(c.el);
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
    }, rect ? new Map([[c, rect]]) : null);
    if (live && from !== to) live.textContent = c.t + ' moved to ' + COLN[to];
  }

  function tick() {
    var acts = [];
    if (cols.x.length >= 3) acts.push('retire');
    if (cols.r.length && cols.x.length < 3) acts.push('rd');
    if (cols.d.length && cols.r.length < 2) acts.push('dr');
    if (cols.b.length && cols.d.length < 3) acts.push('bd');
    if (cols.b.length < 3) acts.push('spawn');
    if (!acts.length) return;
    var a = acts[Math.floor(Math.random() * acts.length)];
    if (a === 'retire') {
      var c = cols.x[0];
      busy = true;
      c.el.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.92)' }], { duration: 280, fill: 'forwards' });
      setTimeout(function () {
        flip(function () { cols.x.shift(); c.el.remove(); if (c.o !== 'u') retired[c.o]++; });
        busy = false;
      }, 290);
    } else if (a === 'spawn') {
      var n = pick();
      flip(function () { cols.b.push(n); box.b.appendChild(n.el); });
      if (!reduce) n.el.animate([{ opacity: 0, transform: 'translateY(12px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' });
    } else {
      var from = { rd: 'r', dr: 'd', bd: 'b' }[a], to = { rd: 'x', dr: 'r', bd: 'd' }[a];
      flip(function () { move(cols[from][0], from, to); });
    }
  }

  /* ---------- focus + connectors ---------- */
  var hover = null, pinned = null;
  function focusId() { return pinned || hover; }

  function lines(f) {
    svg.innerHTML = '';
    if (!f || f === 'u' || window.innerWidth <= 980) return;
    var rr = root.getBoundingClientRect();
    var br = btn[f].getBoundingClientRect();
    var x1 = br.left + br.width / 2 - rr.left, y1 = br.bottom - rr.top - 2;
    var NS = 'http://www.w3.org/2000/svg';
    var made = [];
    all().forEach(function (c, i) {
      if (c.o !== f) return;
      var r = c.el.getBoundingClientRect();
      var x2 = r.left + r.width / 2 - rr.left, y2 = r.top - rr.top - 3;
      var my = (y1 + y2) / 2;
      var d = 'M' + x1 + ',' + y1 + ' C' + x1 + ',' + my + ' ' + x2 + ',' + my + ' ' + x2 + ',' + y2;
      var col = 'var(--' + f + ')';
      ['glow', 'core'].forEach(function (cls) {
        var p = document.createElementNS(NS, 'path');
        p.setAttribute('d', d); p.setAttribute('pathLength', '1'); p.setAttribute('class', cls); p.setAttribute('stroke', col);
        svg.appendChild(p); made.push(p);
      });
      var dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('cx', x2); dot.setAttribute('cy', y2); dot.setAttribute('r', 4); dot.setAttribute('fill', col);
      svg.appendChild(dot); made.push(dot);
    });
    void svg.getBoundingClientRect();
    made.forEach(function (p, i) {
      if (!reduce) p.style.transitionDelay = (Math.floor(i / 3) * 60) + 'ms';
      p.classList.add('go');
    });
  }

  function apply() {
    var f = focusId();
    root.classList.toggle('has-focus', !!f);
    all().forEach(function (c) { c.el.classList.toggle('lit', c.o === f); });
    Object.keys(btn).forEach(function (k) {
      btn[k].classList.toggle('lit', k === f);
      btn[k].setAttribute('aria-pressed', String(pinned === k));
    });
    lines(f);
  }
  function setHover(id) { if (hover === id) return; hover = id; apply(); }
  function togglePin(id) { pinned = pinned === id ? null : id; apply(); }

  Object.keys(btn).forEach(function (k) {
    var b = btn[k];
    b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') setHover(k); });
    b.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') setHover(null); });
    b.addEventListener('focus', function () { if (b.matches(':focus-visible')) setHover(k); });
    b.addEventListener('blur', function () { setHover(null); });
    b.addEventListener('click', function () { togglePin(k); });
  });
  var board = root.querySelector('.ob-board');
  board.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse' || (drag && drag.on)) return;
    var k = e.target.closest('.kc');
    setHover(k ? k.dataset.o : null);
    if (k) {
      var r = k.getBoundingClientRect();
      k.style.setProperty('--cx', (e.clientX - r.left) + 'px');
      k.style.setProperty('--cy', (e.clientY - r.top) + 'px');
    }
  });
  board.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') setHover(null); });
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
      drag.on = true; hover = null;
      drag.c.el.classList.add('dragging'); root.classList.add('dragging');
      apply();
    }
    drag.c.el.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    var col = colAt(e.clientX, e.clientY);
    [].forEach.call(root.querySelectorAll('.col'), function (x) { x.classList.toggle('drop', x === col); });
  });
  window.addEventListener('pointerup', function (e) { if (drag && e.pointerId === drag.id) endDrag(e, false); });
  window.addEventListener('pointercancel', function (e) { if (drag && e.pointerId === drag.id) endDrag(e, true); });

  /* tap to pick up, tap a column to drop (touch) */
  function unpick() { if (picked) picked.el.classList.remove('picked'); picked = null; root.classList.remove('has-pick'); }
  function pick(c) { unpick(); picked = c; c.el.classList.add('picked'); root.classList.add('has-pick'); }
  board.addEventListener('click', function (e) {
    if (suppress) return;
    var k = e.target.closest('.kc'), col = e.target.closest('.col');
    if (picked && col && !k) { var m = picked; unpick(); moveTo(m, col.dataset.col); return; }
    if (k) {
      var c = byEl(k); togglePin(c.o);
      if (e.pointerType === 'touch' || e.pointerType === 'pen') { if (picked === c) unpick(); else pick(c); }
    }
  });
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
    unpick();
    if (pinned) { pinned = null; apply(); }
  });
  document.addEventListener('click', function (e) { if (pinned && !root.contains(e.target)) { pinned = null; apply(); } });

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
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { lines(focusId()); }, 120); });

  /* ---------- autoplay ---------- */
  var hot = false, vis = false, paused = false;
  root.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') hot = true; });
  root.addEventListener('pointerleave', function () { hot = false; });
  root.addEventListener('focusin', function () { hot = true; });
  root.addEventListener('focusout', function () { hot = false; });
  var pb = root.querySelector('.ob-pause');
  function pauseLabel() {
    pb.setAttribute('aria-pressed', String(paused));
    pb.textContent = paused ? '▶ Play' : '❚❚ Pause';
    root.classList.toggle('paused', paused);
  }
  pb.addEventListener('click', function () { paused = !paused; pauseLabel(); });
  if (reduce) { paused = true; pb.hidden = true; root.classList.add('paused'); } else { pauseLabel(); }

  setInterval(function () {
    if (reduce || paused || hot || pinned || busy || drag || !vis || document.hidden || Date.now() - lastUser < 7000) return;
    tick();
  }, 2300);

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

  stats();
  apply();
})();
