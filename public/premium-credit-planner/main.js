// Planning view, 2027. State lives in memory only; every redraw is derived from (items, throughput) by lib/engine.js.
import { computeModel, compareModels, reprioritise, moveTo, resize, setSize, setChange, toggleIncluded, SIZES, SIZE_THREADS, SIZE_NAMES, squadSequence } from './lib/engine.js';
import { conversionText, MONTHS, MONTHS_SHORT, CATEGORY_NAMES, CATEGORY_GLYPH, weekOf, sizeLabel, describeChange, fmtValue, fmtMoney, fmtDelta, statusText, STATUS_ICON, STATUS_SHORT } from './lib/format.js';
import { announcement, describeDiff } from './lib/explain.js';
import { valueModel, itemValue } from './lib/value.js';
import { annualisedValue } from './lib/engine.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SHARP = 26; // the first 26 weeks (January to June) are drawn in full
const SVGNS = 'http://www.w3.org/2000/svg';

let savedPlan = false;
const STORE = 'pc-planner-saved-plan-v1';
let data, baselineState, baselineModel, state, model, starts, vm, baselineVm;
let past = [];
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ui = { landed: null, dragging: null, view: 'board', selected: null, kr: null, ghosts: true, printing: false, plotW: 1100, rove: null };
const L = { rowH: 70, laneTop: 34, laneH: 31, label: 272, later: 272, sharpPx: 28, fadedPx: 14, stripRow: 30, hdr: 62 };
const refs = { rows: {} };

// ---- scale: the first six months get twice the width of the second six -------------------------------------------
const xOf = (pos) => (pos <= SHARP ? pos * L.sharpPx : SHARP * L.sharpPx + (pos - SHARP) * L.fadedPx);

