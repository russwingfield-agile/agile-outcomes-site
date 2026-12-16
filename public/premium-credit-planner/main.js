// Planning view, 2027. State lives in memory only; every redraw is derived from (items, throughput) by lib/engine.js.
import { computeModel, compareModels, reprioritise, moveTo, resize, setSize, setChange, toggleIncluded, SIZES, SIZE_THREADS, SIZE_NAMES, squadSequence } from './lib/engine.js';
import { MONTHS, MONTHS_SHORT, CATEGORY_NAMES, CATEGORY_GLYPH, weekOf, sizeLabel, describeChange, fmtValue, fmtMoney, fmtDelta, statusText, STATUS_ICON, STATUS_SHORT } from './lib/format.js';
import { announcement, describeDiff } from './lib/explain.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SHARP = 26; // the first 26 weeks (January to June) are drawn in full
const SVGNS = 'http://www.w3.org/2000/svg';

let data, baselineState, baselineModel, state, model, starts;
let past = [], seq = 0;
const ui = { selected: null, kr: null, ghosts: true, log: false, invest: false, table: false, printing: false, plotW: 1100, rove: null };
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
const unitLabel = (k) => (k.unit === 'gbp' ? '£k annualised' : k.unit === 'percent' ? 'points' : 'days');
const toField = (k, v) => (k.unit === 'gbp' ? +(v / 1000).toFixed(1) : v);
const fromField = (k, v) => (k.unit === 'gbp' ? Math.round(v * 1000) : v);

