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

/** One squad, one sprint: the release that went out (or is held), with what is still in flight underneath. */
function relCard(s, d, sq, n) {
  const key = E.decisionKey(sq.id, n);
  const st = d.play.status[key];
  const pre = data.plannedReleases[key];
  const out = data.workItems.filter((i) => i.squad === sq.id && d.play.released[i.id] === n);
  const ready = (d.play.readyToShip[key] || []).map((id) => WI[id]);
  const held = st === 'held' || st === 'pending';
  const list = held ? ready : out;
  const threads = list.reduce((a, i) => a + sizeOf(i), 0);
  const nm = `${sq.short}, end of sprint ${n}`;
  const sel = s.rel && s.rel.squad === sq.id && s.rel.sprint === n;
  const flip = (kind, label) => `<button type="button" class="rflip" data-act="${kind}" data-squad="${sq.id}" data-sprint="${n}" data-fid="${kind}-${sq.id}-${n}" aria-label="${label} the ${esc(nm)} release">${label}</button>`;
  const doing = data.workItems.filter((i) => { const r = sched.items[i.id]; return i.squad === sq.id && r.startSprint && r.startSprint <= n && (r.finishSprint === null || r.finishSprint > n); });
  const waiting = data.workItems.filter((i) => i.squad === sq.id && sched.items[i.id].waitingSprints.includes(n));
  const working = doing.filter((i) => !waiting.includes(i));
  let kind = 'none', head = 'No release', actions = '';
  if (st === 'pinned') { kind = 'pinned'; head = `Regulatory release \u00B7 ${out.length}`; }
  else if (held) { kind = 'held'; head = `Held \u00B7 ${ready.length}`; actions = flip('release', 'Release'); }
  else if (out.length) { kind = 'went'; head = `Released \u00B7 ${out.length}`; actions = flip('hold', 'Hold'); }
  const items = list.map((i) => { const k = i.kr ? KR[i.kr] : null; return `<li><button type="button" class="rit${s.item === i.id ? ' sel' : ''}" data-act="item" data-item="${i.id}" data-fid="it-${i.id}" aria-pressed="${s.item === i.id}" title="${esc(i.title)}"><span class="rsz">${i.size}</span><span class="rtt">${esc(i.short)}</span><span class="rkr">${k ? k.code : i.tag === 'mandatory' ? 'Mandatory' : 'Tech'}</span></button></li>`; }).join('');
  const label = `${nm}: ${head.replace(' \u00B7 ', ' ')}${threads ? `, ${threads} threads` : ''}`;
  const top = kind === 'none'
    ? `<div class="rtop"><span class="rhead faint">${head}</span></div>`
    : `<div class="rtop"><button type="button" class="rhead${sel ? ' sel' : ''}" data-act="rel" data-squad="${sq.id}" data-sprint="${n}" data-fid="rel-${sq.id}-${n}" aria-pressed="${!!sel}" aria-label="${esc(label)}. Show what is in it" title="${esc(pre ? pre.reason : held && data.releaseWindows[sq.id] ? data.releaseWindows[sq.id].reason : head)}"><span aria-hidden="true">${kind === 'held' ? '\u2016' : kind === 'pinned' ? '\u2316' : '\u25B2'}</span> ${head}</button>${actions}</div>`;
  const flow = [
    ...working.map((i) => `<li><span aria-hidden="true">\u25CF</span> ${esc(i.short)}</li>`),
    ...waiting.map((i) => { const dep = SH[i.dependsOn] || WI[i.dependsOn]; return `<li class="w"><span aria-hidden="true">\u23F3</span> ${esc(i.short)} <i>waits for ${esc(dep.title)}</i></li>`; }),
  ].join('');
  return `<div class="rcell ${kind}">${top}${threads ? `<p class="rth"><b>${threads}</b> threads</p>` : ''}${items ? `<ul class="ritems">${items}</ul>` : ''}${flow ? `<ul class="rflow" aria-label="Still in flight">${flow}</ul>` : ''}</div>`;
}

