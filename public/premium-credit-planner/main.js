// Planning view, 2027. State lives in memory only; every redraw is derived from (items, throughput) by lib/engine.js.
import { computeModel, SIZES, SIZE_THREADS, squadSequence } from './lib/engine.js';
import { MONTHS, MONTHS_SHORT, CATEGORY_NAMES, CATEGORY_GLYPH, dayMonth, weekOf, sizeLabel, describeChange } from './lib/format.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SHARP = 26; // the first 26 weeks (January to June) are drawn in full

let data, baselineState, state, model;
const ui = { selected: null, plotW: 1100 };
const L = { rowH: 70, laneTop: 34, laneH: 31, label: 272, later: 248, sharpPx: 28, fadedPx: 14 };
const refs = { rows: {} };

// ---- scale: the first six months get twice the width of the second six -------------------------------------------
const xOf = (pos) => (pos <= SHARP ? pos * L.sharpPx : SHARP * L.sharpPx + (pos - SHARP) * L.fadedPx);
const isFaded = (pos) => pos >= SHARP;

function layout() {
  const avail = $('#scroller').clientWidth - 40;
  ui.plotW = Math.max(1000, Math.floor(avail - L.label - L.later - 6));
  L.sharpPx = ui.plotW / (SHARP + (52 - SHARP) / 2);
  L.fadedPx = L.sharpPx / 2;
  const root = document.documentElement.style;
  root.setProperty('--plot-w', ui.plotW + 'px');
  root.setProperty('--row-h', L.rowH + 'px');
  root.setProperty('--label-w', L.label + 'px');
  root.setProperty('--later-w', L.later + 'px');
}

// ---- keyed DOM reconciler: elements persist so CSS transitions animate the reflow ---------------------------------------
function sync(container, specs) {
  const have = container._m || (container._m = new Map());
  const seen = new Set();
  for (const s of specs) {
    seen.add(s.key);
    let n = have.get(s.key);
    if (!n) { n = document.createElement(s.tag || 'div'); n.dataset.key = s.key; container.appendChild(n); have.set(s.key, n); }
    if (n.className !== s.cls) n.className = s.cls;
    for (const k in s.style) if (n.style[k] !== s.style[k]) n.style[k] = s.style[k];
    const attrs = s.attrs || {};
    for (const k in attrs) { if (attrs[k] === null) n.removeAttribute(k); else if (n.getAttribute(k) !== String(attrs[k])) n.setAttribute(k, attrs[k]); }
    const h = s.html || '';
    if (n._h !== h) { n.innerHTML = h; n._h = h; }
  }
  for (const [k, n] of have) if (!seen.has(k)) { n.remove(); have.delete(k); }
}

// ---- words about an item ---------------------------------------------------------------------------------------------
const itemById = (id) => state.items.find((i) => i.id === id);
const squadById = (id) => data.squads.find((s) => s.id === id);
const krById = (id) => data.keyResults.find((k) => k.id === id);

function finishText(it) {
  const r = model.sched.items[it.id];
  if (r.scheduled) return 'finishes ' + weekOf(data.calendar, r.finishWeek);
  return r.reason === 'excluded' ? 'excluded, in the Later lane' : r.reason === 'waits-on-later' ? 'waits on work in the Later lane' : 'not finished in 2027, in the Later lane';
}
function effectsText(it) {
  const parts = Object.entries(it.changes || {}).filter(([, v]) => v).map(([k, v]) => describeChange(krById(k), v));
  return parts.length ? parts.join(', ') : 'no predicted change to a key result';
}
function ariaLabel(it) {
  const dep = it.dependsOn && itemById(it.dependsOn);
  const r = model.sched.items[it.id];
  const bits = [it.title, sizeLabel(it.size), squadById(it.squad).name + ' squad', finishText(it)];
  if (it.status === 'in-play') bits.push('in play, ' + Math.min(it.done, SIZE_THREADS[it.size]) + ' threads done');
  if (dep) bits.push('needs ' + dep.title + (r.readyWeek != null && r.waiting.length ? ', ready ' + weekOf(data.calendar, r.readyWeek) : ''));
  bits.push(effectsText(it));
  return bits.join(', ');
}

// ---- header, markers, rows ---------------------------------------------------------------------------------------------
function monthStarts() {
  const starts = [];
  for (let m = 0; m < 12; m++) starts.push(data.calendar.findIndex((w) => w.month === m));
  starts.push(52);
  return starts;
}

