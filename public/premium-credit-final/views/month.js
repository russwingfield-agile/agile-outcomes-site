// Level 2: the month, the main working view. Five squads down the side, four weekly sprints across,
// sprint boundaries lining up for every squad. Core platform and Data and AI enablement run along the bottom.
import { data, E, SQ, SH, WI, KR, sched, SPRINT, derive } from '../lib/store.js';
import { stripHtml } from './panels.js';
import { spotlightHtml } from './spotlight.js';
import { esc, fmtVal, fmtChange, fmtDay, fmtShort, sprintRange, SIZE_LABEL, MONTH_NAMES, MONTH_FOCUS, plural } from '../lib/format.js';

export const LANES = [
  { id: 'platform', name: 'Core platform' },
  { id: 'data', name: 'Data and AI enablement' },
];
const TAG = { okr: 'Key result', mandatory: 'Mandatory change', tech: 'Technology health' };
const TAG_ICON = { okr: '\u25CE', mandatory: '\u2691', tech: '\u2692' };

export function itemStatus(s, d, it) {
  const r = sched.items[it.id];
  const rel = d.play.released[it.id];
  if (rel !== undefined) return { key: 'live', text: `Live since sprint ${rel}` };
  if (r.finishSprint !== null && r.finishSprint <= s.closed) return { key: 'done', text: 'Done, not yet released' };
  if (r.startPos !== null && r.startPos < s.closed + 0.0001 && s.closed < 12 && (r.finishSprint === null || r.finishSprint > s.closed)) return { key: 'doing', text: 'In progress' };
  return { key: 'planned', text: 'Planned' };
}
const STATUS_ICON = { live: '\u25B2', done: '\u2713', doing: '\u25CF', planned: '\u25CB' };

const sizeOf = (it) => E.SIZE_THREADS[it.size];

/** One squad, one sprint: what is ready to ship, and one clear button to ship it to customers. */
function relCard(s, d, sq, n) {
  const key = E.decisionKey(sq.id, n);
  const st = d.play.status[key];
  const out = data.workItems.filter((i) => i.squad === sq.id && d.play.released[i.id] === n);
  const ready = (d.play.readyToShip[key] || []).map((id) => WI[id]);
  const nm = `${sq.short}, end of sprint ${n}`;
  const live = st === 'pinned' || st === 'released' || st === 'auto' || st === 'planned';
  const pinned = st === 'pinned';
  const list = live ? out : ready;
  const day = fmtShort(SPRINT(n).end);
  const items = list.map((i) => { const k = i.kr ? KR[i.kr] : null; return `<li><span class="rsz">${i.size}</span><span class="rtt">${esc(i.short)}</span><span class="rkr">${k ? k.code : i.tag === 'mandatory' ? 'Mandatory' : 'Tech'}</span></li>`; }).join('');
  if (!live && !ready.length) return `<div class="rcell none"><p class="rnone">Nothing to release</p></div>`;
  if (live && !out.length) return `<div class="rcell none"><p class="rnone">Nothing to release</p></div>`;
  if (live) {
    return `<div class="rcell live"><p class="rstate"><span aria-hidden="true">\u2713</span> ${pinned ? 'Regulatory release: live with customers' : 'Live with customers'}</p>
      <p class="rth"><b>${list.length}</b> ${list.length === 1 ? 'change' : 'changes'} \u00B7 ${day}</p><ul class="ritems">${items}</ul>
      ${`<button type="button" class="rundo" data-act="hold" data-squad="${sq.id}" data-sprint="${n}" data-fid="hold-${sq.id}-${n}" aria-label="Undo the ${esc(nm)} release">Undo</button>`}</div>`;
  }
  return `<div class="rcell ready"><p class="rstate">Not released yet</p>
    <p class="rth"><b>${list.length}</b> ${list.length === 1 ? 'change' : 'changes'} ready</p><ul class="ritems">${items}</ul>
    <button type="button" class="rgo" data-act="release" data-squad="${sq.id}" data-sprint="${n}" data-fid="release-${sq.id}-${n}" aria-label="Release ${plural(ready.length, 'item')} to customers: ${esc(nm)}">Release to customers</button></div>`;
}

function squadRow(s, d, sq, m, sprints) {
  return `<div class="srow" data-squad="${sq.id}">
    <div class="slabel"><h3>${esc(sq.name)}</h3><p class="thr"><b>${sq.throughput}</b> threads a month</p></div>
    <div class="rcells">${sprints.map((n) => relCard(s, d, sq, n)).join('')}</div>
  </div>`;
}

export function renderMonth(root, ctx) {
  const s = ctx.state, m = s.month;
  const d = derive(s);
  const sprints = E.monthSprints(m);
  const head = sprints.map((n) => {
    const sp = SPRINT(n);
    const shipped = data.workItems.filter((i) => d.play.released[i.id] === n);
    return `<div class="shead closed" data-sprint="${n}"><b>Sprint ${n}</b><span>${sprintRange(sp)}</span><span class="shipped">${shipped.length ? `<b>${shipped.length}</b> ${shipped.length === 1 ? 'change' : 'changes'} live with customers` : 'No changes live'}</span></div>`;
  }).join('');
  root.innerHTML = `<section class="monthview" aria-labelledby="mh">
    <h1 id="mh" class="sr-only" tabindex="-1">${MONTH_NAMES[m]}: ${MONTH_FOCUS[m]}. Sprints ${sprints[0]} to ${sprints[3]}.</h1>
    <div class="mwrap">
      <div class="mmain">
        <div class="mtitle"><h2>${MONTH_NAMES[m]} <span class="focus">${MONTH_FOCUS[m]}</span></h2>
        </div>
        ${stripHtml(s, d, m)}
        ${m > 0 ? spotlightHtml(s, d, m) : `<div class="mgrid" id="mgrid">
          <div class="mhead"><div></div><div class="sheads">${head}</div></div>
          ${data.squads.map((sq) => squadRow(s, d, sq, m, sprints)).join('')}
        </div>
        `}
        <div class="mnext"><button type="button" class="btn primary big" data-act="stop" data-stop="${m === 0 ? 'm1' : m === 1 ? 'm2' : 'close'}">${m === 0 ? 'Month two' : m === 1 ? 'Month three' : 'Close-out'} <span aria-hidden="true">\u2192</span></button></div>
      </div>
    </div>
  </section>`;
  root.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (b) ctx.act(b.dataset.act, { ...b.dataset });
  };
}