function layout() {
  const avail = ui.printing ? 1560 : $('#scroller').clientWidth - 40;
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
const shortSquad = (sq) => sq.name.replace(/ \(.*/, '');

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
const relatedIds = (id) => {
  const it = itemById(id);
  return new Set([it.dependsOn, ...state.items.filter((i) => i.dependsOn === id).map((i) => i.id)].filter(Boolean));
};

// ---- header, markers, rows ---------------------------------------------------------------------------------------------
function monthStarts() {
  const s = [];
  for (let m = 0; m < 12; m++) s.push(data.calendar.findIndex((w) => w.month === m));
  s.push(52);
  return s;
}

function zoneDecor(host, top, height) {
  const fade = document.createElement('div');
  fade.className = 'fadebg'; fade.style.left = (L.label + xOf(SHARP)) + 'px'; fade.style.width = (xOf(52) - xOf(SHARP)) + 'px';
  fade.style.top = top + 'px'; fade.style.height = height + 'px';
  const zl = document.createElement('div');
  zl.className = 'zoneline'; zl.style.left = (L.label + xOf(SHARP)) + 'px'; zl.style.top = top + 'px'; zl.style.height = height + 'px';
  host.prepend(fade); host.append(zl);
}

function buildBoard() {
  const board = $('#board');
  board.className = 'board grid';
  board.innerHTML = '';
  refs.rows = {};
  starts = monthStarts();

  const corner = Object.assign(document.createElement('div'), { className: 'hdr corner', textContent: 'Squads' });
  corner.style.gridArea = '1 / 1';
  const hdr = document.createElement('div');
  hdr.className = 'hdr plot'; hdr.style.gridArea = '1 / 2';
  let h = '';
  for (let m = 0; m < 12; m++) {
    const x = xOf(starts[m]), w = xOf(starts[m + 1]) - x, faded = m >= 6;
    h += `<div class="month${faded ? ' faded' : ''}" style="left:${x}px;width:${w}px">${faded ? MONTHS_SHORT[m] : MONTHS[m]}</div>`;
  }
  for (let w = 0; w < SHARP; w++) h += `<div class="wk" style="left:${xOf(w)}px;width:${L.sharpPx}px" aria-hidden="true">${+data.calendar[w].start.slice(8)}</div>`;
  h += `<div class="zonetag" style="left:${xOf(SHARP) + 8}px">Sketched from July: lighter, thinner, unlabelled</div>`;
  for (let w = 0; w < 52;) {
    const g = data.calendar[w].group;
    if (!g) { w++; continue; }
    let e = w; while (e + 1 < 52 && data.calendar[e + 1].group === g) e++;
    const faded = w >= SHARP, x = xOf(w), width = xOf(e + 1) - x - 1;
    h += `<div class="mark${faded ? ' faded' : ''}" style="left:${x}px;width:${width}px" title="${esc(data.calendar.slice(w, e + 1).map((k) => k.label).filter((v, i, a) => a.indexOf(v) === i).join('; '))}">${faded && width < 60 ? '' : esc(g)}</div>`;
    w = e + 1;
  }
  hdr.innerHTML = h;
  const laterHdr = Object.assign(document.createElement('div'), { className: 'hdr later-hdr' });
  laterHdr.style.gridArea = '1 / 3';
  board.append(corner, hdr, laterHdr);

  data.squads.forEach((sq, i) => {
    const label = document.createElement('div');
    label.className = 'rowlabel'; label.style.gridArea = `${i + 2} / 1`;
    const pts = sq.trailing.map((v, k) => `${(k * 12 + 2).toFixed(1)},${(18 - (v / 40) * 16).toFixed(1)}`).join(' ');
    const last = pts.split(' ').pop().split(',');
    const avg = sq.trailing.reduce((t, v) => t + v, 0) / sq.trailing.length;
    label.innerHTML = `<span class="name" title="${esc(sq.name)}">${esc(shortSquad(sq))}</span>
      <span class="tp"><label><input class="tpin" type="number" min="1" max="99" step="1" inputmode="numeric" data-tp="${sq.id}" value="${state.throughput[sq.id]}" aria-label="Throughput for ${esc(sq.name)}, threads a month"> a month</label>
      <svg class="spark" width="58" height="20" viewBox="0 0 64 20" role="img" aria-label="Threads finished each month, July to December 2026: ${sq.trailing.join(', ')}"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="${last[0]}" cy="${last[1]}" r="2.4" fill="currentColor"/></svg>
      <span class="avg" title="Threads finished a month, averaged over July to December 2026">${Math.round(avg * 10) / 10} actual</span></span>
      <span class="rmark" data-rm="${sq.id}" hidden></span>`;
    const plot = document.createElement('div');
    plot.className = 'rowplot plot'; plot.style.gridArea = `${i + 2} / 2`;
    const cap = document.createElementNS(SVGNS, 'svg');
    cap.setAttribute('class', 'cap'); cap.setAttribute('width', ui.plotW); cap.setAttribute('height', 28); cap.setAttribute('role', 'img');
    const lane = document.createElement('div');
    lane.className = 'lane';
    plot.append(cap, lane);
    board.append(label, plot);
    refs.rows[sq.id] = { index: i, cap, lane, plot };
  });

  const later = document.createElement('div');
  later.className = 'later'; later.style.gridArea = `2 / 3 / span ${data.squads.length} / 3`;
  later.innerHTML = '<h3>Later</h3><p>Excluded, or not finished by the end of December.</p><div class="laterlist"></div>';
  board.append(later);
  refs.later = $('.laterlist', later);

  const bodyH = data.squads.length * L.rowH;
  const shade = document.createElementNS(SVGNS, 'svg');
  shade.setAttribute('class', 'shade'); shade.setAttribute('width', ui.plotW); shade.setAttribute('height', L.hdr + bodyH);
  shade.setAttribute('aria-hidden', 'true');
  shade.style.left = L.label + 'px';
  let s = '';
  data.calendar.forEach((wk, w) => {
    if (wk.availability < 0.96) s += `<rect x="${xOf(w)}" y="${L.hdr}" width="${xOf(w + 1) - xOf(w)}" height="${bodyH}" fill="var(--dip)" opacity="${Math.min(1, (1 - wk.availability) * 2.2 + 0.25)}"/>`;
  });
  for (let m = 1; m < 12; m++) s += `<line x1="${xOf(starts[m])}" x2="${xOf(starts[m])}" y1="${L.hdr}" y2="${L.hdr + bodyH}" stroke="var(--line)"/>`;
  shade.innerHTML = s;
  const deps = document.createElementNS(SVGNS, 'svg');
  deps.setAttribute('class', 'deps'); deps.setAttribute('width', ui.plotW); deps.setAttribute('height', bodyH);
  deps.style.left = L.label + 'px'; deps.style.top = L.hdr + 'px';
  deps.setAttribute('aria-hidden', 'true');
  deps.innerHTML = '<defs><marker id="arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L8 4 L0 8 z"/></marker></defs><g id="depg"></g>';
  board.prepend(shade);
  board.append(deps);
  zoneDecor(board, 0, L.hdr + bodyH);
  refs.deps = $('#depg', deps);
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
  let h = `<path d="${pathFor(0, SHARP)}L${xOf(SHARP)},${y(c[SHARP])}" fill="none" stroke="var(--edge)" stroke-width="1.8"/>
    <path d="${pathFor(SHARP, 52)}" fill="none" stroke="var(--edge)" stroke-width="1.3" stroke-dasharray="3 3" opacity=".6"/>`;
  if (sq.mark) h += `<text x="${xOf(sq.mark.from) + 2}" y="10">${esc(sq.mark.text)}</text>`;
  if (sq.id === data.squads[0].id) {
    const ex = xOf(11);
    h += `<text x="${ex - 6}" y="10" text-anchor="end">Easter: capacity dips</text><path d="M${ex - 4},7 L${xOf(12.2)},${y(c[12]) - 3}" stroke="var(--edge)" stroke-width="1" fill="none"/>`;
  }
  cap.innerHTML = h;
  cap.setAttribute('aria-label', `${sq.name}: weekly capacity from ${Math.round(Math.min(...c.slice(0, SHARP)) * 10) / 10} to ${Math.round(Math.max(...c) * 10) / 10} threads a week, dipping at holidays`);
}

// the drawn pieces of one bar segment: split where the sharp zone ends
function pieces(a, b) {
  const B = xOf(SHARP), xa = xOf(a), xb = xOf(b);
  return a < SHARP && b > SHARP ? [[xa, B, false, true], [B, xb, true, false]] : [[xa, xb, a >= SHARP, false]];
}

function barSpecs(sq) {
  const specs = [];
  const focusIds = ui.kr ? new Set(state.items.filter((i) => (i.changes || {})[ui.kr]).map((i) => i.id)) : null;
  const rel = ui.selected ? relatedIds(ui.selected) : null;
  for (const it of state.items.filter((i) => i.squad === sq.id)) {
    const r = model.sched.items[it.id];
    // ghost outline of where this was in the baseline plan, when it has moved
    const g = baselineModel.sched.items[it.id];
    if (ui.ghosts && g.scheduled && (!r.scheduled || Math.abs(g.startPos - r.startPos) > 0.05 || Math.abs(g.finishPos - r.finishPos) > 0.05)) {
      g.segments.forEach(([a, b], si) => pieces(a, b).forEach(([pa, pb, faded], pi) => specs.push({
        key: `g:${it.id}:${si}:${pi}`, cls: 'bar ghost' + (faded ? ' faded' : ''), style: { left: pa + 'px', width: Math.max(4, pb - pa) + 'px' }, attrs: { 'aria-hidden': 'true' },
      })));
    }
    if (!r.scheduled) continue;
    r.segments.forEach(([a, b], si) => {
      pieces(a, b).forEach(([pa, pb, faded, splitR], pi) => {
        const primary = si === 0 && pi === 0;
        const cont = si > 0 || pi > 0, contr = splitR || si < r.segments.length - 1;
        const width = Math.max(4, pb - pa);
        const cls = ['bar', 'cat-' + it.category, faded ? 'faded' : '', cont ? 'cont' : '', contr ? 'contr' : '', it.status === 'in-play' ? 'inplay' : '',
          ui.selected === it.id ? 'selected' : '', rel && rel.has(it.id) ? 'rel' : '',
          focusIds ? (focusIds.has(it.id) ? 'rel' : 'dim') : ''].filter(Boolean).join(' ');
        const showText = !faded && width > 46;
        specs.push({
          key: `${it.id}:${si}:${pi}`, tag: primary ? 'button' : 'div', cls, style: { left: pa + 'px', width: width + 'px' },
          attrs: primary
            ? { 'data-id': it.id, 'aria-label': ariaLabel(it), type: 'button', 'aria-pressed': ui.selected === it.id ? 'true' : 'false', tabindex: ui.rove === it.id ? 0 : -1 }
            : { 'data-id': it.id, 'aria-hidden': 'true' },
          html: showText ? `<span class="g" aria-hidden="true">${CATEGORY_GLYPH[it.category]}</span><b class="sz">${it.size}</b><span class="t">${esc(it.title)}</span>` : '',
        });
      });
    });
  }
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
  const yc = (squad) => refs.rows[squad].index * L.rowH + L.laneTop + L.laneH / 2;
  let h = '';
  for (const it of state.items) {
    if (!it.dependsOn) continue;
    const dep = itemById(it.dependsOn);
    if (dep.squad === it.squad) continue;
    const a = model.sched.items[dep.id], b = model.sched.items[it.id];
    if (!a.scheduled || !b.scheduled) continue;
    const x1 = xOf(a.finishPos), y1 = yc(dep.squad), x2 = xOf(b.startPos), y2 = yc(it.squad);
    const dx = Math.max(10, (x2 - x1) / 2);
    const on = ui.selected === it.id || ui.selected === dep.id;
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
  const focus = document.activeElement && document.activeElement.closest && document.activeElement.closest('.later-card');
  const fid = focus && focus.dataset.id;
  if (!groups.length) { refs.later.innerHTML = '<p class="empty">Nothing is waiting.</p>'; return; }
  refs.later.innerHTML = groups.map(([sq, list]) => `<div class="grp">${esc(shortSquad(sq))}</div>` + list.map((it) => {
    const r = model.sched.items[it.id];
    const why = r.reason === 'excluded' ? 'Excluded' : r.reason === 'waits-on-later' ? 'Waits on later work' : 'Does not finish in 2027';
    return `<button type="button" class="later-card${ui.selected === it.id ? ' selected' : ''}" data-id="${it.id}" aria-pressed="${ui.selected === it.id}" aria-label="${esc(ariaLabel(it))}"><b>${it.size}</b> ${esc(it.title)}<span class="why">${why}</span></button>`;
  }).join('')).join('');
  if (fid) { const n = refs.later.querySelector(`[data-id="${fid}"]`); if (n) n.focus(); }
}

// ---- inspector: what it is, and the controls that reflow the plan --------------------------------------------------
const unitLabel = (k) => (k.unit === 'gbp' ? '£k annualised' : k.unit === 'percent' ? 'points' : k.unit === 'brokers' ? 'brokers' : 'days');
const toField = (k, v) => (k.unit === 'gbp' ? +(v / 1000).toFixed(1) : v);
const fromField = (k, v) => (k.unit === 'gbp' ? Math.round(v * 1000) : v);

const roiText = (x) => (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10) + '×';
function valueLine(it) {
  const v = vm.items[it.id];
  return v.value ? `<b>worth ${fmtMoney(v.value)} a year</b> for ${fmtMoney(v.cost)} · <b>${roiText(v.roi)} return</b>` : it.regulatory ? `<b>removes ${fmtMoney(it.regulatory.exposure)} of fine exposure</b> for ${fmtMoney(v.cost)}` : `<b>no direct value</b>, costs ${fmtMoney(v.cost)}`;
}
function drawInspector() {
  $('#inspector').hidden = true; // items are changed by dragging, the keyboard, or the Roadmap, not a form
}
function drawInspectorForm() {
  const box = $('#inspector');
  const it = ui.selected && itemById(ui.selected);
  const active = document.activeElement;
  const f = active && box.contains(active) ? active.dataset.f : null;
  box.hidden = !it;
  if (!it) { box.innerHTML = ''; return; }
  const r = model.sched.items[it.id];
  const dep = it.dependsOn && itemById(it.dependsOn);
  const depTxt = dep ? ` · needs <b>${esc(dep.title)}</b> (${esc(shortSquad(squadById(dep.squad)))})` + (r.readyWeek != null && r.waiting.length ? `, ready ${weekOf(data.calendar, r.readyWeek)}` : '') : '';
  const order = state.items.filter((i) => i.squad === it.squad).sort((a, b) => a.priority - b.priority);
  const pos = order.findIndex((i) => i.id === it.id);
  const links = Object.entries(it.changes || {}).filter(([, v]) => v);
  const unlinked = data.keyResults.filter((k) => !(it.changes || {})[k.id]);
  box.innerHTML = `<div class="irow"><div class="ihead"><h2>${esc(it.title)}${it.earlyInput ? ' <span class="tag" title="Early risk, compliance and operations input needed">early risk, compliance and operations input</span>' : ''}</h2>
    <span class="meta">${esc(shortSquad(squadById(it.squad)))} · ${valueLine(it)} · ${CATEGORY_GLYPH[it.category]} ${CATEGORY_NAMES[it.category]} · ${it.status === 'in-play' ? `in play, ${Math.min(it.done, SIZE_THREADS[it.size])} of ${SIZE_THREADS[it.size]} threads done` : 'not started'} · priority ${pos + 1} of ${order.length} · ${finishText(it)}${depTxt}</span></div>
    <div class="ctl" role="group" aria-label="Size">
      <span class="ctl-l">Size</span>${SIZES.map((s) => `<button type="button" class="seg" data-act="size" data-size="${s}" data-f="size-${s}" aria-pressed="${it.size === s}" title="${sizeLabel(s)}">${s}<small>${SIZE_THREADS[s]}</small></button>`).join('')}
    </div>
    <div class="ctl" role="group" aria-label="Priority within the squad">
      <span class="ctl-l">Priority</span>
      <button type="button" class="tbtn" data-act="up" data-f="up" ${pos === 0 ? 'disabled' : ''}>Earlier</button>
      <button type="button" class="tbtn" data-act="down" data-f="down" ${pos === order.length - 1 ? 'disabled' : ''}>Later</button>
    </div>
    <button type="button" class="tbtn" data-act="include" data-f="include">${it.included === false ? 'Include in plan' : 'Exclude from plan'}<kbd>X</kbd></button></div>
    <div class="irow pcs"><span class="ctl-l">Predicted change</span>
      ${links.length ? links.map(([id, v]) => { const k = krById(id); return `<label class="pc"><b>${id}</b><input type="number" step="${k.unit === 'gbp' ? 10 : 1}" value="${toField(k, v)}" data-pc="${id}" data-f="pc-${id}" aria-label="Predicted change to key result ${id}, ${esc(k.title)}, in ${unitLabel(k)}. Enter 0 to remove."><small>${unitLabel(k)}</small></label>`; }).join('') : '<span class="meta">None: this work costs capacity but is not predicted to move a key result.</span>'}
      ${unlinked.length ? `<select class="pcadd" data-pcadd data-f="pcadd" aria-label="Link another key result"><option value="">Link a key result…</option>${unlinked.map((k) => `<option value="${k.id}">${k.id} ${esc(k.title)}</option>`).join('')}</select>` : ''}
    </div>`;
  if (f) { const n = box.querySelector(`[data-f="${f}"]`); if (n && !n.disabled) n.focus(); }
}

function renderLegend() {
  if (!$('#legend')) return; // the threads key was removed from the page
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

function renderToggles() {
  const changed = JSON.stringify([state.items, state.throughput]) !== JSON.stringify([baselineState.items, baselineState.throughput]);
  const box = $('#toggles');
  const a = document.activeElement;
  const f = a && box.contains(a) ? (a.dataset.view ? 'v:' + a.dataset.view : a.dataset.tog) : null;
  box.innerHTML = `
    <div class="views" role="group" aria-label="View">
      <button type="button" class="vbtn" data-view="board" aria-pressed="${ui.view === 'board'}">Planning board</button>
      <button type="button" class="vbtn" data-view="roadmap" aria-pressed="${ui.view === 'roadmap'}">Roadmap</button>
    </div>
    <button type="button" class="tbtn" data-tog="undo" ${past.length ? '' : 'disabled'}>Undo</button>
    <button type="button" class="tbtn" data-tog="reset" ${changed ? '' : 'disabled'}>Reset</button>
    <button type="button" class="tbtn save" data-tog="save" ${changed ? '' : 'disabled'} title="Save this plan as the new baseline">Save plan</button>
    ${savedPlan ? '<button type="button" class="tbtn" data-tog="original" title="Go back to the original starting plan">Original</button>' : ''}`;
  if (f) { const n = f.startsWith('v:') ? box.querySelector(`[data-view="${f.slice(2)}"]`) : box.querySelector(`[data-tog="${f}"]`); if (n && !n.disabled) n.focus(); }
}

// ---- value strip: run rate by month ----------------------------------------------------------------------------------
// one stepped line over months a..b-1; the step to a month happens at that month's left edge
function stepPath(series, y, a, b, joinPrev) {
  let d = '';
  for (let m = a; m < b; m++) {
    const x0 = xOf(starts[m]), x1 = xOf(starts[m + 1]);
    if (m === a) d += joinPrev && m > 0 ? `M${x0},${y(series[m - 1])}L${x0},${y(series[m])}` : `M${x0},${y(series[m])}`;
    else d += `L${x0},${y(series[m])}`;
    d += `L${x1},${y(series[m])}`;
  }
  return d;
}
const sameSeries = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
const lines = (series, y, stroke, w, ghost) => ghost
  ? `<path d="${stepPath(series, y, 0, 12, false)}" fill="none" stroke="var(--hatch)" stroke-width="2" stroke-dasharray="5 4"/>`
  : `<path d="${stepPath(series, y, 0, 6, false)}" fill="none" stroke="${stroke}" stroke-width="${w}"/><path d="${stepPath(series, y, 6, 12, true)}" fill="none" stroke="${stroke}" stroke-width="${w * 0.7}" stroke-dasharray="5 3" opacity=".65"/>`;

function stripRow(label, sub, svg, right, cls = '') {
  return `<div class="slabel ${cls}">${label}${sub ? `<span class="ssub">${sub}</span>` : ''}</div><div class="splot ${cls}">${svg}</div><div class="sright ${cls}">${right}</div>`;
}

function renderStrip() {
  const H = L.stripRow;
  const selKrs = ui.selected ? Object.keys(itemById(ui.selected).changes || {}) : [];
  let h = `<div class="slabel head">Outcomes: progress by month</div><div class="splot head"><div class="sm">${Array.from({ length: 12 }, (_, m) => `<span class="${m >= 6 ? 'faded' : ''}" style="left:${xOf(starts[m])}px;width:${xOf(starts[m + 1]) - xOf(starts[m])}px">${MONTHS_SHORT[m]}</span>`).join('')}</div></div><div class="sright head">Status · end of June · December</div>`;
  for (const o of data.objectives) {
    const st = model.objectives[o.id];
    h += `<div class="olabel st-${st}"><span class="ob">Objective ${o.id}</span> ${esc(o.title)}</div><div class="oline st-${st}"></div><div class="oright st-${st}"><span class="sst"><span class="ic" aria-hidden="true">${STATUS_ICON[st]}</span>${STATUS_SHORT[st]}</span></div>`;
    for (const k of data.keyResults.filter((x) => x.objective === o.id)) {
      const cur = model.series[k.id], base = baselineModel.series[k.id], s = model.status[k.id];
      const all = [k.baseline, k.target, ...cur, ...base];
      const lo = Math.min(...all), span = (Math.max(...all) - lo) || 1;
      // improvement always runs upward, even where lower is better
      const y = (v) => { const t = (v - lo) / span; return 4 + (H - 10) * (k.direction === 'down' ? t : 1 - t); };
      let svg = `<svg width="${ui.plotW}" height="${H}" role="img" aria-label="Key result ${k.id}, ${esc(k.title)}: run rate from ${fmtValue(k, k.baseline)}, ${fmtValue(k, cur[5])} at the end of June, ${fmtValue(k, cur[11])} at the end of December, target ${fmtValue(k, k.target)}">`;
      svg += `<line x1="0" x2="${ui.plotW}" y1="${y(k.target)}" y2="${y(k.target)}" stroke="var(--edge)" stroke-width="1" stroke-dasharray="2 4" opacity=".75"/>`;
      if (k.neededBy != null) { const nx = xOf(starts[k.neededBy + 1]); svg += `<path d="M${nx},${H - 1} l-4,-7 h8 z" fill="var(--ink)"><title>Needed by the end of ${MONTHS[k.neededBy]}</title></path>`; }
      if (ui.ghosts && !sameSeries(cur, base)) svg += lines(base, y, '', 0, true);
      svg += lines(cur, y, 'var(--accent)', 2.4, false) + '</svg>';
      const money = k.unit === 'gbp';
      const f = (v) => (money ? fmtMoney(v - k.baseline, true) : fmtValue(k, v));
      const right = `<span class="sst st-${s.state}"><span class="ic" aria-hidden="true">${STATUS_ICON[s.state]}</span>${STATUS_SHORT[s.state]}</span><span class="vv"><b>${f(cur[5])}</b> · <b>${f(cur[11])}</b></span>`;
      const on = `${ui.kr === k.id ? ' on' : ''}${selKrs.includes(k.id) ? ' linked' : ''}`;
      const sub = `${fmtValue(k, k.baseline)} → ${fmtValue(k, k.target)}${k.neededBy != null ? ', needed ' + MONTHS_SHORT[k.neededBy] : ''}${k.direction === 'down' ? ' (lower is better)' : ''}`;
      h += `<button type="button" class="slabel krrow${on}" data-kr="${k.id}" aria-pressed="${ui.kr === k.id}" aria-label="Key result ${k.id}, ${esc(k.title)}, from ${fmtValue(k, k.baseline)} to ${fmtValue(k, k.target)}. ${esc(statusText(k, s))}. Select to highlight its work."><b>${k.id}</b> ${esc(k.title)}<span class="ssub">${sub}</span></button><div class="splot krrow${on}">${svg}</div><div class="sright krrow${on}">${right}</div>`;
    }
  }
  const tot = (m, mod) => annualisedValue(data.keyResults, mod.series, m);
  const curT = Array.from({ length: 12 }, (_, m) => tot(m, model)), baseT = Array.from({ length: 12 }, (_, m) => tot(m, baselineModel));
  const hi = Math.max(...curT, ...baseT, 1);
  const yT = (v) => 6 + (H - 4) * (1 - v / hi);
  let svg = `<svg width="${ui.plotW}" height="${H + 8}" role="img" aria-label="Total annualised value in place across money key results: ${fmtMoney(curT[5])} at the end of June, ${fmtMoney(curT[11])} at the end of December">`;
  if (ui.ghosts && !sameSeries(curT, baseT)) svg += lines(baseT, yT, '', 0, true);
  svg += lines(curT, yT, 'var(--accent)', 2.8, false) + '</svg>';
  const dJ = model.valueJune - baselineModel.valueJune, dD = model.valueDec - baselineModel.valueDec;
  const was = (d, b) => (Math.abs(d) > 1 ? `<span class="was">was ${fmtMoney(b)} (${fmtMoney(d, true)})</span>` : '');
  h += stripRow('Annualised value in place', 'Money key results together: run rate, not cash', svg,
    `<span class="tot">June <b>${fmtMoney(model.valueJune)}</b>${was(dJ, baselineModel.valueJune)}</span><span class="tot">December <b>${fmtMoney(model.valueDec)}</b>${was(dD, baselineModel.valueDec)}</span>`, 'total');
  const strip = $('#strip');
  strip.className = 'strip grid sgrid';
  strip.style.setProperty('--srow', H + 'px');
  strip.innerHTML = h;
  zoneDecor(strip, 0, 30 + data.objectives.length * 27 + data.keyResults.length * (H + 6) + 52);
}

// ---- plan realism: is the plan above what the squad has really delivered? -------------------------------------------
function renderRealism() {
  for (const sq of data.squads) {
    for (const m of document.querySelectorAll(`[data-rm="${sq.id}"]`)) {
    const avg = sq.trailing.reduce((t, v) => t + v, 0) / sq.trailing.length;
    const plan = state.throughput[sq.id];
    const over = plan > avg * 1.1;
    m.hidden = !over;
    if (over) {
      m.innerHTML = `<span class="ic" aria-hidden="true">!</span>plan above recent delivery`;
      m.title = `The plan assumes ${plan} threads a month. The last six months averaged ${Math.round(avg * 10) / 10} (${Math.round((plan / avg - 1) * 100)}% below the plan).`;
      m.setAttribute('role', 'note');
      m.setAttribute('aria-label', `Plan above recent delivery: the plan assumes ${plan} threads a month, the last six months averaged ${Math.round(avg * 10) / 10}`);
    }
    }
  }
}

// ---- the planning board: outcomes first, then the work that delivers them, then the teams ---------------------------------
let primary = {};
function assignPrimary() {
  const n = {}; primary = {};
  for (const it of state.items) {
    if (it.regulatory) continue;
    const ks = Object.entries(it.changes || {}).filter(([, v]) => v).map(([k]) => k);
    if (!ks.length) continue;
    const k = ks.reduce((a, b) => ((n[b] || 0) < (n[a] || 0) ? b : a));
    primary[it.id] = k; n[k] = (n[k] || 0) + 1;
  }
}
const primaryKr = (it) => primary[it.id] || null;
const prog = (k, v) => Math.max(0, Math.min(1, (v - k.baseline) / (k.target - k.baseline)));
const bare = (k, v) => (k.unit === 'percent' || k.unit === 'gbp' ? fmtValue(k, v) : String(+v.toFixed(1)));
const kv = (k, v) => (k.unit === 'gbp' ? fmtMoney(v - k.baseline, true) : fmtValue(k, v));
function orderOf(sqId) { return state.items.filter((i) => i.squad === sqId).sort((a, b) => a.priority - b.priority); }
function zoneOf(it) {
  const r = model.sched.items[it.id];
  return it.included === false ? 'out' : !r.scheduled ? 'later' : r.finishWeek < SHARP ? 'h1' : 'h2';
}
const byFinish = (a, b) => {
  const ra = model.sched.items[a.id], rb = model.sched.items[b.id];
  return (a.included === false) - (b.included === false) || (!ra.scheduled) - (!rb.scheduled) || (ra.finishWeek || 0) - (rb.finishWeek || 0);
};
function finishLabel(it) {
  const r = model.sched.items[it.id], z = zoneOf(it);
  return z === 'out' ? 'Left out' : z === 'later' ? 'Not in 2027' : MONTHS_SHORT[r.finishMonth];
}
function regStatus(it) {
  const x = vm.reg.find((r) => r.id === it.id);
  const when = weekOf(data.calendar, it.regulatory.deadlineWeek).replace('week of ', '');
  return x.state === 'met'
    ? `<span class="reg ok"><span aria-hidden="true">✓</span> Deadline ${when}: met</span>`
    : `<span class="reg bad"><span aria-hidden="true">!</span> Deadline ${when}: ${x.lateWeeks == null ? 'not done' : x.lateWeeks + ' week' + (x.lateWeeks === 1 ? '' : 's') + ' late'}. ${fmtMoney(x.exposure)} exposure</span>`;
}
function cardHtml(it) {
  const r = model.sched.items[it.id], g = baselineModel.sched.items[it.id], z = zoneOf(it), v = vm.items[it.id];
  const links = Object.entries(it.changes || {}).filter(([, x]) => x);
  const dep = it.dependsOn && itemById(it.dependsOn);
  const unb = state.items.filter((i) => i.dependsOn === it.id);
  const unbTag = unb.length ? `<span class="eff unb" title="Unblocks: ${esc(unb.map((i) => i.title).join('; '))}">▸ unblocks ${unb.length}</span>` : '';
  const was = g.scheduled && r.scheduled && g.finishMonth !== r.finishMonth ? `<span class="was">was ${MONTHS_SHORT[g.finishMonth]}</span>` : '';
  const cls = ['card', 'cat-' + it.category, 'z-' + z, ui.selected === it.id ? 'selected' : '', ui.landed === it.id ? 'landed' : '', ui.kr ? ((it.changes || {})[ui.kr] ? 'rel' : 'dim') : ''].filter(Boolean).join(' ');
  const x = it.regulatory && vm.reg.find((q) => q.id === it.id);
  const left = x ? (x.state === 'met' ? `<span class="reg ok"><span aria-hidden="true">✓</span> due ${weekOf(data.calendar, it.regulatory.deadlineWeek).replace('week of ', '')}</span>` : `<span class="reg bad"><span aria-hidden="true">!</span> ${x.lateWeeks == null ? 'not done' : x.lateWeeks + ' wk late'} · ${fmtMoney(x.exposure)} fine</span>`)
    : v.value ? `<span class="val"><b>${fmtMoney(v.value)}</b> · ${roiText(v.roi)}</span>` : `<span class="val none">${it.category === 'tech' ? 'technology health' : 'enabling'}</span>`;
  return `<button type="button" class="${cls}" data-id="${it.id}" tabindex="${ui.rove === it.id ? 0 : -1}" aria-pressed="${ui.selected === it.id}" aria-label="${esc(ariaLabel(it))}" ${dep && r.waiting.length ? `title="Waits for ${esc(dep.title)}"` : ''}>
    <span class="ctop"><b class="sz">${it.size}</b><span class="ctitle">${esc(it.title)}</span><span class="grip" aria-hidden="true">⠿</span></span>
    <span class="crow">${left}<span class="fin">${dep && r.waiting.length ? '<span class="waits-tag">waits</span>' : ''}${finishLabel(it)}${was}</span></span>
    ${unb.length ? `<span class="cmeta">${unbTag}</span>` : ''}</button>`;
}
// the outcomes: what the squads' plans add up to. Select a card and the key results it moves light up.
function renderOkrs() {
  const maxKr = Math.max(...Object.values(vm.byKr).map((x) => Math.max(x.target, x.planned)));
  const sel = ui.selected ? itemById(ui.selected).changes || {} : null;
  const bad = vm.reg.filter((x) => x.state === 'missed');
  const groups = data.objectives.map((o) => {
    const st = model.objectives[o.id];
    const tiles = data.keyResults.filter((k) => k.objective === o.id).map((k) => {
      const s = model.status[k.id], cur = model.series[k.id], w = vm.byKr[k.id];
      const state = ui.kr === k.id ? ' on' : sel ? (sel[k.id] ? ' linked' : ' dim') : '';
      return `<button type="button" class="okr st-${s.state}${state}" data-kr="${k.id}" aria-pressed="${ui.kr === k.id}" aria-label="Key result ${k.id}, ${esc(k.title)}, from ${fmtValue(k, k.baseline)} to ${fmtValue(k, k.target)}. ${esc(statusText(k, s))}. ${conversionText(k)}. Select to show the work that moves it.">
        <span class="kt">${s.state === 'on-time' ? '' : '<span class="ic" aria-hidden="true">' + STATUS_ICON[s.state] + '</span> '}<b class="krl">KR ${k.id}</b> ${esc(k.title)}</span>
        <span class="kstat"><span class="vv">Jun <b>${bare(k, cur[5])}</b> · Dec <b>${fmtValue(k, cur[11])}</b></span><span class="wv"><b>${fmtMoney(w.planned)}</b> a year</span></span>
        <span class="wrow"><b class="end">${bare(k, k.baseline)}</b><span class="wbar prog" role="img" aria-label="Progress to target: ${Math.round(prog(k, cur[5]) * 100)}% by June, ${Math.round(prog(k, cur[11]) * 100)}% by December"><i class="dec" style="width:${prog(k, cur[11]) * 100}%"></i><i class="jun" style="width:${prog(k, cur[5]) * 100}%"></i></span><b class="end">${fmtValue(k, k.target)}</b></span>
        <span class="kgoal">${k.neededBy != null ? 'Target by ' + MONTHS_SHORT[k.neededBy] : 'Target'}${k.direction === 'down' ? ' (lower is better)' : ''} · ${conversionText(k)}${sel && sel[k.id] ? ` · <b class="chg">this work ${esc(signedShort(k, sel[k.id]))}</b>` : ''}</span></button>`;
    }).join('');
    return `<section class="ogroup st-${st}" aria-label="Objective ${o.id}"><h3><span class="ob">Objective ${o.id}</span> <span class="ot" title="${esc(o.title)}">${esc(o.title)}</span> <span class="sst st-${st}"><span class="ic" aria-hidden="true">${STATUS_ICON[st]}</span>${STATUS_SHORT[st]}</span></h3><div class="tiles">${tiles}</div></section>`;
  }).join('');
  $('#okrs').innerHTML = '<h2 class="sechead">Objectives and key results</h2>' + groups;
}
// threads a month is calculated from what the squad delivered in the last six months; the chart shows the trend
const calcPace = (sq) => Math.round(sq.trailing.reduce((a, b) => a + b, 0) / sq.trailing.length);
function paceChart(sq) {
  const t = sq.trailing, plan = state.throughput[sq.id];
  const slope = (t.slice(3).reduce((a, b) => a + b, 0) - t.slice(0, 3).reduce((a, b) => a + b, 0)) / 9;
  const dir = slope > 0.6 ? 'up' : slope < -0.6 ? 'down' : 'flat';
  const word = { up: '▲ rising', down: '▼ falling', flat: '► steady' }[dir];
  const lo = Math.min(...t, plan) - 1, hi = Math.max(...t, plan) + 1, W = 84, H = 26;
  const x = (i) => 3 + (i * (W - 6)) / (t.length - 1), y = (v) => H - 3 - ((v - lo) / (hi - lo)) * (H - 6);
  const label = `Delivered each month, July to December 2026: ${t.join(', ')}. Trend ${word.slice(2)}. Plan assumes ${plan} a month.`;
  return `<span class="pc2 ${dir}" title="Delivered per month, last six months: ${t.join(', ')}. Calculated pace ${calcPace(sq)}."><svg class="spark" width="${W}" height="${H}" role="img" aria-label="${label}"><line x1="0" x2="${W}" y1="${y(plan)}" y2="${y(plan)}" stroke="var(--muted)" stroke-dasharray="3 3"/><polyline fill="none" stroke="var(--accent)" stroke-width="2" points="${t.map((v, i) => x(i) + ',' + y(v)).join(' ')}"/><circle cx="${x(t.length - 1)}" cy="${y(t[t.length - 1])}" r="2.8" fill="var(--accent)"/></svg><span class="tw">${word}</span></span>`;
}
function renderPlan() {
  const box = $('#plan');
  const a = document.activeElement;
  const fid = a && a.classList && a.classList.contains('card') ? a.dataset.id : null;
  const ftp = a && a.classList && a.classList.contains('tpin') && box.contains(a) ? a.dataset.tp : null;
  const maxV = Math.max(...data.squads.map((sq) => vm.squads[sq.id].value), 1);
  const roiBand = (x) => (x >= 3 ? 'hi' : x >= 1 ? 'mid' : 'lo');
  const cols = data.squads.map((sq) => {
    const x = vm.squads[sq.id], was = baselineVm.squads[sq.id].value;
    return `<section class="col" aria-label="${esc(sq.name)}"><header class="colhead"><div class="h1row"><h3 title="${esc(sq.name)} · costs ${fmtMoney(sq.monthlyCost)} a month to run">${esc(shortSquad(sq))}</h3><div class="tv"><b>${x.value ? fmtMoney(x.value) : '—'}</b>${Math.abs(x.value - was) > 1000 ? ` <span class="was">was ${fmtMoney(was)}</span>` : ''}</div></div>
      <span class="wbar" role="img" aria-label="Value delivered ${fmtMoney(x.value)} a year"><i style="width:${(x.value / maxV) * 100}%"></i></span>
      <div class="tr"><span class="roi ${x.value ? roiBand(x.roi) : 'none'}">${x.value ? roiText(x.roi) + ' return' : 'enabling'}</span> ${fmtMoney(x.spend)} of squad time</div>
      <div class="pace"><span class="tp tpfix" title="Calculated from the last six months delivered: ${calcPace(sq)}"><b>${state.throughput[sq.id]}</b> threads a month</span>${paceChart(sq)}</div>
      <span class="rmark" data-rm="${sq.id}" hidden></span></header>
      <div class="cards" data-col="${sq.id}">${orderOf(sq.id).map((i) => cardHtml(i)).join('')}</div></section>`;
  }).join('');
  const keepY = window.scrollY, keepH = box.offsetHeight;
  const prev = new Map([...box.querySelectorAll('.card')].map((c) => [c.dataset.id, c.getBoundingClientRect()]));
  if (keepH) box.style.minHeight = keepH + 'px';
  box.innerHTML = cols;
  box.style.minHeight = '';
  window.scrollTo(0, keepY);
  if (!reduceMotion()) {
    const moved = [];
    for (const c of box.querySelectorAll('.card')) {
      const p = prev.get(c.dataset.id); if (!p) continue;
      const r = c.getBoundingClientRect(), dx = p.left - r.left, dy = p.top - r.top;
      if (Math.abs(dx) + Math.abs(dy) < 1) continue;
      c.style.transition = 'none'; c.style.transform = `translate(${dx}px, ${dy}px)`; moved.push(c);
    }
    if (moved.length) {
      box.getBoundingClientRect();
      requestAnimationFrame(() => { for (const c of moved) { c.style.transition = 'transform .32s cubic-bezier(.2,.8,.2,1)'; c.style.transform = ''; c.addEventListener('transitionend', () => { c.style.transition = ''; }, { once: true }); } });
    }
  }
  renderOkrs();
  if (fid) { const n = box.querySelector(`.card[data-id="${fid}"]`); if (n) n.focus({ preventScroll: true }); }
  if (ftp) { const n = box.querySelector(`.tpin[data-tp="${ftp}"]`); if (n) n.focus({ preventScroll: true }); }
}

// ---- the headline: one number that moves when the plan moves ----------------------------------------------------------
const shown = { inYear: null };
function tween(el, from, to) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || from == null || from === to) { el.textContent = fmtMoney(to); return; }
  const t0 = performance.now();
  const step = (t) => { const p = Math.min(1, (t - t0) / 450); el.textContent = fmtMoney(from + (to - from) * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function renderHeadline() {
  const t = vm.total, b = baselineVm.total;
  const d = t.net - b.net;
  const dTxt = Math.abs(d) < 500 ? savedPlan ? 'Same as the saved plan' : 'Same as the starting plan' : `${d > 0 ? '▲' : '▼'} ${fmtMoney(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than the ${savedPlan ? 'saved' : 'starting'} plan`;
  const bad = vm.reg.filter((x) => x.state === 'missed');
  const msg = ui.dragging ? `<b>Moving</b> “${esc(ui.dragging)}”: the numbers show the result if you drop it here.`
    : ui.last && ui.last.note ? ui.last.note : ui.last ? `<b>You changed:</b> ${esc(ui.last.text)}. ${ui.last.flips.length ? '<b>Key results:</b> ' + esc(ui.last.flips.join('; ')) + '.' : ''} <button type="button" class="tbtn small" data-tog="undo">Undo</button>` : '';
  const toast = $('#toast');
  toast.hidden = !msg || ui.view !== 'board'; toast.innerHTML = msg;
  const box = $('#headline');
  const was = box.dataset.val ? Number(box.dataset.val) : null;
  box.dataset.val = t.net;
  box.innerHTML = `<div class="hl-main"><span class="hl-label">${bad.length ? 'Net value in 2027, after fines' : 'Value delivered in 2027'}</span><b class="hl-num" id="hlNum">${fmtMoney(was == null ? t.net : was)}</b><span class="hl-delta ${d > 500 ? 'up' : d < -500 ? 'down' : ''}">${dTxt}${bad.length ? ` · ${fmtMoney(t.atRisk)} of fines` : ''}</span></div>
    <div class="hl-stats">
      <div class="stat"><span>Run rate, end of June</span><b>${fmtMoney(t.june)}</b><small>a year</small></div>
      <div class="stat"><span>Run rate, end of December</span><b>${fmtMoney(t.dec)}</b><small>a year</small></div>
      <div class="stat"><span>Return on the work</span><b>${roiText(t.returnPer)}</b><small>per £1 of squad time</small></div>
      <div class="stat ${bad.length ? 'bad' : 'good'}"><span>Regulatory</span><b><span aria-hidden="true">${bad.length ? '!' : '✓'}</span> ${bad.length ? fmtMoney(t.atRisk) + ' at risk' : 'All deadlines met'}</b><small>${vm.reg.length - bad.length} of ${vm.reg.length} met</small></div>
    </div>`;
  $('#catkey').innerHTML = Object.entries(CATEGORY_NAMES).map(([c, n]) => `<span class="cat-${c}">${CATEGORY_GLYPH[c]} ${n}</span>`).join('');
  tween($('#hlNum'), was, t.net);
}
const signedShort = (k, v) => (k.unit === 'gbp' ? fmtMoney(v, true) : (v < 0 ? '−' : '+') + Math.abs(v) + (k.unit === 'percent' ? ' pts' : k.unit === 'brokers' ? ' brokers' : ' days'));

// ---- arrows from a key result to the work that moves it ------------------------------------------------------------------
function pill(x, y, text) {
  const w = text.length * 6.4 + 14;
  return `<g class="apill"><rect x="${x - w / 2}" y="${y - 10}" width="${w}" height="20" rx="10"/><text x="${x}" y="${y + 4}" text-anchor="middle">${esc(text)}</text></g>`;
}
function drawArrows() {
  let svg = $('#arrows');
  if (!svg) {
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.id = 'arrows'; svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--link)"/></marker></defs><g id="arrowg"></g>';
    document.body.appendChild(svg);
  }
  const g = $('#arrowg');
  svg.setAttribute('width', innerWidth); svg.setAttribute('height', innerHeight);
  if (ui.view !== 'board' || cd && cd.started) { g.innerHTML = ''; return; }
  const pairs = [];
  if (ui.selected) { for (const [k, v] of Object.entries(itemById(ui.selected).changes || {})) if (v) pairs.push([k, ui.selected]); }
  else if (ui.kr) { for (const i of state.items) if ((i.changes || {})[ui.kr] && i.included !== false) pairs.push([ui.kr, i.id]); }
  const head = $('.colhead'), floor = head ? head.getBoundingClientRect().bottom + 8 : 0;
  const used = {};
  let h = '';
  for (const [k, id] of pairs) {
    const a = $(`.okr[data-kr="${k}"]`), b = $(`.card[data-id="${id}"]`);
    if (!a || !b) continue;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    const n = used[id] = (used[id] || 0) + 1;
    const cy = rb.top + Math.min(rb.height / 2, 22) + (n - 1) * 7;
    if (cy < floor || cy > innerHeight - 8) continue;
    const sx = ra.left + ra.width / 2 + (n - 1) * 6, sy = ra.bottom;
    let path, mx, my2;
    if (sx < rb.left - 4 || sx > rb.right + 4) {
      // smooth curve across the board, arriving horizontally at the nearest side of the card
      const left = sx < rb.left, ex = left ? rb.left - 1 : rb.right + 1, dx = Math.abs(ex - sx), dy = Math.max(30, cy - sy);
      const c1 = Math.min(dy * 0.9, 160), c2 = Math.min(Math.max(dx * 0.45, 40), 220);
      const x2 = left ? ex - c2 : ex + c2;
      path = `M${sx},${sy} C${sx},${sy + c1} ${x2},${cy} ${ex},${cy}`;
      mx = 0.125 * sx + 0.375 * sx + 0.375 * x2 + 0.125 * ex; my2 = 0.125 * sy + 0.375 * (sy + c1) + 0.375 * cy + 0.125 * cy;
    } else {
      const ex = Math.max(rb.left + 14, Math.min(rb.right - 14, sx)), ey = rb.top - 1;
      path = `M${sx},${sy} C${sx},${sy + (ey - sy) * 0.5} ${ex},${ey - (ey - sy) * 0.5} ${ex},${ey}`;
      mx = (sx + ex) / 2; my2 = (sy + ey) / 2;
    }
    h += `<path d="${path}" fill="none" stroke="var(--link)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#ah)" opacity=".92"/><circle cx="${sx}" cy="${sy}" r="3.5" fill="var(--link)"/>${ui.selected ? pill(sx, sy + 14, signedShort(krById(k), (itemById(id).changes || {})[k]) + ' on ' + k) : ''}`;
  }
  g.innerHTML = h;
}
window.addEventListener('scroll', drawArrows, { passive: true });
window.addEventListener('resize', () => requestAnimationFrame(drawArrows));

// ---- render everything ------------------------------------------------------------------------------------------------
function render() {
  model = computeModel(data, state);
  vm = valueModel(data, state, model);
  assignPrimary();
  const roadmap = ui.view === 'roadmap';
  document.body.dataset.layout = ui.view;
  $('#board').hidden = !roadmap; $('#plan').hidden = roadmap; $('#plansec').hidden = roadmap; $('#teams').hidden = true; $('#okrs').hidden = roadmap; $('#strip').style.display = roadmap ? '' : 'none';
  const first = roadmap ? data.squads.flatMap((sq) => squadSequence(state.items, model.sched, sq.id)).find((i) => model.sched.items[i.id].scheduled) : orderOf(data.squads[0].id)[0];
  ui.rove = ui.selected && (!roadmap || model.sched.items[ui.selected].scheduled) ? ui.selected : first && first.id;
  if (roadmap) {
    for (const sq of data.squads) drawCapacity(sq);
    drawDeps();
    drawLater();
    for (const sq of data.squads) sync(refs.rows[sq.id].lane, barSpecs(sq));
  } else renderPlan();
  drawInspector();
  renderHeadline();
  requestAnimationFrame(drawArrows);
  if (roadmap) { renderStrip(); renderRealism(); }
  renderToggles();
  for (const inp of document.querySelectorAll('.tpin')) if (document.activeElement !== inp) inp.value = state.throughput[inp.dataset.tp];
}

// ---- changing the plan ------------------------------------------------------------------------------------------------
const signed = (k, v) => (v ? (k.unit === 'gbp' ? fmtMoney(v, true) : fmtDelta(k, v)) : 'none');

// every change is one undo step, and the screen-reader summary says what moved
function commit(text, next) {
  const nextState = { ...state, ...next };
  const diff = compareModels(data, model, computeModel(data, nextState), nextState.items);
  past.push({ state, text });
  const before = model.status, after = computeModel(data, nextState).status;
  ui.last = { text, flips: data.keyResults.filter((k) => before[k.id].state !== after[k.id].state).map((k) => `${k.id} ${k.title}: ${STATUS_SHORT[before[k.id].state]} → ${STATUS_SHORT[after[k.id].state]}`) };
  state = nextState;
  render();
  const flips = ui.last.flips;
  $('#live').textContent = announcement(data, diff, state.items) + (flips.length ? ' ' + flips.join('. ') + '.' : '');
}
function undo() {
  if (!past.length) return;
  const p = past.pop();
  state = p.state; ui.last = null;
  render();
  $('#live').textContent = 'Undone: ' + p.text + '.';
}
function rebase(plan, saved) {
  baselineState = structuredClone(plan);
  baselineModel = computeModel(data, baselineState);
  baselineVm = valueModel(data, baselineState, baselineModel);
  savedPlan = saved; document.body.dataset.saved = saved ? '1' : '';
}
function savePlan() {
  try { localStorage.setItem(STORE, JSON.stringify({ items: state.items, throughput: state.throughput })); } catch (e) { /* private mode: still rebases in memory */ }
  rebase(state, true); past.length = 0; ui.last = { note: '<b>Plan saved.</b> It is now the baseline: Reset returns to it and the numbers compare against it.', flips: [] };
  render();
  $('#live').textContent = 'Plan saved as the new baseline.';
}
function restoreOriginal() {
  try { localStorage.removeItem(STORE); } catch (e) { /* ignore */ }
  past.push({ state, text: 'restore original plan' });
  rebase({ items: structuredClone(data.items), throughput: Object.fromEntries(data.squads.map((s) => [s.id, s.throughput])) }, false);
  state = structuredClone(baselineState); ui.last = null;
  render();
  $('#live').textContent = 'Original plan restored.';
}
function reset() {
  if (JSON.stringify([state.items, state.throughput]) === JSON.stringify([baselineState.items, baselineState.throughput])) return;
  past.push({ state, text: 'reset to baseline' }); ui.last = null;
  state = structuredClone(baselineState);
  render();
  $('#live').textContent = 'Plan reset to baseline. Undo brings the last plan back.';
}

const actions = {
  size(id, size) {
    const it = itemById(id); if (it.size === size) return;
    commit(`Resized "${it.title}" from ${SIZE_NAMES[it.size]} to ${SIZE_NAMES[size]}`, { items: setSize(state.items, id, size) });
  },
  resize(id, dir) { const it = itemById(id); const to = SIZES[SIZES.indexOf(it.size) + dir]; if (to) actions.size(id, to); },
  priority(id, dir) {
    const it = itemById(id), items = reprioritise(state.items, id, dir);
    if (items === state.items) return;
    commit(`Moved "${it.title}" ${dir < 0 ? 'earlier' : 'later'} in ${shortSquad(squadById(it.squad))}`, { items });
  },
  moveTo(id, index) {
    const it = itemById(id), items = moveTo(state.items, id, index);
    if (items.find((i) => i.id === id).priority === it.priority) return;
    commit(`Moved "${it.title}" in ${shortSquad(squadById(it.squad))}`, { items });
  },
  include(id) {
    const it = itemById(id);
    commit(`${it.included === false ? 'Included' : 'Left out'} "${it.title}"`, { items: toggleIncluded(state.items, id) });
  },
  throughput(sqId, n) {
    if (n === state.throughput[sqId]) return;
    commit(`Changed ${shortSquad(squadById(sqId))} throughput to ${n} threads a month`, { throughput: { ...state.throughput, [sqId]: n } });
  },
  change(id, krId, amount) {
    const it = itemById(id), k = krById(krId), was = (it.changes || {})[krId] || 0;
    if (amount === was) return;
    commit(`Changed predicted change for "${it.title}" on key result ${krId} from ${signed(k, was)} to ${signed(k, amount)}`, { items: setChange(state.items, id, krId, amount) });
  },
};

function select(id, toggle = true) {
  ui.selected = toggle && ui.selected === id ? null : id;
  if (ui.selected) ui.kr = null;
  render();
}
function selectKr(id) {
  ui.kr = ui.kr === id ? null : id;
  if (ui.kr) ui.selected = null;
  render();
}
// keep the top of the board (title, headline, objective headings) frozen while the work scrolls underneath
function pinTop() {
  const tb = $('#topbar'), hl = $('#headline'), root = document.documentElement.style;
  root.setProperty('--pin1', tb.offsetHeight + 'px');
  root.setProperty('--pin2', tb.offsetHeight + 'px');
  root.setProperty('--pin3', tb.offsetHeight + $('#okrs').offsetHeight + 'px');
}
new ResizeObserver(pinTop).observe($('#headline'));
new ResizeObserver(pinTop).observe($('#topbar'));
new ResizeObserver(pinTop).observe($('#okrs'));
function setView(v) { if (ui.view !== v) { ui.view = v; render(); window.scrollTo({ top: 0 }); } }
function focusItem(id) {
  const n = $(`.lane button[data-id="${id}"]`) || $(`.card[data-id="${id}"]`) || $(`.later-card[data-id="${id}"]`);
  if (n) n.focus();
}

// ---- keyboard: arrows move the selection, Alt+arrows reprioritise ---------------------------------------------------
function navigate(key) {
  const roadmap = ui.view === 'roadmap';
  if (!roadmap) {
    const cols = data.squads.map((sq) => orderOf(sq.id));
    const cur = ui.selected ? itemById(ui.selected) : null;
    if (!cur) { const t = cols.find((c) => c.length)[0]; select(t.id, false); focusItem(t.id); return; }
    let ci = data.squads.findIndex((q) => q.id === cur.squad), ri = cols[ci].indexOf(cur);
    if (key === 'ArrowDown') ri = Math.min(cols[ci].length - 1, ri + 1);
    else if (key === 'ArrowUp') ri = Math.max(0, ri - 1);
    else { ci = Math.max(0, Math.min(cols.length - 1, ci + (key === 'ArrowRight' ? 1 : -1))); ri = Math.min(ri, cols[ci].length - 1); }
    const t = cols[ci][ri]; if (!t) return;
    select(t.id, false); focusItem(t.id); return;
  }  const seqs = data.squads.map((sq) => (roadmap ? squadSequence(state.items, model.sched, sq.id) : orderOf(sq.id)));
  const firstOf = (arr) => arr.find((i) => !roadmap || model.sched.items[i.id].scheduled) || arr[0];
  let target = null;
  if (!ui.selected) target = firstOf(seqs.find((a) => a.length) || []);
  else {
    const it = itemById(ui.selected);
    const si = data.squads.findIndex((s) => s.id === it.squad);
    const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
    if (roadmap ? horizontal : !horizontal) {
      // along the squad: left and right on the roadmap, up and down on the board
      const arr = seqs[si], i = arr.indexOf(it) + (key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1);
      target = arr[Math.max(0, Math.min(arr.length - 1, i))];
    } else {
      const step = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : -1;
      let ti = si + step;
      while (ti >= 0 && ti < seqs.length && !seqs[ti].length) ti += step;
      if (ti < 0 || ti >= seqs.length) return;
      const arr = seqs[ti], r = model.sched.items[it.id];
      const sched = arr.filter((i) => model.sched.items[i.id].scheduled);
      if (!roadmap) target = arr[Math.min(seqs[si].indexOf(it), arr.length - 1)];
      else if (r.scheduled && sched.length) {
        const mid = (r.startPos + r.finishPos) / 2;
        const mids = (i) => { const q = model.sched.items[i.id]; return (q.startPos + q.finishPos) / 2; };
        target = sched.reduce((best, i) => (Math.abs(mids(i) - mid) < Math.abs(mids(best) - mid) ? i : best), sched[0]);
      } else target = arr[arr.length - 1];
    }
  }
  if (!target) return;
  select(target.id, false);
  focusItem(target.id);
}

function openKeys() {
  const d = $('#keys');
  const rows = [['Arrow keys', 'Move the selection'], ['Alt + ↑ / ↓', 'Move the selected item earlier or later in its squad'], ['[  ]', 'Make the selected item smaller or bigger'], ['X', 'Leave the selected item out of the plan, or put it back'], ['V', 'Switch between the planning board and the roadmap'], ['Ctrl + Z', 'Undo'], ['R', 'Reset to the baseline plan'], ['Esc', 'Clear the selection'], ['?', 'This list']];
  d.innerHTML = `<h2>Keyboard</h2><table>${rows.map(([k, t]) => `<tr><th scope="row"><kbd>${esc(k)}</kbd></th><td>${esc(t)}</td></tr>`).join('')}</table><form method="dialog"><button class="tbtn" autofocus>Close</button></form>`;
  if (!d.open) d.showModal();
}

document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, select')) { if (e.key === 'Escape') e.target.blur(); return; }
  if ($('#keys').open) return;
  const k = e.key;
  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey) return;
  if (e.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) {
    if (!ui.selected) return;
    e.preventDefault(); const id = ui.selected;
    actions.priority(id, k === 'ArrowUp' ? -1 : 1); focusItem(id); return;
  }
  if (e.altKey) return;
  if (k.startsWith('Arrow')) { if (e.target !== document.body && !e.target.closest('.board, .plan')) return; e.preventDefault(); navigate(k); return; }
  const lower = k.toLowerCase();
  if (lower === 'r') reset();
  else if (lower === 'v') setView(ui.view === 'board' ? 'roadmap' : 'board');
  else if (k === '?') openKeys();
  else if (k === '[' && ui.selected) { const id = ui.selected; actions.resize(id, -1); focusItem(id); }
  else if (k === ']' && ui.selected) { const id = ui.selected; actions.resize(id, 1); focusItem(id); }
  else if (lower === 'x' && ui.selected) { const id = ui.selected; actions.include(id); focusItem(id); }
  else if (k === 'Escape') {
    const p = $('#legendPop');
    if (p && !p.hidden) { p.hidden = true; $('#legendInfo').setAttribute('aria-expanded', 'false'); $('#legendInfo').focus(); }
    else if (ui.selected || ui.kr) { ui.selected = null; ui.kr = null; render(); }
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.classList.contains('tpin')) {
    const n = Math.round(Number(t.value));
    if (!Number.isFinite(n) || n < 1 || n > 99) { t.value = state.throughput[t.dataset.tp]; return; }
    actions.throughput(t.dataset.tp, n); return;
  }
  if (t.dataset.pc && ui.selected) {
    const k = krById(t.dataset.pc), v = Number(t.value);
    if (t.value === '' || !Number.isFinite(v)) { render(); return; }
    actions.change(ui.selected, k.id, fromField(k, v)); return;
  }
  if (t.dataset.pcadd !== undefined && ui.selected && t.value) {
    const k = krById(t.value);
    actions.change(ui.selected, k.id, k.unit === 'gbp' ? 50000 : k.direction === 'down' ? -1 : 1);
    const n = $(`[data-pc="${k.id}"]`); if (n) n.focus();
  }
});

// ---- clicks and dragging ---------------------------------------------------------------------------------------------
let drag = null, justDragged = false;
document.addEventListener('click', (e) => {
  if (justDragged) return;
  if (e.target.closest('[data-try]')) { actions.moveTo('p4', 0); return; }
  const act = e.target.closest('[data-act]');
  if (act && ui.selected) {
    const id = ui.selected, a = act.dataset.act;
    if (a === 'size') actions.size(id, act.dataset.size);
    if (a === 'up') actions.priority(id, -1);
    if (a === 'down') actions.priority(id, 1);
    if (a === 'include') actions.include(id);
    return;
  }
  const v = e.target.closest('[data-view]');
  if (v) { setView(v.dataset.view); return; }
  const tog = e.target.closest('[data-tog]');
  if (tog) { if (tog.dataset.tog === 'reset') reset(); if (tog.dataset.tog === 'undo') undo(); if (tog.dataset.tog === 'save') savePlan(); if (tog.dataset.tog === 'original') restoreOriginal(); return; }
  if (e.target.closest('#shortcuts')) { openKeys(); return; }
  const krBtn = e.target.closest('[data-kr]');
  if (krBtn) { selectKr(krBtn.dataset.kr); return; }
  const t = e.target.closest('[data-id]');
  if (t && (t.closest('.lane') || t.closest('.later') || t.closest('.cards'))) { select(t.dataset.id); return; }
  if (!e.target.closest('.legend')) { const p = $('#legendPop'); if (p && !p.hidden) { p.hidden = true; $('#legendInfo').setAttribute('aria-expanded', 'false'); } }
  if (e.target.closest('.rowplot, .board, .plan') && !e.target.closest('button, input') && (ui.selected || ui.kr)) { ui.selected = null; ui.kr = null; render(); }
});

// drag a bar sideways (roadmap) or a card up and down (board) to change its priority; Alt + arrows and the Earlier and Later buttons do the same without a pointer
const clearDrag = () => { if (!drag) return; for (const c of document.querySelectorAll('.card.drop')) c.classList.remove('drop'); for (const n of drag.host.querySelectorAll(`[data-id="${drag.id}"]`)) { n.style.transform = ''; n.classList.remove('drag'); } document.body.classList.remove('dragging'); };
document.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const b = e.target.closest('.lane [data-id]');
  if (!b || b.classList.contains('ghost')) return;
  drag = { id: b.dataset.id, x0: e.clientX, y0: e.clientY, started: false, card: b.classList.contains('card'), host: b.closest('.lane, #plan') };
});
document.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
  if (!drag.started && Math.hypot(dx, dy) > 8) { drag.started = true; hideTip(); document.body.classList.add('dragging'); }
  if (drag.started && drag.card) { const sq = itemById(drag.id).squad; for (const c of drag.host.querySelectorAll('.card')) c.classList.toggle('drop', c.dataset.id !== drag.id && itemById(c.dataset.id).squad === sq); }
  if (drag.started) for (const n of drag.host.querySelectorAll(`[data-id="${drag.id}"]`)) { n.style.transform = drag.card ? `translate(${dx}px, ${dy}px)` : `translateX(${dx}px)`; n.classList.add('drag'); }
});
document.addEventListener('pointerup', (e) => {
  if (!drag) return;
  const over = drag.started && drag.card ? document.elementFromPoint(e.clientX, e.clientY) : null;
  const d = drag; clearDrag(); drag = null;
  if (!d.started) return;
  justDragged = true; setTimeout(() => { justDragged = false; }, 0);
  const it = itemById(d.id);
  const others = state.items.filter((i) => i.squad === it.squad && i.id !== d.id).sort((a, b) => a.priority - b.priority);
  let idx;
  if (d.card) {
    // drop on another card from the same squad to take its place in that squad's priority order
    const tgt = over && over.closest('.card');
    for (const c of document.querySelectorAll('.card.drop')) c.classList.remove('drop');
    if (!tgt || tgt.dataset.id === d.id || itemById(tgt.dataset.id).squad !== it.squad) { render(); return; }
    idx = others.findIndex((o) => o.id === tgt.dataset.id);
    if (itemById(tgt.dataset.id).priority > it.priority) idx += 1;
  } else {
    const dropX = e.clientX - d.host.getBoundingClientRect().left;
    const timed = others.filter((i) => model.sched.items[i.id].scheduled).sort((a, b) => model.sched.items[a.id].startPos - model.sched.items[b.id].startPos);
    const before = timed.find((i) => { const r = model.sched.items[i.id]; return xOf((r.startPos + r.finishPos) / 2) > dropX; });
    idx = before ? others.indexOf(before) : (timed.length ? others.indexOf(timed[timed.length - 1]) + 1 : others.length);
  }
  actions.moveTo(d.id, idx);
});
document.addEventListener('pointercancel', () => { clearDrag(); drag = null; });