function buildBoard() {
  const board = $('#board');
  board.className = 'board grid';
  board.innerHTML = '';
  refs.rows = {};
  const starts = monthStarts();
  const plotX = L.label;

  // header
  const corner = Object.assign(document.createElement('div'), { className: 'hdr corner', textContent: 'Squads' });
  corner.style.gridArea = '1 / 1';
  const hdr = document.createElement('div');
  hdr.className = 'hdr plot'; hdr.style.gridArea = '1 / 2';
  let h = '';
  for (let m = 0; m < 12; m++) {
    const x = xOf(starts[m]), w = xOf(starts[m + 1]) - x, faded = m >= 6;
    h += `<div class="month${faded ? ' faded' : ''}" style="left:${x}px;width:${w}px">${faded ? MONTHS_SHORT[m] : MONTHS[m]}</div>`;
  }
  for (let w = 0; w < SHARP; w++) {
    h += `<div class="wk" style="left:${xOf(w)}px;width:${L.sharpPx}px" aria-hidden="true">${+data.calendar[w].start.slice(8)}</div>`;
  }
  // holiday markers, grouped
  for (let w = 0; w < 52;) {
    const g = data.calendar[w].group;
    if (!g) { w++; continue; }
    let e = w; while (e + 1 < 52 && data.calendar[e + 1].group === g) e++;
    const faded = w >= SHARP;
    const x = xOf(w), width = xOf(e + 1) - x - 1;
    h += `<div class="mark${faded ? ' faded' : ''}" style="left:${x}px;width:${width}px" title="${esc(data.calendar.slice(w, e + 1).map((k) => k.label).filter((v, i, a) => a.indexOf(v) === i).join('; '))}">${faded && width < 60 ? '' : esc(g)}</div>`;
    w = e + 1;
  }
  h += `<div class="zonetag" style="left:${xOf(SHARP) + 8}px">Sketched from July: lighter, thinner, unlabelled</div>`;
  hdr.innerHTML = h;
  const laterHdr = Object.assign(document.createElement('div'), { className: 'hdr later-hdr' });
  laterHdr.style.gridArea = '1 / 3';
  board.append(corner, hdr, laterHdr);

  // squad rows
  data.squads.forEach((sq, i) => {
    const label = document.createElement('div');
    label.className = 'rowlabel'; label.style.gridArea = `${i + 2} / 1`;
    const max = 40;
    const pts = sq.trailing.map((v, k) => `${(k * 12 + 2).toFixed(1)},${(18 - (v / max) * 16).toFixed(1)}`).join(' ');
    const last = pts.split(' ').pop().split(',');
    label.innerHTML = `<span class="name" title="${esc(sq.name)}">${esc(sq.name)}</span>
      <span class="tp"><span><b data-tp="${sq.id}">${state.throughput[sq.id]}</b> threads a month</span>
      <svg class="spark" width="64" height="20" viewBox="0 0 64 20" role="img" aria-label="Threads finished each month, July to December 2026: ${sq.trailing.join(', ')}"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="${last[0]}" cy="${last[1]}" r="2.4" fill="currentColor"/></svg></span>
`;
    const plot = document.createElement('div');
    plot.className = 'rowplot plot'; plot.style.gridArea = `${i + 2} / 2`;
    const cap = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    cap.setAttribute('class', 'cap'); cap.setAttribute('width', ui.plotW); cap.setAttribute('height', 28);
    cap.setAttribute('role', 'img');
    const lane = document.createElement('div');
    lane.className = 'lane';
    plot.append(cap, lane);
    board.append(label, plot);
    refs.rows[sq.id] = { index: i, cap, lane, plot };
  });

  // later lane
  const later = document.createElement('div');
  later.className = 'later'; later.style.gridArea = `2 / 3 / span ${data.squads.length} / 3`;
  later.innerHTML = '<h3>Later</h3><p>Excluded, or not finished by the end of December.</p><div class="laterlist"></div>';
  board.append(later);
  refs.later = $('.laterlist', later);

  // overlays: capacity shading, zone, dependencies
  const bodyTop = 62, bodyH = data.squads.length * L.rowH;
  const shade = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  shade.setAttribute('class', 'shade'); shade.setAttribute('width', ui.plotW); shade.setAttribute('height', bodyTop + bodyH);
  shade.style.left = plotX + 'px';
  let s = '';
  data.calendar.forEach((wk, w) => {
    if (wk.availability < 0.96) s += `<rect x="${xOf(w)}" y="${bodyTop}" width="${xOf(w + 1) - xOf(w)}" height="${bodyH}" fill="var(--dip)" opacity="${Math.min(1, (1 - wk.availability) * 2.2 + 0.25)}"/>`;
  });
  for (let m = 1; m < 12; m++) s += `<line x1="${xOf(starts[m])}" x2="${xOf(starts[m])}" y1="${bodyTop}" y2="${bodyTop + bodyH}" stroke="var(--line)"/>`;
  shade.innerHTML = s;
  const fade = document.createElement('div');
  fade.className = 'fadebg'; fade.style.left = (plotX + xOf(SHARP)) + 'px'; fade.style.width = (xOf(52) - xOf(SHARP)) + 'px';
  const zl = document.createElement('div');
  zl.className = 'zoneline'; zl.style.left = (plotX + xOf(SHARP)) + 'px';
  const deps = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  deps.setAttribute('class', 'deps'); deps.setAttribute('width', ui.plotW); deps.setAttribute('height', bodyH);
  deps.style.left = plotX + 'px'; deps.style.top = bodyTop + 'px';
  deps.innerHTML = '<defs><marker id="arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L8 4 L0 8 z"/></marker></defs><g id="depg"></g>';
  board.prepend(shade, fade);
  board.append(zl, deps);
  refs.deps = $('#depg', deps);
  refs.zoneline = zl;
  zl.style.top = '0'; zl.style.height = (bodyTop + bodyH) + 'px';
}