function drawInspector() {
  const box = $('#inspector');
  const it = ui.selected && itemById(ui.selected);
  const active = document.activeElement;
  const f = active && box.contains(active) ? active.dataset.f : null;
  if (!it) {
    box.innerHTML = ui.kr
      ? `<span class="hint">Showing the work that moves key result ${ui.kr}. Select a bar to see its detail and change it.</span>`
      : '<span class="hint">Select a bar (or press an arrow key) to see what it is, what it waits for and when it lands. Then change its size, its priority, whether it is in the plan, or what it is predicted to change.</span>';
    return;
  }
  const r = model.sched.items[it.id];
  const dep = it.dependsOn && itemById(it.dependsOn);
  const depTxt = dep ? ` · needs <b>${esc(dep.title)}</b> (${esc(shortSquad(squadById(dep.squad)))})` + (r.readyWeek != null && r.waiting.length ? `, ready ${weekOf(data.calendar, r.readyWeek)}` : '') : '';
  const order = state.items.filter((i) => i.squad === it.squad).sort((a, b) => a.priority - b.priority);
  const pos = order.findIndex((i) => i.id === it.id);
  const links = Object.entries(it.changes || {}).filter(([, v]) => v);
  const unlinked = data.keyResults.filter((k) => !(it.changes || {})[k.id]);
  box.innerHTML = `<div class="irow"><div class="ihead"><h2>${esc(it.title)}${it.earlyInput ? ' <span class="tag" title="Early risk, compliance and operations input needed">early risk, compliance and operations input</span>' : ''}</h2>
    <span class="meta">${esc(shortSquad(squadById(it.squad)))} · ${CATEGORY_GLYPH[it.category]} ${CATEGORY_NAMES[it.category]} · ${it.status === 'in-play' ? `in play, ${Math.min(it.done, SIZE_THREADS[it.size])} of ${SIZE_THREADS[it.size]} threads done` : 'not started'} · priority ${pos + 1} of ${order.length} · ${finishText(it)}${depTxt}</span></div>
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
  const f = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.tog : null;
  box.innerHTML = `
    <button type="button" class="tbtn" data-tog="undo" ${past.length ? '' : 'disabled'}>Undo<kbd>Ctrl Z</kbd></button>
    <button type="button" class="tbtn" data-tog="ghosts" aria-pressed="${ui.ghosts}">Ghosts<kbd>G</kbd></button>
    <button type="button" class="tbtn" data-tog="invest" aria-pressed="${ui.invest}">Investment<kbd>I</kbd></button>
    <button type="button" class="tbtn" data-tog="table" aria-pressed="${ui.table}">Table<kbd>V</kbd></button>
    <button type="button" class="tbtn" data-tog="log" aria-pressed="${ui.log}" aria-controls="logDrawer">Decisions log <span class="count">${state.log.length}</span><kbd>L</kbd></button>
    <button type="button" class="tbtn" data-tog="reset" ${changed ? '' : 'disabled'}>Reset<kbd>R</kbd></button>
    <button type="button" class="tbtn" data-tog="keys" aria-haspopup="dialog">Keys<kbd>?</kbd></button>`;
  if (f) { const n = box.querySelector(`[data-tog="${f}"]`); if (n && !n.disabled) n.focus(); }
}

// ---- outcomes: objectives and key results, linked to the work -------------------------------------------------------
function renderOutcomes() {
  const selKrs = ui.selected ? Object.keys(itemById(ui.selected).changes || {}) : [];
  $('#outcomes').innerHTML = data.objectives.map((o) => {
    const st = model.objectives[o.id];
    const krs = data.keyResults.filter((k) => k.objective === o.id);
    return `<article class="obj st-${st}">
      <h2 class="oh"><span class="ob">Objective ${o.id}</span> ${esc(o.title)}</h2>
      <p class="ostat"><span class="ic" aria-hidden="true">${STATUS_ICON[st]}</span> ${STATUS_SHORT[st]}<span class="sr-only">, the worst of its key results</span></p>
      <ul class="krs">${krs.map((k) => {
        const s = model.status[k.id];
        const short = s.state === 'never' ? 'Not in 2027' : (s.state === 'late' ? MONTHS_SHORT[s.monthMet] + ', needed ' + MONTHS_SHORT[k.neededBy] : MONTHS_SHORT[s.monthMet] + (k.neededBy != null ? ', needed ' + MONTHS_SHORT[k.neededBy] : ''));
        return `<li><button type="button" class="kr st-${s.state}${ui.kr === k.id ? ' on' : ''}${selKrs.includes(k.id) ? ' linked' : ''}" data-kr="${k.id}" aria-pressed="${ui.kr === k.id}" aria-label="Key result ${k.id}, ${esc(k.title)}, from ${fmtValue(k, k.baseline)} to ${fmtValue(k, k.target)}. ${statusText(k, s)}">
          <span class="ic" aria-hidden="true">${STATUS_ICON[s.state]}</span><span class="kt" title="${esc(k.title)}: ${fmtValue(k, k.baseline)} to ${fmtValue(k, k.target)}"><b>${k.id}</b> ${esc(k.title)}</span><span class="ks">${short}</span></button></li>`;
      }).join('')}</ul></article>`;
  }).join('');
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
  let h = `<div class="slabel head">Value: run rate by month</div><div class="splot head"><div class="sm">${Array.from({ length: 12 }, (_, m) => `<span class="${m >= 6 ? 'faded' : ''}" style="left:${xOf(starts[m])}px;width:${xOf(starts[m + 1]) - xOf(starts[m])}px">${MONTHS_SHORT[m]}</span>`).join('')}</div></div><div class="sright head">Status · end of June · December</div>`;
  for (const k of data.keyResults) {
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
    const j = money ? cur[5] - k.baseline : cur[5], d = money ? cur[11] - k.baseline : cur[11];
    const f = (v) => (money ? fmtMoney(v, true) : fmtValue(k, v));
    const right = `<span class="sst st-${s.state}"><span class="ic" aria-hidden="true">${STATUS_ICON[s.state]}</span>${STATUS_SHORT[s.state]}</span><span class="vv"><b>${f(j)}</b> · <b>${f(d)}</b></span>`;
    const cls = `krrow${ui.kr === k.id ? ' on' : ''}${selKrs.includes(k.id) ? ' linked' : ''}`;
    h += stripRow(`<b>${k.id}</b> ${esc(k.title)}`, `${fmtValue(k, k.baseline)} → ${fmtValue(k, k.target)}${k.neededBy != null ? ', needed ' + MONTHS_SHORT[k.neededBy] : ''}${k.direction === 'down' ? ' (lower is better)' : ''}`, svg, right, cls);
  }
  // total across money key results
  const money = data.keyResults.filter((k) => k.unit === 'gbp');
  const tot = (m, mod) => money.reduce((t, k) => t + mod.series[k.id][m] - k.baseline, 0);
  const curT = Array.from({ length: 12 }, (_, m) => tot(m, model)), baseT = Array.from({ length: 12 }, (_, m) => tot(m, baselineModel));
  const hi = Math.max(...curT, ...baseT, 1);
  const yT = (v) => 6 + (H - 4) * (1 - v / hi);
  let svg = `<svg width="${ui.plotW}" height="${H + 8}" role="img" aria-label="Total annualised value in place across money key results: ${fmtMoney(curT[5])} at the end of June, ${fmtMoney(curT[11])} at the end of December">`;
  if (ui.ghosts && !sameSeries(curT, baseT)) svg += lines(baseT, yT, '', 0, true);
  svg += lines(curT, yT, 'var(--accent)', 2.8, false) + '</svg>';
  const dJ = model.valueJune - baselineModel.valueJune, dD = model.valueDec - baselineModel.valueDec;
  const was = (d, b) => (Math.abs(d) > 1 ? `<span class="was">was ${fmtMoney(b)} (${fmtMoney(d, true)})</span>` : '');
  h += stripRow('Annualised value in place', 'Money key results: run rate, not cash', svg,
    `<span class="tot">June <b>${fmtMoney(model.valueJune)}</b>${was(dJ, baselineModel.valueJune)}</span><span class="tot">December <b>${fmtMoney(model.valueDec)}</b>${was(dD, baselineModel.valueDec)}</span>`, 'total');
  const strip = $('#strip');
  strip.className = 'strip grid sgrid';
  strip.style.setProperty('--srow', H + 'px');
  strip.innerHTML = h;
  zoneDecor(strip, 0, 34 + data.keyResults.length * (H + 6) + 62);
}

// ---- plan realism: is the plan above what the squad has really delivered? -------------------------------------------
function renderRealism() {
  for (const sq of data.squads) {
    const m = $(`[data-rm="${sq.id}"]`);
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

// ---- investment: planned threads by category, per squad, for the half-year and the full year ----------------------------
const CATS = ['okr', 'strategic', 'mandatory', 'tech'];
function spendBySquad() {
  const out = {};
  for (const sq of data.squads) out[sq.id] = { h1: { okr: 0, strategic: 0, mandatory: 0, tech: 0 }, fy: { okr: 0, strategic: 0, mandatory: 0, tech: 0 } };
  for (const it of state.items) {
    const r = model.sched.items[it.id];
    if (!r.scheduled) continue;
    r.spend.forEach((v, w) => { out[it.squad].fy[it.category] += v; if (w < SHARP) out[it.squad].h1[it.category] += v; });
  }
  return out;
}
const sum = (o) => CATS.reduce((t, c) => t + o[c], 0);
function stack(o, scale, label) {
  return CATS.filter((c) => o[c] > 0.05).map((c) => {
    const w = o[c] * scale;
    return `<span class="iseg cat-${c}" style="width:${w}px" title="${CATEGORY_NAMES[c]}: ${Math.round(o[c])} threads"><span aria-hidden="true">${w > 34 ? CATEGORY_GLYPH[c] + ' ' + Math.round(o[c]) : w > 16 ? CATEGORY_GLYPH[c] : ''}</span></span>`;
  }).join('') + `<span class="sr-only">${label}: ${CATS.map((c) => CATEGORY_NAMES[c] + ' ' + Math.round(o[c])).join(', ')} threads</span>`;
}
function renderInvest() {
  const box = $('#invest'), board = $('#board');
  board.classList.toggle('invest-on', ui.invest);
  box.hidden = !ui.invest;
  if (!ui.invest) { box.innerHTML = ''; return; }
  const sp = spendBySquad();
  const maxFy = Math.max(...data.squads.map((sq) => sum(sp[sq.id].fy)));
  const W = ui.plotW - 64, scale = (W - 4) / maxFy;
  const tot = { h1: { okr: 0, strategic: 0, mandatory: 0, tech: 0 }, fy: { okr: 0, strategic: 0, mandatory: 0, tech: 0 } };
  let h = `<div class="slabel head">Investment by category</div><div class="splot head ikey">${CATS.map((c) => `<span class="ikeyi"><span class="iseg cat-${c} sw"><span aria-hidden="true">${CATEGORY_GLYPH[c]}</span></span>${CATEGORY_NAMES[c]}</span>`).join('')}<span class="ikeyi muted">threads in work that finishes in 2027</span></div><div class="sright head">Jan–Jun · Jan–Dec</div>`;
  for (const sq of data.squads) {
    const o = sp[sq.id];
    for (const c of CATS) { tot.h1[c] += o.h1[c]; tot.fy[c] += o.fy[c]; }
    h += `<div class="slabel ivrow"><b>${esc(shortSquad(sq))}</b></div>
      <div class="splot ivrow"><div class="ibars"><span class="ilab">Jan–Jun</span><span class="istack">${stack(o.h1, scale, shortSquad(sq) + ', January to June')}</span><span class="ilab">Jan–Dec</span><span class="istack">${stack(o.fy, scale, shortSquad(sq) + ', full year')}</span></div></div>
      <div class="sright ivrow"><span class="vv"><b>${Math.round(sum(o.h1))}</b> · <b>${Math.round(sum(o.fy))}</b> threads</span></div>`;
  }
  const tScale = (W - 4) / sum(tot.fy), pct = (o) => CATS.map((c) => `${CATEGORY_GLYPH[c]}${Math.round((o[c] / sum(o)) * 100)}%`).join(' ');
  h += `<div class="slabel ivrow total"><b>All squads</b><span class="ssub">Own scale: the full width is all planned threads</span></div>
    <div class="splot ivrow total"><div class="ibars"><span class="ilab">Jan–Jun</span><span class="istack">${stack(tot.h1, tScale * 2, 'All squads, January to June')}</span><span class="ilab">Jan–Dec</span><span class="istack">${stack(tot.fy, tScale, 'All squads, full year')}</span></div></div>
    <div class="sright ivrow total"><span class="tot">Jan–Jun <b>${Math.round(sum(tot.h1))}</b><span class="was">${pct(tot.h1)}</span></span><span class="tot">Jan–Dec <b>${Math.round(sum(tot.fy))}</b><span class="was">${pct(tot.fy)}</span></span></div>`;
  box.className = 'invest grid sgrid';
  box.innerHTML = h;
  zoneDecor(box, 0, 31 + data.squads.length * 40 + 64);
}

// ---- table view: the timeline and the value strip as plain tables ----------------------------------------------------
function renderTable() {
  const tv = $('#tableView');
  $('#scroller').hidden = ui.table; $('#outcomes').hidden = ui.table; $('#inspector').hidden = ui.table;
  tv.hidden = !ui.table;
  if (!ui.table) return;
  const cal = data.calendar;
  const itemRows = data.squads.map((sq) => squadSequence(state.items, model.sched, sq.id).map((it) => {
    const r = model.sched.items[it.id], dep = it.dependsOn && itemById(it.dependsOn);
    return `<tr><th scope="row">${esc(it.title)}</th><td>${esc(shortSquad(sq))}</td><td>${it.size} (${SIZE_THREADS[it.size]})</td><td>${CATEGORY_GLYPH[it.category]} ${CATEGORY_NAMES[it.category]}</td><td>${it.priority}</td>
      <td>${it.status === 'in-play' ? `In play, ${Math.min(it.done, SIZE_THREADS[it.size])} threads done` : 'Not started'}</td>
      <td>${r.scheduled ? weekOf(cal, r.startWeek).replace('week of ', '') : '–'}</td><td>${r.scheduled ? weekOf(cal, r.finishWeek).replace('week of ', '') : r.reason === 'excluded' ? 'Excluded (Later)' : 'Later'}</td>
      <td>${dep ? esc(dep.title) : ''}</td><td>${esc(effectsText(it).replace('no predicted change to a key result', 'none'))}</td></tr>`;
  }).join('')).join('');
  const krRows = data.keyResults.map((k) => {
    const s = model.status[k.id], ser = model.series[k.id];
    return `<tr><th scope="row">${k.id} ${esc(k.title)}</th><td>${fmtValue(k, k.baseline)}</td><td>${fmtValue(k, k.target)}</td><td>${k.neededBy != null ? MONTHS[k.neededBy] : '–'}</td><td>${STATUS_ICON[s.state]} ${esc(statusText(k, s))}</td>${ser.map((v) => `<td>${fmtValue(k, v)}</td>`).join('')}</tr>`;
  }).join('');
  const money = data.keyResults.filter((k) => k.unit === 'gbp');
  const totRow = `<tr><th scope="row">Annualised value in place (money key results)</th><td></td><td></td><td></td><td></td>${Array.from({ length: 12 }, (_, m) => `<td>${fmtMoney(money.reduce((t, k) => t + model.series[k.id][m] - k.baseline, 0))}</td>`).join('')}</tr>`;
  tv.innerHTML = `<h2>Plan as tables</h2>
    <table><caption>Squads</caption><thead><tr><th scope="col">Squad</th><th scope="col">Throughput, threads a month</th><th scope="col">Last six months averaged</th><th scope="col">Plan realism</th></tr></thead><tbody>${data.squads.map((sq) => { const avg = sq.trailing.reduce((t, v) => t + v, 0) / 6; return `<tr><th scope="row">${esc(sq.name)}</th><td>${state.throughput[sq.id]}</td><td>${Math.round(avg * 10) / 10}</td><td>${state.throughput[sq.id] > avg * 1.1 ? '! Plan above recent delivery' : 'In line'}</td></tr>`; }).join('')}</tbody></table>
    <table><caption>Work items, by squad in the order they are worked. Weeks are week-commencing dates.</caption><thead><tr><th scope="col">Item</th><th scope="col">Squad</th><th scope="col">Size (threads)</th><th scope="col">Category</th><th scope="col">Priority</th><th scope="col">Status</th><th scope="col">Starts</th><th scope="col">Finishes</th><th scope="col">Needs</th><th scope="col">Predicted change</th></tr></thead><tbody>${itemRows}</tbody></table>
    <table><caption>Key results: run rate at the end of each month (January to June in full, July to December sketched)</caption><thead><tr><th scope="col">Key result</th><th scope="col">Baseline</th><th scope="col">Target</th><th scope="col">Needed by</th><th scope="col">Status</th>${MONTHS_SHORT.map((m) => `<th scope="col">${m}</th>`).join('')}</tr></thead><tbody>${krRows}${totRow}</tbody></table>`;
}

// ---- render everything ------------------------------------------------------------------------------------------------
function render() {
  model = computeModel(data, state);
  for (const sq of data.squads) drawCapacity(sq);
  drawDeps();
  drawLater();
  const first = data.squads.map((sq) => squadSequence(state.items, model.sched, sq.id)).flat().find((i) => model.sched.items[i.id].scheduled);
  ui.rove = ui.selected && model.sched.items[ui.selected].scheduled ? ui.selected : first && first.id;
  for (const sq of data.squads) sync(refs.rows[sq.id].lane, barSpecs(sq));
  drawInspector();
  renderOutcomes();
  renderRealism();
  renderInvest();
  renderTable();
  renderStrip();
  renderToggles();
  for (const inp of document.querySelectorAll('.tpin')) if (document.activeElement !== inp) inp.value = state.throughput[inp.dataset.tp];
  drawLog();
}

// ---- changing the plan ------------------------------------------------------------------------------------------------
const today = () => new Date().toISOString().slice(0, 10);
const signed = (k, v) => (v ? (k.unit === 'gbp' ? fmtMoney(v, true) : fmtDelta(k, v)) : 'none');

// every change is one undo step and one draft entry in the decisions log
function commit(text, next) {
  const prev = state;
  const nextState = { ...state, ...next };
  const after = computeModel(data, nextState);
  const diff = compareModels(data, model, after, nextState.items);
  const entry = { id: ++seq, text, ...describeDiff(data, diff, nextState.items), note: '', owner: '', date: today() };
  past.push(prev);
  state = { ...nextState, log: [entry, ...prev.log] };
  render();
  $('#live').textContent = announcement(data, diff, state.items);
}
function undo() {
  if (!past.length) return;
  const undone = state.log[0];
  state = past.pop();
  render();
  $('#live').textContent = 'Undone' + (undone ? ': ' + undone.text : '') + '.';
}
function reset() {
  if (JSON.stringify([state.items, state.throughput]) === JSON.stringify([baselineState.items, baselineState.throughput]) && !state.log.length) return;
  past.push(state);
  state = structuredClone(baselineState);
  render();
  $('#live').textContent = 'Plan reset to baseline. Undo brings the last plan back.';
}

const actions = {
  size(id, size) {
    const it = itemById(id); if (it.size === size) return;
    commit(`Resized "${it.title}" from ${SIZE_NAMES[it.size]} to ${SIZE_NAMES[size]} (${SIZE_THREADS[it.size]} to ${SIZE_THREADS[size]} threads)`, { items: setSize(state.items, id, size) });
  },
  resize(id, dir) { const it = itemById(id); const to = SIZES[SIZES.indexOf(it.size) + dir]; if (to) actions.size(id, to); },
  priority(id, dir) {
    const it = itemById(id), items = reprioritise(state.items, id, dir);
    if (items === state.items) return;
    const now = items.find((i) => i.id === id).priority;
    commit(`Moved "${it.title}" ${dir < 0 ? 'earlier' : 'later'} in ${shortSquad(squadById(it.squad))} (priority ${it.priority} to ${now})`, { items });
  },
  moveTo(id, index) {
    const it = itemById(id), items = moveTo(state.items, id, index);
    const now = items.find((i) => i.id === id).priority;
    if (now === it.priority) return;
    commit(`Moved "${it.title}" ${now < it.priority ? 'earlier' : 'later'} in ${shortSquad(squadById(it.squad))} (priority ${it.priority} to ${now})`, { items });
  },
  include(id) {
    const it = itemById(id);
    commit(`${it.included === false ? 'Included' : 'Excluded'} "${it.title}" ${it.included === false ? 'in' : 'from'} the plan`, { items: toggleIncluded(state.items, id) });
  },
  throughput(sqId, n) {
    if (n === state.throughput[sqId]) return;
    commit(`Changed ${shortSquad(squadById(sqId))} throughput from ${state.throughput[sqId]} to ${n} threads a month`, { throughput: { ...state.throughput, [sqId]: n } });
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
function focusItem(id) {
  const n = $(`.lane button[data-id="${id}"]`) || $(`.later-card[data-id="${id}"]`);
  if (n) n.focus();
}

// ---- keyboard: arrows move the selection, Alt+arrows reprioritise ---------------------------------------------------
function navigate(key) {
  const seqs = data.squads.map((sq) => squadSequence(state.items, model.sched, sq.id));
  const firstOf = (arr) => arr.find((i) => model.sched.items[i.id].scheduled) || arr[0];
  let target = null;
  if (!ui.selected) target = firstOf(seqs.find((a) => a.length) || []);
  else {
    const it = itemById(ui.selected);
    const si = data.squads.findIndex((s) => s.id === it.squad);
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      const arr = seqs[si], i = arr.indexOf(it) + (key === 'ArrowRight' ? 1 : -1);
      target = arr[Math.max(0, Math.min(arr.length - 1, i))];
    } else {
      const step = key === 'ArrowDown' ? 1 : -1;
      let ti = si + step;
      while (ti >= 0 && ti < seqs.length && !seqs[ti].length) ti += step;
      if (ti < 0 || ti >= seqs.length) return;
      const arr = seqs[ti], r = model.sched.items[it.id];
      const sched = arr.filter((i) => model.sched.items[i.id].scheduled);
      if (r.scheduled && sched.length) {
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
  const rows = [['← → ↑ ↓', 'Move the selection (left and right within a squad, up and down between squads)'], ['Alt + ↑ / ↓', 'Raise or lower the selected item in its squad\'s priority'], ['[  ]', 'Make the selected item smaller or bigger'], ['X', 'Include or exclude the selected item'], ['G', 'Show or hide ghost outlines of the baseline plan'], ['I', 'Investment view: colour by category'], ['V', 'Table view: the same information as the timeline and the value strip'], ['L', 'Decisions log'], ['Ctrl + Z', 'Undo'], ['R', 'Reset to baseline'], ['Esc', 'Close a panel, or clear the selection'], ['?', 'This list']];
  d.innerHTML = `<h2>Keyboard</h2><table>${rows.map(([k, t]) => `<tr><th scope="row"><kbd>${esc(k)}</kbd></th><td>${esc(t)}</td></tr>`).join('')}</table><form method="dialog"><button class="tbtn" autofocus>Close</button></form>`;
  if (!d.open) d.showModal();
}

document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, select') ) { if (e.key === 'Escape') e.target.blur(); return; }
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
  if (k.startsWith('Arrow')) { if (e.target !== document.body && !e.target.closest('.board')) return; e.preventDefault(); navigate(k); return; }
  const lower = k.toLowerCase();
  if (lower === 'g') { ui.ghosts = !ui.ghosts; render(); }
  else if (lower === 'i') { ui.invest = !ui.invest; render(); }
  else if (lower === 'v') { ui.table = !ui.table; render(); }
  else if (lower === 'r') reset();
  else if (lower === 'l') toggleLog();
  else if (k === '?') openKeys();
  else if (k === '[' && ui.selected) { const id = ui.selected; actions.resize(id, -1); focusItem(id); }
  else if (k === ']' && ui.selected) { const id = ui.selected; actions.resize(id, 1); focusItem(id); }
  else if (lower === 'x' && ui.selected) { const id = ui.selected; actions.include(id); focusItem(id); }
  else if (k === 'Escape') {
    const p = $('#legendPop');
    if (p && !p.hidden) { p.hidden = true; $('#legendInfo').setAttribute('aria-expanded', 'false'); $('#legendInfo').focus(); }
    else if (ui.log) toggleLog();
    else if (ui.selected || ui.kr) { ui.selected = null; ui.kr = null; render(); }
  }
});

// ---- decisions log ---------------------------------------------------------------------------------------------------
let logTrigger = null;
function toggleLog() {
  ui.log = !ui.log;
  const dr = $('#logDrawer');
  if (ui.log) { logTrigger = document.activeElement; dr._sig = null; }
  render();
  if (ui.log) $('#logClose').focus(); else if (logTrigger && logTrigger.isConnected) logTrigger.focus(); else $('[data-tog="log"]').focus();
}
function logText() {
  const lines = ['Decisions log: Planning view, 2027 (illustrative data)', ''];
  [...state.log].reverse().forEach((e, i) => {
    lines.push(`${i + 1}. ${e.text}`);
    lines.push(`   Date: ${e.date}   Owner: ${e.owner || 'not set'}`);
    if (e.moved.length) lines.push('   Items moved: ' + e.moved.join('; '));
    if (e.statuses.length) lines.push('   Key results: ' + e.statuses.join('; '));
    if (e.value.length) lines.push('   Value: ' + e.value.join('; '));
    if (!e.moved.length && !e.statuses.length && !e.value.length) lines.push('   No finish moved by a week or more.');
    lines.push('   Decision: ' + (e.note.trim() || 'not recorded'));
    lines.push('');
  });
  return lines.join('\n');
}
function drawLog() {
  const dr = $('#logDrawer');
  dr.hidden = !ui.log;
  if (!ui.log) return;
  const sig = state.log.map((e) => e.id).join(',');
  if (dr._sig === sig) return;
  dr._sig = sig;
  dr.innerHTML = `<div class="dhead"><h2 id="logTitle">Decisions log</h2>
      <button type="button" class="tbtn" id="logCopy" ${state.log.length ? '' : 'disabled'}>Copy as text</button>
      <button type="button" class="tbtn" id="logClose" aria-label="Close the decisions log">Close</button></div>
    <p class="dsub">Every change to the plan is drafted here with what moved because of it. Add the decision, an owner and a date, then copy it into the minutes.</p>
    ${state.log.length ? `<ol class="entries" reversed>${state.log.map((e) => `<li class="entry" data-eid="${e.id}">
      <p class="etext">${esc(e.text)}</p>
      ${e.moved.length || e.statuses.length || e.value.length ? `<ul class="what">${[...e.moved.map((t) => ['Item', t]), ...e.statuses.map((t) => ['Key result', t]), ...e.value.map((t) => ['Value', t])].map(([a, t]) => `<li><b>${a}:</b> ${esc(t)}</li>`).join('')}</ul>` : '<p class="muted">No finish moved by a week or more.</p>'}
      <label class="fld">Decision note<textarea rows="2" data-e="note" placeholder="What was decided, and why">${esc(e.note)}</textarea></label>
      <div class="two"><label class="fld">Owner<select data-e="owner"><option value="">Choose a role</option>${data.ownerRoles.map((r) => `<option${e.owner === r ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select></label>
      <label class="fld">Date<input type="date" data-e="date" value="${e.date}"></label></div>
      <button type="button" class="tbtn small" data-e="remove">Remove this entry</button></li>`).join('')}</ol>` : '<p class="muted">Nothing yet. Move, resize or exclude some work, or edit a throughput or a predicted change.</p>'}`;
}
document.addEventListener('input', (e) => {
  const li = e.target.closest('.entry'); const fld = e.target.dataset && e.target.dataset.e;
  if (!li || !fld || fld === 'remove') return;
  const en = state.log.find((x) => x.id === +li.dataset.eid); if (en) en[fld] = e.target.value;
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.matches && t.matches('.entry [data-e]')) { const en = state.log.find((x) => x.id === +t.closest('.entry').dataset.eid); if (en) en[t.dataset.e] = t.value; return; }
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
  const act = e.target.closest('[data-act]');
  if (act && ui.selected) {
    const id = ui.selected, a = act.dataset.act;
    if (a === 'size') actions.size(id, act.dataset.size);
    if (a === 'up') actions.priority(id, -1);
    if (a === 'down') actions.priority(id, 1);
    if (a === 'include') actions.include(id);
    return;
  }
  if (e.target.id === 'logClose') { toggleLog(); return; }
  if (e.target.id === 'logCopy') {
    const text = logText();
    const done = () => { $('#live').textContent = 'Decisions log copied as plain text.'; e.target.textContent = 'Copied'; setTimeout(() => { e.target.textContent = 'Copy as text'; }, 1800); };
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(done, () => {
      const ta = Object.assign(document.createElement('textarea'), { value: text }); document.body.append(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (_) { /* nothing more to do */ } ta.remove();
    });
    return;
  }
  const rm = e.target.closest('[data-e="remove"]');
  if (rm) { const id = +rm.closest('.entry').dataset.eid; state = { ...state, log: state.log.filter((x) => x.id !== id) }; render(); $('#live').textContent = 'Log entry removed. The change to the plan stays.'; return; }
  const tog = e.target.closest('[data-tog]');
  if (tog) {
    const t = tog.dataset.tog;
    if (t === 'ghosts') { ui.ghosts = !ui.ghosts; render(); }
    if (t === 'invest') { ui.invest = !ui.invest; render(); }
    if (t === 'table') { ui.table = !ui.table; render(); }
    if (t === 'reset') reset();
    if (t === 'undo') undo();
    if (t === 'log') toggleLog();
    if (t === 'keys') openKeys();
    return;
  }
  const krBtn = e.target.closest('[data-kr]');
  if (krBtn) { selectKr(krBtn.dataset.kr); return; }
  const t = e.target.closest('[data-id]');
  if (t && (t.closest('.lane') || t.closest('.later'))) { select(t.dataset.id); return; }
  if (!e.target.closest('.legend')) { const p = $('#legendPop'); if (p && !p.hidden) { p.hidden = true; $('#legendInfo').setAttribute('aria-expanded', 'false'); } }
  if (e.target.closest('.rowplot, .board') && !e.target.closest('button, input') && (ui.selected || ui.kr)) { ui.selected = null; ui.kr = null; render(); }
});

// drag a bar sideways to change its priority; the same thing is available from the keyboard (Alt + arrows) and the Earlier and Later buttons
document.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const b = e.target.closest('.lane [data-id]');
  if (!b || b.classList.contains('ghost')) return;
  drag = { id: b.dataset.id, x0: e.clientX, started: false, lane: b.closest('.lane') };
});
document.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x0;
  if (!drag.started && Math.abs(dx) > 8) { drag.started = true; hideTip(); document.body.classList.add('dragging'); }
  if (drag.started) for (const n of drag.lane.querySelectorAll(`[data-id="${drag.id}"]`)) { n.style.transform = `translateX(${dx}px)`; n.classList.add('drag'); }
});
document.addEventListener('pointerup', (e) => {
  if (!drag) return;
  const d = drag; drag = null;
  document.body.classList.remove('dragging');
  for (const n of d.lane.querySelectorAll(`[data-id="${d.id}"]`)) { n.style.transform = ''; n.classList.remove('drag'); }
  if (!d.started) return;
  justDragged = true; setTimeout(() => { justDragged = false; }, 0);
  const dropX = e.clientX - d.lane.getBoundingClientRect().left;
  const it = itemById(d.id);
  const others = state.items.filter((i) => i.squad === it.squad && i.id !== d.id).sort((a, b) => a.priority - b.priority);
  const timed = others.filter((i) => model.sched.items[i.id].scheduled).sort((a, b) => model.sched.items[a.id].startPos - model.sched.items[b.id].startPos);
  const before = timed.find((i) => { const r = model.sched.items[i.id]; return xOf((r.startPos + r.finishPos) / 2) > dropX; });
  const idx = before ? others.indexOf(before) : (timed.length ? others.indexOf(timed[timed.length - 1]) + 1 : others.length);
  actions.moveTo(d.id, idx);
});
document.addEventListener('pointercancel', () => { if (drag) { for (const n of drag.lane.querySelectorAll(`[data-id="${drag.id}"]`)) { n.style.transform = ''; n.classList.remove('drag'); } drag = null; document.body.classList.remove('dragging'); } });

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
  baselineState = { items: structuredClone(data.items), throughput: Object.fromEntries(data.squads.map((s) => [s.id, s.throughput])), log: [] };
  state = structuredClone(baselineState);
  baselineModel = computeModel(data, baselineState);
  model = baselineModel;
  renderLegend();
  layout();
  buildBoard();
  render();
}
start();