// ---- reordering a card: lift it, the others make room, the numbers update live, drop to settle -----------------------
let cd = null;
function flipSiblings(col, mutate) {
  const nodes = [...col.querySelectorAll('.card')];
  const before = new Map(nodes.map((n) => [n, n.getBoundingClientRect()]));
  mutate();
  if (reduceMotion()) return;
  for (const n of nodes) {
    if (n.classList.contains('placeholder')) continue;
    const a = before.get(n), b = n.getBoundingClientRect(), dy = a.top - b.top;
    if (Math.abs(dy) < 1) continue;
    n.style.transition = 'none'; n.style.transform = `translateY(${dy}px)`;
    requestAnimationFrame(() => { n.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)'; n.style.transform = ''; });
  }
}
function previewItems(items) {
  const s0 = state, m0 = model, v0 = vm;
  state = { ...state, items }; model = computeModel(data, state); vm = valueModel(data, state, model);
  renderHeadline(); renderOkrs();
  state = s0; model = m0; vm = v0;
}
function slotIndex(col, y) {
  const top = col.getBoundingClientRect().top;
  const sibs = [...col.querySelectorAll('.card:not(.placeholder)')];
  return sibs.filter((c) => c.offsetTop + c.offsetHeight / 2 < y - top).length;
}
function placePlaceholder() {
  const col = cd.col, idx = slotIndex(col, cd.y);
  const sibs = [...col.querySelectorAll('.card:not(.placeholder)')];
  const cur = [...col.querySelectorAll('.card')].indexOf(cd.el);
  if (idx === cur) return;
  flipSiblings(col, () => col.insertBefore(cd.el, sibs[idx] || null));
  cd.idx = idx;
  previewItems(moveTo(state.items, cd.id, idx));
}
function dragFrame() {
  if (!cd || !cd.started) return;
  const top = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--pin3')) + 120 || 300;
  const edge = 70;
  if (cd.y > innerHeight - edge) window.scrollBy(0, Math.min(22, (cd.y - (innerHeight - edge)) / 2 + 4));
  else if (cd.y < top + edge) window.scrollBy(0, -Math.min(22, (top + edge - cd.y) / 2 + 4));
  cd.clone.style.top = cd.y - cd.offY + 'px';
  placePlaceholder();
  cd.raf = requestAnimationFrame(dragFrame);
}
function endDrag() {
  if (!cd) return;
  cancelAnimationFrame(cd.raf);
  if (cd.clone) cd.clone.remove();
  cd.el.classList.remove('placeholder');
  document.body.classList.remove('dragging');
  document.querySelectorAll('.dragcol').forEach((n) => n.classList.remove('dragcol'));
  ui.dragging = null;
}
document.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || ui.view !== 'board') return;
  const c = e.target.closest('.card[data-id]');
  if (!c || e.pointerType === 'touch' && !e.target.closest('.grip')) return;
  cd = { id: c.dataset.id, el: c, col: c.closest('.cards'), x0: e.clientX, y0: e.clientY, y: e.clientY, started: false, idx: null };
});
document.addEventListener('pointermove', (e) => {
  if (!cd) return;
  cd.y = e.clientY;
  if (!cd.started) {
    if (Math.hypot(e.clientX - cd.x0, e.clientY - cd.y0) < 6) return;
    cd.started = true; hideTip();
    const r = cd.el.getBoundingClientRect();
    cd.offX = cd.x0 - r.left; cd.offY = cd.y0 - r.top; cd.home = [...cd.col.querySelectorAll('.card')].indexOf(cd.el); cd.idx = cd.home;
    const clone = cd.el.cloneNode(true);
    clone.removeAttribute('tabindex'); clone.setAttribute('aria-hidden', 'true'); clone.classList.add('floating');
    Object.assign(clone.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    document.body.appendChild(clone); cd.clone = clone;
    cd.el.classList.add('placeholder');
    cd.col.closest('.col').classList.add('dragcol');
    document.body.classList.add('dragging');
    ui.dragging = itemById(cd.id).title;
    previewItems(state.items);
    cd.raf = requestAnimationFrame(dragFrame);
  }
  cd.clone.style.left = e.clientX - cd.offX + 'px';
  cd.clone.style.top = e.clientY - cd.offY + 'px';
});
document.addEventListener('pointerup', (e) => {
  if (!cd) return;
  const d = cd;
  if (!d.started) { cd = null; return; }
  justDragged = true; setTimeout(() => { justDragged = false; }, 0);
  cancelAnimationFrame(d.raf);
  const slot = d.el.getBoundingClientRect();
  const finish = () => {
    endDrag(); cd = null;
    if (d.idx === d.home) { render(); return; }
    ui.landed = d.id; setTimeout(() => { ui.landed = null; document.querySelectorAll('.card.landed').forEach((n) => n.classList.remove('landed')); }, 1100);
    actions.moveTo(d.id, d.idx);
  };
  if (reduceMotion()) return finish();
  d.clone.classList.add('settling');
  d.clone.style.left = slot.left + 'px'; d.clone.style.top = slot.top + 'px';
  setTimeout(finish, 190);
});
document.addEventListener('pointercancel', () => { if (cd && cd.started) { endDrag(); cd = null; render(); } else cd = null; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cd && cd.started) { endDrag(); cd = null; render(); } }, true);