// ---- drawing the plan ------------------------------------------------------------------------------------------------
function drawCapacity(sq) {
  const { cap } = refs.rows[sq.id];
  const c = model.sched.squads[sq.id].capacity;
  const full = state.throughput[sq.id] / 4.33;
  const y = (v) => 25 - (Math.max(0.2, Math.min(1, v / full)) - 0.2) / 0.8 * 13;
  const pathFor = (a, b) => {
    let d = '';
    for (let w = a; w < b; w++) d += (w === a ? `M${xOf(w)},${y(c[w])}` : `L${xOf(w)},${y(c[w])}`) + `L${xOf(w + 1)},${y(c[w])}`;
    return d;
  };
  const lo = pathFor(0, SHARP), hi = pathFor(SHARP, 52);
  const join = `M${xOf(SHARP)},${y(c[SHARP - 1])}L${xOf(SHARP)},${y(c[SHARP])}`;
  let h = `<path d="${lo}${join}" fill="none" stroke="var(--edge)" stroke-width="1.8"/>
    <path d="${hi}" fill="none" stroke="var(--edge)" stroke-width="1.3" stroke-dasharray="3 3" opacity=".6"/>`;
  if (sq.mark) h += `<text x="${xOf(sq.mark.from) + 2}" y="10">${esc(sq.mark.text)}</text>`;
  if (sq.id === data.squads[0].id) {
    const ex = xOf(11);
    h += `<text x="${ex - 6}" y="10" text-anchor="end">Easter: capacity dips</text><path d="M${ex - 4},7 L${xOf(12.2)},${y(c[12]) - 3}" stroke="var(--edge)" stroke-width="1" fill="none"/>`;
  }
  cap.innerHTML = h;
  cap.setAttribute('aria-label', `${sq.name}: weekly capacity, ${Math.round(Math.min(...c.slice(0, SHARP)) * 10) / 10} to ${Math.round(Math.max(...c) * 10) / 10} threads a week`);
}

