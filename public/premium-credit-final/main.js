// A quarter in the new world: shell, state, zoom, switcher, keyboard.
import { data, E, KR, SQ, SPRINT, WI, initial, derive, quarterKrs, q4Results } from './lib/store.js';
import { esc, MONTH_NAMES, MONTH_FOCUS, fmtChange, fmtDay, pct } from './lib/format.js';
import { renderIntro, renderOutro } from './views/intro.js';
import { renderQuarter } from './views/quarter.js';
import { renderMonth } from './views/month.js';
import { openCard } from './views/cards.js';

const $ = (s) => document.querySelector(s);
const stageEl = $('#stage');
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let state = initial();
let timer = null;

// ---- announcements for screen readers --------------------------------------------------------------------------------
let liveTick = 0;
export function announce(text) {
  const el = $('#live');
  el.textContent = '';
  const t = ++liveTick;
  setTimeout(() => { if (t === liveTick) el.textContent = text; }, 40);
}

// ---- rendering -------------------------------------------------------------------------------------------------------
const LEVEL = { quarter: 1, month: 2 };
const renderers = { quarter: renderQuarter, month: renderMonth };
let layerEl = null, layerKey = '';
const ctx = { get state() { return state; }, act, announce, rerender, derive };

function currentKey() { return state.stage === 'canvas' ? state.view : state.stage; }

function paintLayer(layer) {
  if (state.stage === 'intro') renderIntro(layer, ctx);
  else if (state.stage === 'outro') renderOutro(layer, ctx);
  else renderers[state.view](layer, ctx);
}

/** Show the current state on a fresh layer, zooming from the previous one. dir > 0 zooms in, < 0 zooms out. */
function mount(dir = 0, focus = true) {
  const layer = document.createElement('div');
  layer.className = 'layer';
  paintLayer(layer);
  const old = layerEl;
  stageEl.append(layer);
  layerEl = layer; layerKey = currentKey();
  document.body.dataset.stage = state.stage;
  chrome();
  if (old) {
    if (reduced() || !dir) old.remove();
    else {
      old.style.pointerEvents = 'none'; old.setAttribute('aria-hidden', 'true');
      const out = dir > 0 ? 'scale(1.5)' : 'scale(.7)', inn = dir > 0 ? 'scale(.78)' : 'scale(1.35)';
      old.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: out }], { duration: 420, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'forwards' }).onfinish = () => old.remove();
      layer.animate([{ opacity: 0, transform: inn }, { opacity: 1, transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.3,.7,.2,1)' });
    }
  }
  if (focus) { const h = layer.querySelector('h1[tabindex="-1"]'); if (h) h.focus({ preventScroll: true }); }
  window.scrollTo(0, 0);
}

/** Re-render the current layer in place, keeping scroll and focus. */
function rerender() {
  if (!layerEl) return mount(0, false);
  const active = document.activeElement;
  const fid = active && layerEl.contains(active) ? active.getAttribute('data-fid') || active.dataset.act && (active.dataset.act + '|' + (active.dataset.kr || '') + '|' + (active.dataset.v || '')) : null;
  const scrolls = [...layerEl.querySelectorAll('[data-keep-scroll]')].map((n) => n.scrollTop);
  const x = window.scrollX, y = window.scrollY;
  paintLayer(layerEl);
  scrolls.forEach((v, i) => { const n = layerEl.querySelectorAll('[data-keep-scroll]')[i]; if (n) n.scrollTop = v; });
  window.scrollTo(x, y);
  if (fid) {
    const sel = [...layerEl.querySelectorAll('[data-fid],[data-act]')].find((n) => (n.getAttribute('data-fid') || n.dataset.act + '|' + (n.dataset.kr || '') + '|' + (n.dataset.v || '')) === fid);
    if (sel) sel.focus({ preventScroll: true });
  }
  chrome();
}

