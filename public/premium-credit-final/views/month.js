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
  const list = live ? out : ready;
  const day = fmtShort(SPRINT(n).end);
  const items = list.map((i) => { const k = i.kr ? KR[i.kr] : null; return `<li><span class="rsz">${i.size}</span><span class="rtt">${esc(i.short)}</span><span class="rkr">${k ? k.code : i.tag === 'mandatory' ? 'Mandatory' : 'Tech'}</span></li>`; }).join('');
  if (!live && !ready.length) return `<div class="rcell none"><p class="rnone">Nothing to release</p></div>`;
  if (live && !out.length) return `<div class="rcell none"><p class="rnone">Nothing to release</p></div>`;
  if (live) {
    const pinned = st === 'pinned';
    return `<div class="rcell live"><p class="rstate"><span aria-hidden="true">\u2713</span> ${pinned ? 'Regulatory release: live with customers' : 'Live with customers'}</p>
      <p class="rth"><b>${list.length}</b> ${list.length === 1 ? 'change' : 'changes'} \u00B7 ${day}</p><ul class="ritems">${items}</ul>
      ${pinned ? '' : `<button type="button" class="rundo" data-act="hold" data-squad="${sq.id}" data-sprint="${n}" data-fid="hold-${sq.id}-${n}" aria-label="Undo the ${esc(nm)} release">Undo</button>`}</div>`;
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

function releaseDetail(s, d) {
  const { squad, sprint } = s.rel;
  const sq = SQ[squad], key = E.decisionKey(squad, sprint);
  const st = d.play.status[key];
  const out = data.workItems.filter((i) => i.squad === squad && d.play.released[i.id] === sprint);
  const ready = d.play.readyToShip[key].map((id) => WI[id]);
  const held = st === 'held';
  const list = (held ? ready : out);
  const krs = [...new Set(list.filter((i) => i.kr).map((i) => KR[i.kr]))];
  const rows = list.map((i) => { const k = i.kr ? KR[i.kr] : null; return `<li><b>${esc(i.short)}</b> <span class="faint">${SIZE_LABEL[i.size]}</span> ${k ? `<span>moves ${k.code}, predicted ${fmtChange(k, i.change)}</span>` : `<span class="faint">${TAG[i.tag]}, no predicted change</span>`}</li>`; }).join('');
  const arrive = krs.map((k) => `${k.code} in sprint ${sprint + k.lag}`).join(', ');
  const head = held ? `Not released: ${list.length} ready, not with customers yet` : list.length ? `Shipped to customers: ${list.length} ${list.length === 1 ? 'item' : 'items'} live` : 'Nothing was ready to release';
  return `<div class="reldetail"><h3>${esc(sq.short)}, end of sprint ${sprint} <span class="faint">${fmtDay(SPRINT(sprint).end)}</span></h3>
    <p class="rh">${head}</p>${rows ? `<ul>${rows}</ul>` : ''}
    ${held ? '<p class="faint small">Until this is released it is not with customers, so nothing can be measured. Release it and delivery moves straight away.</p>' : arrive ? `<p class="faint small">Key results move only when the measurement arrives: ${arrive}.</p>` : ''}</div>`;
}

function inspector(s, d) {
  if (s.rel) return releaseDetail(s, d);
  const it = s.item && WI[s.item];
  if (!it) return '<p class="insp-empty faint">Nothing is released until you choose to. At the end of each sprint, release what is ready and it is with customers.</p>';
  const r = sched.items[it.id];
  const kr = it.kr ? KR[it.kr] : null;
  const dep = it.dependsOn ? (SH[it.dependsOn] || WI[it.dependsOn]) : null;
  return `<div class="insp"><b>${esc(it.title)}</b> <span class="faint">${esc(SQ[it.squad].short)}</span>
    <span>${SIZE_LABEL[it.size]} threads</span>
    <span>${kr ? `Moves <b>${kr.code} ${esc(kr.name)}</b>: predicted <b>${fmtChange(kr, it.change)}</b>` : `${TAG[it.tag]}: no predicted change`}</span>
    ${dep ? `<span>Needs <b>${esc(dep.title)}</b></span>` : ''}
    <span>${r.startSprint ? `Sprints ${r.startSprint} to ${r.finishSprint ?? 'beyond the quarter'}` : 'Not reached this quarter'}</span></div>`;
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
        <div class="inspector" aria-live="polite">${inspector(s, d)}</div>`}
      </div>
    </div>
  </section>`;
  root.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (b) ctx.act(b.dataset.act, { ...b.dataset });
  };
}