function barSpecs(sq) {
  const specs = [];
  const items = state.items.filter((i) => i.squad === sq.id);
  const B = xOf(SHARP);
  for (const it of items) {
    const r = model.sched.items[it.id];
    if (!r.scheduled) continue;
    r.segments.forEach(([a, b], si) => {
      const xa = xOf(a), xb = xOf(b);
      const pieces = a < SHARP && b > SHARP ? [[xa, B, false, true], [B, xb, true, false]] : [[xa, xb, a >= SHARP, false]];
      pieces.forEach(([pa, pb, faded, splitR], pi) => {
        const primary = si === 0 && pi === 0;
        const cont = si > 0 || pi > 0, contr = splitR || si < r.segments.length - 1;
        const width = Math.max(4, pb - pa);
        const cls = ['bar', 'cat-' + it.category, faded ? 'faded' : '', cont ? 'cont' : '', contr ? 'contr' : '', it.status === 'in-play' ? 'inplay' : '',
          ui.selected === it.id ? 'selected' : ''].filter(Boolean).join(' ');
        const showText = !faded && width > 46;
        specs.push({
          key: `${it.id}:${si}:${pi}`, tag: primary ? 'button' : 'div', cls,
          style: { left: pa + 'px', width: width + 'px' },
          attrs: primary
            ? { 'data-id': it.id, 'aria-label': ariaLabel(it), type: 'button', 'aria-pressed': ui.selected === it.id ? 'true' : 'false' }
            : { 'data-id': it.id, 'aria-hidden': 'true' },
          html: showText ? `<b class="sz">${it.size}</b><span class="t">${esc(it.title)}</span>` : (primary ? `<span class="sr-only">${esc(it.title)}</span>` : ''),
        });
      });
    });
  }
  // blocked time: hatched strip under the lane, and fully hatched when the squad can do nothing else
  const so = model.sched.squads[sq.id];
  const runs = [];
  for (const w of so.blocked) { const last = runs[runs.length - 1]; if (last && last[1] === w) last[1] = w + 1; else runs.push([w, w + 1]); }
  runs.forEach(([a, b]) => specs.push({ key: `wait:${a}`, cls: 'wait', style: { left: xOf(a) + 'px', width: xOf(b) - xOf(a) + 'px' }, attrs: { 'aria-hidden': 'true' } }));
  so.blockedIdle.forEach((f, w) => {
    if (f > 0.02) specs.push({ key: `idle:${w}`, cls: 'wait idle', style: { left: xOf(w + 1 - f) + 'px', width: xOf(w + 1) - xOf(w + 1 - f) + 'px' }, attrs: { 'aria-hidden': 'true' } });
  });
  return specs;
}

function drawDeps() {
  const rowOf = (squad) => refs.rows[squad].index;
  const yc = (squad) => rowOf(squad) * L.rowH + L.laneTop + L.laneH / 2;
  const sel = ui.selected;
  let h = '';
  for (const it of state.items) {
    if (!it.dependsOn) continue;
    const dep = itemById(it.dependsOn);
    if (dep.squad === it.squad) continue;
    const a = model.sched.items[dep.id], b = model.sched.items[it.id];
    if (!a.scheduled || !b.scheduled) continue;
    const x1 = xOf(a.finishPos), y1 = yc(dep.squad), x2 = xOf(b.startPos), y2 = yc(it.squad);
    const dx = Math.max(10, (x2 - x1) / 2);
    const on = sel === it.id || sel === dep.id;
    h += `<path class="${on ? 'on' : ''}" d="M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}" marker-end="url(#arr)"/>`;
  }
  refs.deps.innerHTML = h;
}

function drawLater() {
  const groups = [];
  for (const sq of data.squads) {
    const list = squadSequence(state.items, model.sched, sq.id).filter((i) => !model.sched.items[i.id].scheduled);
    if (list.length) groups.push([sq, list]);
  }
  if (!groups.length) { refs.later.innerHTML = '<p class="empty">Nothing is waiting.</p>'; return; }
  refs.later.innerHTML = groups.map(([sq, list]) => `<div class="grp">${esc(sq.name.replace(/ \(.*/, ''))}</div>` + list.map((it) => {
    const r = model.sched.items[it.id];
    const why = r.reason === 'excluded' ? 'Excluded' : r.reason === 'waits-on-later' ? 'Waits on later work' : 'Does not finish in 2027';
    return `<button type="button" class="later-card cat-${it.category}${ui.selected === it.id ? ' selected' : ''}" data-id="${it.id}" aria-pressed="${ui.selected === it.id}" aria-label="${esc(ariaLabel(it))}"><b>${it.size}</b> ${esc(it.title)}<span class="why">${why}</span></button>`;
  }).join('')).join('');
}