const tip = $('#tip');
function showTip(e) {
  const t = e.target.closest && e.target.closest('[data-id]');
  if (!t || !(t.closest('.lane') || t.closest('.later')) || t.classList.contains('ghost')) return hideTip();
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

addEventListener('beforeprint', () => { ui.printing = true; layout(); buildBoard(); render(); });
addEventListener('afterprint', () => { ui.printing = false; layout(); buildBoard(); render(); });
let resizeTimer;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { layout(); buildBoard(); render(); }, 120); });

// ---- start -----------------------------------------------------------------------------------------------------------
async function start() {
  data = await (await fetch('data.json')).json();
  baselineState = { items: structuredClone(data.items), throughput: Object.fromEntries(data.squads.map((s) => [s.id, s.throughput])) };
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE)); } catch (e) { saved = null; }
  const ids = new Set(data.items.map((i) => i.id));
  if (saved && Array.isArray(saved.items) && saved.items.length === data.items.length && saved.items.every((i) => ids.has(i.id)) && saved.throughput) {
    baselineState = { items: saved.items, throughput: saved.throughput }; savedPlan = true; document.body.dataset.saved = '1';
  }
  state = structuredClone(baselineState);
  baselineModel = computeModel(data, baselineState);
  baselineVm = valueModel(data, baselineState, baselineModel);
  model = baselineModel;
  renderLegend();
  layout();
  buildBoard();
  render();
}
start();