// ---- top bar: the switcher, the breadcrumb and the tools -----------------------------------------------------------------
const STOPS = [
  { id: 'review', label: 'Last quarter review', sub: 'Q4 2026' },
  { id: 'm0', label: 'Month one', sub: 'Delivery' },
  { id: 'm1', label: 'Month two', sub: 'Improvement' },
  { id: 'm2', label: 'Month three', sub: 'Measurement' },
  { id: 'close', label: 'Close-out and next quarter', sub: 'Q2 2027' },
];
function currentStop() {
  if (state.view === 'quarter') return state.qmode === 'close' ? 'close' : 'review';
  return 'm' + state.month;
}
function chrome() {
  const on = state.stage === 'canvas';
  for (const id of ['switcher', 'crumbs', 'tools']) $('#' + id).hidden = !on;
  if (!on) return;
  const cur = currentStop();
  $('#switcher').innerHTML = `<ol>${STOPS.map((s, i) => `<li><button type="button" data-stop="${s.id}" ${s.id === cur ? 'aria-current="step"' : ''}>
    <span class="n" aria-hidden="true">${i + 1}</span><span class="l">${s.label}</span><span class="sub">${s.sub}</span></button></li>`).join('')}</ol>`;
  const m = MONTH_NAMES[state.month];
  const crumbs = [
    { label: 'Quarter', go: 'quarter', on: state.view === 'quarter' },
    ...(state.view !== 'quarter' ? [{ label: m, go: 'month', on: state.view === 'month' }] : []),
  ];
  $('#crumbs').innerHTML = `<ol>${crumbs.map((c) => `<li>${c.on ? `<span aria-current="page">${c.label}</span>` : `<button type="button" data-crumb="${c.go}">${c.label}</button>`}</li>`).join('')}</ol>
    <span class="zoomkeys" aria-hidden="true">1 quarter \u00B7 2 month</span>`;
  $('#tools').innerHTML = `<button type="button" class="btn small" data-tool="reset" title="Reset everything (R)">Reset <kbd>R</kbd></button>`;
}
$('#switcher').addEventListener('click', (e) => { const b = e.target.closest('[data-stop]'); if (b) goStop(b.dataset.stop); });
$('#crumbs').addEventListener('click', (e) => { const b = e.target.closest('[data-crumb]'); if (b) zoomTo(b.dataset.crumb); });
$('#tools').addEventListener('click', (e) => { const b = e.target.closest('[data-tool]'); if (!b) return; if (b.dataset.tool === 'reset') reset(); });

// ---- navigation ------------------------------------------------------------------------------------------------------------
function lock() {
  if (state.locked) return;
  state.locked = true;
  const n = quarterKrs(state).length;
  announce(`The quarter has started. ${n} key results are locked in, and ${data.workItems.length} work items are planned.`);
}
function advanceTo(n) { while (state.closed < n) stepSprint(true); }
/** A month opens already played: its four sprints are closed and anything complete went out by default. */
function playMonth(m) {
  advanceTo(m * 4 + 4);
  if (m === 0 && !state.m0) {
    // month one is hands-on: nothing is released until the presenter chooses to
    state.m0 = true;
    for (const sq of data.squads) for (let n = 1; n <= 4; n++) { const k = E.decisionKey(sq.id, n); if (state.decisions[k] === undefined) state.decisions[k] = data.plannedReleases[k] && data.plannedReleases[k].pinned ? 'defer' : 'hold'; }
    return;
  }
  const d = derive(state);
  for (const sq of data.squads) {
    const k = E.decisionKey(sq.id, state.closed);
    if (d.play.status[k] === 'pending') state.decisions[k] = 'release';
  }
}