function squadRow(s, d, sq, m, sprints) {
  const cap = sched.squads[sq.id].capacity;
  const base = sq.throughput / E.WEEKS_PER_MONTH;
  const dips = sprints.filter((n) => cap[n - 1] < base * 0.999);
  const notes = dips.map((n) => `Sprint ${n} capacity ${cap[n - 1].toFixed(1)} threads`);
  return `<div class="srow" data-squad="${sq.id}">
    <div class="slabel"><h3>${esc(sq.name)}</h3><p class="thr"><b>${sq.throughput}</b> threads a month</p>${notes.length ? `<p class="dipnote">\u25BC ${esc(notes[0])}</p>` : ''}</div>
    <div class="rcells">${sprints.map((n) => relCard(s, d, sq, n)).join('')}</div>
  </div>`;
}

/** What the other teams land this month, so waits make sense. */
function landingRow(m, sprints) {
  const cells = sprints.map((n) => {
    const its = data.shared.filter((x) => x.end === n);
    return `<div class="lcell">${its.map((x) => `<p><span aria-hidden="true">\u25C6</span> <b>${esc(x.title)}</b> <i>${LANES.find((l) => l.id === x.lane).name}, ${fmtShort(SPRINT(n).end)}</i></p>`).join('')}</div>`;
  }).join('');
  return `<div class="srow landing"><div class="slabel"><h3>Landing from other teams</h3><p class="thr">Shared dependencies</p></div><div class="rcells">${cells}</div></div>`;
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
  const head = held ? `Held: ${list.length} complete, waiting for the next release` : list.length ? `Released ${list.length}: delivery moves now` : 'Nothing was ready to release';
  return `<div class="reldetail"><h3>${esc(sq.short)}, end of sprint ${sprint} <span class="faint">${fmtDay(SPRINT(sprint).end)}</span></h3>
    <p class="rh">${head}</p>${rows ? `<ul>${rows}</ul>` : ''}
    ${held ? '<p class="faint small">Nothing reaches customers, so nothing can be measured yet. Release it and delivery moves straight away.</p>' : arrive ? `<p class="faint small">Key results move only when the measurement arrives: ${arrive}.</p>` : ''}</div>`;
}

function inspector(s, d) {
  if (s.rel) return releaseDetail(s, d);
  const it = s.item && WI[s.item];
  if (!it) return '<p class="insp-empty faint">Most squads release at the end of every sprint. Some can only release in set windows, so their work waits. Press Hold or Release on any card to see what changes.</p>';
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
    const th = shipped.reduce((a, i) => a + sizeOf(i), 0);
    return `<div class="shead closed" data-sprint="${n}"><b>Sprint ${n}</b><span>${sprintRange(sp)}</span>${sp.note ? `<em>${esc(sp.note)}</em>` : ''}<span class="shipped"><b>${th}</b> threads shipped \u00B7 ${plural(shipped.length, 'item')}</span></div>`;
  }).join('');
  root.innerHTML = `<section class="monthview" aria-labelledby="mh">
    <h1 id="mh" class="sr-only" tabindex="-1">${MONTH_NAMES[m]}: ${MONTH_FOCUS[m]}. Sprints ${sprints[0]} to ${sprints[3]}.</h1>
    <div class="mwrap">
      <div class="mmain">
        <div class="mtitle"><h2>${MONTH_NAMES[m]} <span class="focus">${MONTH_FOCUS[m]}</span></h2>
          <div class="mtools" role="group" aria-label="View">
            <button type="button" class="btn small" data-act="spot" aria-pressed="${!!s.spot}" title="Switch between the plan and this month's spotlight (S)">${s.spot ? 'Show the plan' : `Spotlight: ${MONTH_FOCUS[m]}`} <kbd>S</kbd></button>
          </div>
        </div>
        ${stripHtml(s, d, m)}
        ${s.spot ? spotlightHtml(s, d, m) : `<div class="mgrid" id="mgrid">
          <div class="mhead"><div></div><div class="sheads">${head}</div></div>
          ${data.squads.map((sq) => squadRow(s, d, sq, m, sprints)).join('')}
          ${landingRow(m, sprints)}
        </div>
        <div class="inspector" aria-live="polite">${inspector(s, d)}</div>`}
        ${s.spot ? '' : `<p class="legend small faint"><span>\u25B2 released</span> <span>\u2016 held</span> <span>\u25CF in flight</span> <span>\u23F3 waiting on a dependency</span> <span>\u25BC capacity dip</span></p>`}
      </div>
    </div>
  </section>`;
  root.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (b) ctx.act(b.dataset.act, { ...b.dataset });
  };
}