function drawInspector() {
  const box = $('#inspector');
  const it = ui.selected && itemById(ui.selected);
  if (!it) { box.innerHTML = '<span class="hint">Select a bar to see what it is, what it waits for and when it lands.</span>'; return; }
  const r = model.sched.items[it.id];
  const dep = it.dependsOn && itemById(it.dependsOn);
  const depTxt = dep ? ` · needs <b>${esc(dep.title)}</b> (${esc(squadById(dep.squad).name.replace(/ \(.*/, ''))})` + (r.readyWeek != null && r.waiting.length ? `, ready ${weekOf(data.calendar, r.readyWeek)}` : '') : '';
  box.innerHTML = `<h2>${esc(it.title)}</h2>
    <span class="meta">${sizeLabel(it.size)} · ${esc(squadById(it.squad).name)} · ${CATEGORY_GLYPH[it.category]} ${CATEGORY_NAMES[it.category]} · ${it.status === 'in-play' ? `in play, ${Math.min(it.done, SIZE_THREADS[it.size])} of ${SIZE_THREADS[it.size]} threads done` : 'not started'} · ${finishText(it)}${depTxt}</span>`;
}

function renderLegend() {
  $('#legend').innerHTML = `<span class="lab">Threads</span>` + SIZES.map((s) => `<span class="chip"><b>${s}</b> ${SIZE_THREADS[s]}</span>`).join('') +
    `<button type="button" class="iconbtn" id="legendInfo" aria-expanded="false" aria-controls="legendPop" aria-label="What is a thread?">i</button>
     <div class="popover" id="legendPop" role="region" aria-label="About threads" hidden>
       <p><b>A thread is a relative unit of effort, not a unit of time.</b> Each size doubles the last: XS 5, S 10, M 20, L 40, XL 80.</p>
       <p>A squad's pace can change while the sizes stay honest. For an average squad, a small is about two weeks and a medium three to five.</p>
       <p>Each squad's throughput is what it actually finished in threads a month over the last six months.</p></div>`;
  $('#legendInfo').addEventListener('click', (e) => {
    const pop = $('#legendPop'); pop.hidden = !pop.hidden; e.currentTarget.setAttribute('aria-expanded', String(!pop.hidden));
  });
}

function render() {
  model = computeModel(data, state);
  for (const sq of data.squads) {
    drawCapacity(sq);
    sync(refs.rows[sq.id].lane, barSpecs(sq));
  }
  drawDeps();
  drawLater();
  drawInspector();
  refs.zoneline.style.top = '0';
}

// ---- events ----------------------------------------------------------------------------------------------------------
function select(id) {
  ui.selected = ui.selected === id ? null : id;
  render();
}
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-id]');
  if (t && (t.closest('.lane') || t.closest('.later'))) { select(t.dataset.id); return; }
  if (!e.target.closest('.legend')) { const p = $('#legendPop'); if (p && !p.hidden) { p.hidden = true; $('#legendInfo').setAttribute('aria-expanded', 'false'); } }
  if (e.target.closest('.rowplot, .board') && !e.target.closest('button') && ui.selected) { ui.selected = null; render(); }
});
const tip = $('#tip');
function showTip(e) {
  const t = e.target.closest && e.target.closest('[data-id]');
  if (!t || !(t.closest('.lane') || t.closest('.later'))) return hideTip();
  const it = itemById(t.dataset.id);
  tip.innerHTML = `<b>${esc(it.title)}</b><br>${sizeLabel(it.size)}<br>${finishText(it)}<br>${esc(effectsText(it))}`;
  tip.hidden = false;
  const r = t.getBoundingClientRect();
  tip.style.left = Math.min(innerWidth - 360, Math.max(8, r.left)) + 'px';
  tip.style.top = (r.bottom + 8) + 'px';
}
function hideTip() { tip.hidden = true; }
document.addEventListener('pointerover', showTip);
document.addEventListener('pointerout', (e) => { if (!e.relatedTarget || !e.relatedTarget.closest || !e.relatedTarget.closest('[data-id]')) hideTip(); });
document.addEventListener('focusin', showTip);
document.addEventListener('focusout', hideTip);

let resizeTimer;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { layout(); buildBoard(); render(); }, 120); });

// ---- start -----------------------------------------------------------------------------------------------------------
async function start() {
  data = await (await fetch('data.json')).json();
  baselineState = { items: structuredClone(data.items), throughput: Object.fromEntries(data.squads.map((s) => [s.id, s.throughput])) };
  state = structuredClone(baselineState);
  renderLegend();
  layout();
  buildBoard();
  render();
}
start();