function zoomTo(view) {
  if (state.stage !== 'canvas' || !LEVEL[view]) return;
  if (view !== 'quarter' && !state.locked) lock();
  if (view === 'month') playMonth(state.month);
  if (view === state.view) return;
  const dir = LEVEL[view] - LEVEL[state.view];
  state.view = view;
  if (view === 'quarter') state.qmode = state.qmode === 'close' ? 'close' : 'start';
  state.stop = currentStop();
  mount(dir);
  announce(zoomText());
}
function zoomText() {
  if (state.view === 'quarter') return state.qmode === 'close' ? 'Close-out: how the quarter landed.' : 'Quarter level: last quarter reviewed, next quarter planned.';
  if (state.view === 'month') return `${MONTH_NAMES[state.month]}, ${MONTH_FOCUS[state.month]}. Sprints ${state.month * 4 + 1} to ${state.month * 4 + 4}.`;
  return '';
}
function goStop(id) {
  if (state.stage !== 'canvas') return;
  const dir = id === 'review' || id === 'close' ? (state.view === 'quarter' ? 0 : -1) : (state.view === 'quarter' ? 1 : 0);
  if (id === 'review') { state.view = 'quarter'; state.qmode = 'start'; }
  else if (id === 'close') { lock(); playMonth(2); state.view = 'quarter'; state.qmode = 'close'; }
  else {
    const m = Number(id[1]);
    lock(); playMonth(m);
    state.month = m; state.view = 'month'; state.rel = null; state.item = null;
  }
  state.stop = id;
  mount(dir || 0);
  announce(zoomText());
}

// ---- time: next sprint and fast forward (month view) -----------------------------------------------------------------------
export function stepSprint(silent = false) {
  if (state.closed >= 12) return false;
  const before = derive(state);
  state.closed += 1;
  const c = state.closed;
  const after = derive(state);
  const news = [];
  // work released by default, because nobody decided
  for (const sq of data.squads) {
    const k = E.decisionKey(sq.id, c);
    if (after.play.status[k] === 'auto' || after.play.status[k] === 'planned' || after.play.status[k] === 'pinned') {
      const ids = data.workItems.filter((i) => i.squad === sq.id && after.play.released[i.id] === c);
      if (ids.length && after.play.status[k] !== 'auto') news.push(`${esc(SQ[sq.id].short)}: ${after.play.status[k] === 'pinned' ? 'pinned release' : 'planned release'} went out (${ids.length}).`);
    }
  }
  // sprint c-1 decisions that were left open have just defaulted
  if (c > 1) for (const sq of data.squads) {
    const k = E.decisionKey(sq.id, c - 1);
    if (after.play.status[k] === 'auto') {
      const ids = data.workItems.filter((i) => i.squad === sq.id && after.play.released[i.id] === c - 1);
      if (ids.length) news.push(`${esc(SQ[sq.id].short)}: no decision at sprint ${c - 1}, so ${ids.length} complete ${ids.length === 1 ? 'item was' : 'items were'} released by default.`);
    }
  }
  for (const a of E.arrivalsAt(data, after.krs, after.play.released, c)) {
    news.push(`<b>Measurement arrived</b> for ${a.kr.code} ${esc(a.kr.name)}: ${fmtChange(a.kr, a.delta)} (predicted ${fmtChange(a.kr, a.predicted)}).`);
  }
  state.news = news.slice(-2);
  if (c % 4 === 0 || c === 12) { /* month boundary: the view follows below */ }
  if (!silent) {
    announce(`Sprint ${c} closed, ${fmtDay(SPRINT(c).end)}. ${news.map((n) => n.replace(/<[^>]+>/g, '')).join(' ') || 'Nothing new to report.'} Delivery ${pct(after.strip.delivery[c])}, key results ${pct(after.strip.measured[c])}.`);
  }
  return true;
}
function followTime() {
  if (state.view === 'quarter') return;
  const m = E.monthOf(Math.max(1, Math.min(12, state.closed + (state.closed < 12 ? 1 : 0))));
  if (m !== state.month) { state.month = m; state.stop = 'm' + m; }
}

// ---- actions from the views ---------------------------------------------------------------------------------------------------
function act(name, p = {}) {
  switch (name) {
    case 'open': state.stage = 'canvas'; state.view = 'quarter'; state.qmode = 'start'; mount(1); announce('Quarter level: last quarter reviewed, next quarter planned.'); break;
    case 'decide': {
      const map = p.scope === 'q2' ? state.q2 : state.q1;
      map[p.kr] = p.v; rerender();
      const kr = KR[p.kr];
      announce(`${kr.code} ${kr.name}: ${p.v}.`); break;
    }
    case 'add': (p.scope === 'q2' ? state.q2add : state.additions).push(p.kr); rerender(); announce(`Added ${KR[p.kr].name}.`); break;
    case 'remove': { const a = p.scope === 'q2' ? state.q2add : state.additions; a.splice(a.indexOf(p.kr), 1); rerender(); announce(`Removed ${KR[p.kr].name}.`); break; }
    case 'release': case 'hold': decide(name, p.squad, Number(p.sprint)); break;
    case 'item': state.item = state.item === p.item ? null : p.item; state.rel = null; rerender(); break;
    case 'rel': state.rel = { squad: p.squad, sprint: Number(p.sprint) }; state.item = null; rerender(); break;
    case 'start': lock(); zoomTo('month'); break;
    case 'stop': goStop(p.stop); break;
    case 'zoom-month': zoomTo('month'); break;
    case 'zoom-quarter': zoomTo('quarter'); break;
    case 'outro': state.stage = 'outro'; mount(1); announce('What I would focus on.'); break;
    case 'back-close': state.stage = 'canvas'; mount(-1); announce(zoomText()); break;
    case 'restart': reset(); break;
    default: break;
  }
}
function decide(kind, squad, sprint) {
  const key = E.decisionKey(squad, sprint);
  const pre = data.plannedReleases[key];
  if (kind === 'hold' && pre && pre.pinned && sprint > 4) { announce('That release is pinned to a regulatory date and cannot be held.'); return; }
  const kindStored = kind === 'hold' && pre && pre.pinned ? 'defer' : kind;
  state.decisions[key] = kindStored; state.rel = { squad, sprint }; state.item = null;
  const d = derive(state);
  const items = data.workItems.filter((i) => i.squad === squad && d.play.released[i.id] === sprint);
  state.news = [];
  if (kind === 'release') {
    const kr = [...new Set(items.filter((i) => i.kr).map((i) => KR[i.kr]))];
    state.news = [`<b>${esc(SQ[squad].short)}</b> released ${items.length} ${items.length === 1 ? 'item' : 'items'}${kr.length ? `. Predicted to move ${kr.map((k) => k.code).join(', ')}; the measurement arrives in ${kr.length > 1 ? 'one to two sprints' : 'sprint ' + (sprint + kr[0].lag)}` : ''}.`];
  } else state.news = [`<b>${esc(SQ[squad].short)}</b> held its release. The work stays complete and goes out with the next release.`];
  rerender();
  announce(state.news[0].replace(/<[^>]+>/g, '') + ` Delivery ${pct(d.strip.delivery[Math.min(state.closed, (state.month + 1) * 4)])}.`);
}
function reset() {
  state = initial(); mount(-1); announce('Reset. Back to the opening screen.'); }
function openKeys() {
  const d = $('#keys');
  d.innerHTML = `<h2 id="keys-title">Keyboard shortcuts</h2><dl class="keylist">
    <dt><kbd>1</kbd> <kbd>2</kbd></dt><dd>Quarter, month</dd>
    <dt><kbd>Esc</kbd></dt><dd>Back to the quarter</dd>
    <dt><kbd>R</kbd></dt><dd>Reset everything</dd></dl>
    <form method="dialog"><button class="btn primary" autofocus>Close</button></form>`;
  d.showModal();
}
$('#helpbtn').addEventListener('click', openKeys);
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
  if (document.querySelector('dialog[open]')) return;
  const k = e.key;
  if (state.stage === 'intro') {
    if (k === 'Enter' && !(t && t.closest && t.closest('button'))) { e.preventDefault(); act('open'); }
    else if (k === '1') act('open');
    else if (k === 'r' || k === 'R') reset();
    else if (k === '?') openKeys();
    return;
  }
  if (state.stage === 'outro') {
    if (k === 'Escape') act('back-close');
    else if (k === 'r' || k === 'R') reset();
    return;
  }
  if (k === '1') zoomTo('quarter');
  else if (k === '2') zoomTo('month');
  else if (k === 'Escape') { if (state.view === 'month') zoomTo('quarter'); }
  else if (k === 'r' || k === 'R') reset();
  else if (k === '?') openKeys();
  else return;
  if (['1', '2', '3'].includes(k)) e.preventDefault();
});

mount(0);
export { state };
