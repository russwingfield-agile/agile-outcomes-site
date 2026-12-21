// Level 2: the month, the main working view. Five squads down the side, four weekly sprints across,
// sprint boundaries lining up for every squad. Core platform and Data and AI enablement run along the bottom.
import { data, E, SQ, SH, WI, KR, sched, SPRINT, derive } from '../lib/store.js';
import { stripHtml, krPanelHtml, clockText } from './panels.js';
import { eventChips } from './cards.js';
import { spotlightHtml } from './spotlight.js';
import { esc, fmtVal, fmtChange, fmtDay, fmtShort, sprintRange, SIZE_LABEL, MONTH_NAMES, MONTH_FOCUS, plural } from '../lib/format.js';

export const LANES = [
  { id: 'platform', name: 'Core platform' },
  { id: 'data', name: 'Data and AI enablement' },
];
const TAG = { okr: 'Key result', mandatory: 'Mandatory change', tech: 'Technology health' };
const TAG_ICON = { okr: '\u25CE', mandatory: '\u2691', tech: '\u2692' };

/** Which sub-row each shared item sits on, so overlapping plans do not draw on top of each other. */
const sharedRows = (() => {
  const rows = {};
  for (const lane of LANES) {
    const ends = [];
    for (const it of data.shared.filter((x) => x.lane === lane.id).sort((a, b) => a.start - b.start)) {
      let r = ends.findIndex((e) => e < it.start);
      if (r < 0) { r = ends.length; ends.push(0); }
      ends[r] = it.end; rows[it.id] = r;
    }
  }
  return rows;
})();
const laneRows = (id) => 1 + Math.max(...data.shared.filter((x) => x.lane === id).map((x) => sharedRows[x.id]));

const clampX = (pos, m) => Math.max(0, Math.min(100, ((pos - m * 4) / 4) * 100));
const inMonth = (a, b, m) => b > m * 4 && a < m * 4 + 4;

export function itemStatus(s, d, it) {
  const r = sched.items[it.id];
  const rel = d.play.released[it.id];
  if (rel !== undefined) return { key: 'live', text: `Live since sprint ${rel}` };
  if (r.finishSprint !== null && r.finishSprint <= s.closed) return { key: 'done', text: 'Done, not yet released' };
  if (r.startPos !== null && r.startPos < s.closed + 0.0001 && s.closed < 12 && (r.finishSprint === null || r.finishSprint > s.closed)) return { key: 'doing', text: 'In progress' };
  return { key: 'planned', text: 'Planned' };
}
const STATUS_ICON = { live: '\u25B2', done: '\u2713', doing: '\u25CF', planned: '\u25CB' };

function barHtml(s, d, it, m) {
  const r = sched.items[it.id];
  if (r.startPos === null) return '';
  const end = r.finishPos ?? 12;
  if (!inMonth(r.startPos, end, m)) return '';
  const left = clampX(r.startPos, m), right = clampX(end, m);
  const st = itemStatus(s, d, it);
  const kr = it.kr ? KR[it.kr] : null;
  const contL = r.startPos < m * 4, contR = end > m * 4 + 4 || r.finishPos === null;
  const sel = s.item === it.id;
  const label = `${it.id} ${it.title}, ${SQ[it.squad].short}, ${SIZE_LABEL[it.size]} threads, ${kr ? `moves ${kr.code} ${kr.name}, predicted ${fmtChange(kr, it.change)}` : TAG[it.tag]}${it.ai ? ', AI-assisted' : ''}, sprints ${r.startSprint} to ${r.finishSprint ?? 'not finished'}, ${st.text}`;
  return `<button type="button" class="bar t-${it.tag} st-${st.key}${contL ? ' contl' : ''}${contR ? ' contr' : ''}${sel ? ' sel' : ''}" style="left:${left}%;width:${right - left}%" data-bar="${it.id}" data-act="item" data-item="${it.id}" data-fid="bar-${it.id}" aria-label="${esc(label)}" aria-pressed="${sel}" title="${esc(it.title)}">
    <span class="b1"><span class="si" aria-hidden="true">${STATUS_ICON[st.key]}</span><span class="bt">${esc(it.short)}</span></span>
    <span class="b2"><span class="sz">${it.size} ${E.SIZE_THREADS[it.size]}</span>${kr ? `<span class="kk">KR ${kr.code}</span>` : `<span class="kk">${TAG_ICON[it.tag]} ${it.tag === 'mandatory' ? 'Mandatory' : 'Tech health'}</span>`}${it.ai ? '<span class="ai" title="AI-assisted">\u2726 AI</span>' : ''}</span>
  </button>`;
}

function waitHtml(s, it, m) {
  const r = sched.items[it.id];
  if (!r.waitingSprints.length) return '';
  const first = Math.min(...r.waitingSprints) - 1, last = Math.max(...r.waitingSprints);
  if (!inMonth(first, last, m)) return '';
  const left = clampX(first, m), right = clampX(last, m);
  const dep = SH[it.dependsOn] || WI[it.dependsOn];
  const depName = dep.title;
  const depSq = SH[it.dependsOn] ? LANES.find((l) => l.id === dep.lane).name : SQ[dep.squad].short;
  const landSprint = SH[it.dependsOn] ? dep.end : sched.items[it.dependsOn].finishSprint;
  const lands = fmtDay(SPRINT(landSprint).end);
  return `<div class="wait" style="left:${left}%;width:${right - left}%" data-wait="${it.id}" role="note"
    aria-label="${esc(it.short)} is waiting for ${esc(depName)} from ${esc(depSq)}, which lands ${lands}"><span aria-hidden="true">\u23F3</span> <b>${esc(it.short)}</b> waits for ${esc(depName)} <i>(${esc(depSq)}), lands ${lands}</i>${s.raised[it.id] ? ' <span class="rz">\u2713 raised</span>' : ''}</div>`;
}

function capCell(s, d, sq, sp, base) {
  const cap = sched.squads[sq.id].capacity[sp.n - 1];
  const dip = cap < base * 0.999;
  const note = sp.availability < 1 ? sp.note : sq.dipNotes[sp.n] || '';
  const pct = Math.round((cap / base) * 100);
  const sel = s.squad === sq.id && s.sprint === sp.n;
  const finishing = data.workItems.filter((i) => i.squad === sq.id && sched.items[i.id].finishSprint === sp.n).length;
  const label = `${sq.short}, sprint ${sp.n}, ${sprintRange(sp)}. Capacity ${cap.toFixed(1)} threads${dip ? `, ${100 - pct} percent below normal: ${note}` : ''}. ${plural(finishing, 'item')} finishing.`;
  return `<div class="capc">
    <button type="button" class="cell${dip ? ' dip' : ''}${sel ? ' sel' : ''}" data-act="cell" data-squad="${sq.id}" data-sprint="${sp.n}" data-fid="cell-${sq.id}-${sp.n}" aria-label="${esc(label)}" aria-pressed="${sel}" title="${esc(note || 'Select, then press again to open this sprint')}">
      <span class="capbar" aria-hidden="true"><span style="width:${Math.min(100, (cap / base) * 100)}%"></span></span>
      <span class="capn">${dip ? '<span aria-hidden="true">\u25BC</span> ' : ''}${cap.toFixed(1)}<small> thr</small></span>
    </button>
    ${decisionCell(s, d, sq, sp.n)}
  </div>`;
}

/** The release decision at the end of a sprint for one squad. */
function decisionCell(s, d, sq, n) {
  const key = E.decisionKey(sq.id, n);
  const st = d.play.status[key];
  const ready = d.play.readyToShip[key].map((id) => WI[id]);
  const pre = data.plannedReleases[key];
  const count = ready.length;
  const sprintEnd = fmtDay(SPRINT(n).end);
  const names = ready.map((i) => i.short).join(', ');
  const releasedHere = data.workItems.filter((i) => i.squad === sq.id && d.play.released[i.id] === n);
  const nm = `${sq.short}, end of sprint ${n}`;
  const wrap = (cls, inner, title) => `<div class="rel ${cls}" ${title ? `title="${esc(title)}"` : ''}>${inner}</div>`;
  switch (st) {
    case 'future':
      return pre ? wrap(pre.pinned ? 'pinned' : 'planned', `<span aria-hidden="true">${pre.pinned ? '\u2316' : '\u25C7'}</span> ${esc(pre.short || pre.label)}`, pre.label + ': ' + pre.reason)
        : wrap('quiet', '<span aria-hidden="true">\u25C7</span><span class="sr-only">release point</span>', `${nm}: release point`);
    case 'nothing': return wrap('quiet', 'Nothing to release', nm);
    case 'pending':
      return wrap('pendingdec', `<button type="button" class="rbtn go" data-act="release" data-squad="${sq.id}" data-sprint="${n}" data-fid="rel-${sq.id}-${n}" aria-label="Release ${plural(count, 'completed item')} for ${esc(nm)}: ${esc(names)}">Release ${count}</button>
        <button type="button" class="rbtn" data-act="hold" data-squad="${sq.id}" data-sprint="${n}" data-fid="hold-${sq.id}-${n}" aria-label="Hold ${plural(count, 'completed item')} for ${esc(nm)}">Hold</button>`, `${count} complete: ${names}`);
    case 'planned':
      return wrap('planned on', `<span aria-hidden="true">\u25B2</span> ${esc(pre.short || pre.label)} \u00B7 ${count}
        ${n === s.closed ? `<button type="button" class="rbtn" data-act="hold" data-squad="${sq.id}" data-sprint="${n}" data-fid="hold-${sq.id}-${n}" aria-label="Hold the planned release for ${esc(nm)}">Hold</button>` : ''}`, pre.reason);
    case 'pinned':
      return wrap('pinned on', `<span aria-hidden="true">\u2316</span> ${esc(pre.short || pre.label)} \u00B7 ${releasedHere.length}`, pre.label + ': ' + pre.reason);
    case 'released': return wrap('released', `<span aria-hidden="true">\u25B2</span> Released ${releasedHere.length}`, names);
    case 'auto': return wrap('released', `<span aria-hidden="true">\u25B2</span> Released by default ${releasedHere.length}`, 'No decision was made, so complete work went out');
    case 'held': return wrap('held', `<span aria-hidden="true">\u2016</span> Held ${count}${n === s.closed ? `<button type="button" class="rbtn go" data-act="release" data-squad="${sq.id}" data-sprint="${n}" data-fid="rel-${sq.id}-${n}" aria-label="Release after all for ${esc(nm)}">Release</button>` : ''}`, 'Held work goes out with the next release');
    default: return '';
  }
}

function squadRow(s, d, sq, m, sprints) {
  const base = sq.throughput / E.WEEKS_PER_MONTH;
  const items = data.workItems.filter((i) => i.squad === sq.id);
  const unreached = items.filter((i) => sched.items[i.id].startPos === null);
  const bars = items.map((i) => barHtml(s, d, i, m)).join('');
  const waits = items.map((i) => waitHtml(s, i, m)).join('');
  return `<div class="srow" data-squad="${sq.id}">
    <div class="slabel"><h3>${esc(sq.name)}</h3>
      <p class="thr"><b>${sq.throughput}</b> threads a month</p>
      ${unreached.length && m === 2 ? `<p class="unreached">Not reached: ${unreached.map((i) => esc(i.short)).join(', ')}</p>` : ''}
    </div>
    <div class="lane">
      <div class="caps">${sprints.map((n) => capCell(s, d, sq, SPRINT(n), base)).join('')}</div>
      <div class="bars">${bars}</div>
      ${waits ? `<div class="waits">${waits}</div>` : ''}
    </div>
  </div>`;
}

function sharedLane(lane, m) {
  const its = data.shared.filter((x) => x.lane === lane.id);
  const rows = laneRows(lane.id);
  const bars = its.map((it) => {
    if (!inMonth(it.start - 1, it.end, m)) return '';
    const l = clampX(it.start - 1, m), r = clampX(it.end, m);
    const contL = it.start - 1 < m * 4, contR = it.end > m * 4 + 4;
    const lands = fmtDay(SPRINT(it.end).end);
    const label = `${lane.name}: ${it.title}, size ${SIZE_LABEL[it.size]}, sprints ${it.start} to ${it.end}, lands ${lands}`;
    return `<div class="sbar${contL ? ' contl' : ''}${contR ? ' contr' : ''}" style="left:${l}%;width:${r - l}%;top:${sharedRows[it.id] * 30}px" data-bar="${it.id}" role="note" aria-label="${esc(label)}" title="${esc(label)}">
      <span class="bt">${esc(it.title)}</span><span class="lands">lands ${fmtShort(SPRINT(it.end).end)}</span></div>`;
  }).join('');
  return `<div class="srow shared" data-lane="${lane.id}">
    <div class="slabel"><h3>${lane.name}</h3><p class="thr">Shared dependency, not a squad</p></div>
    <div class="lane"><div class="sbars" style="height:${rows * 30}px">${bars}</div></div>
  </div>`;
}

function inspector(s) {
  const it = s.item && WI[s.item];
  if (!it) return '<p class="insp-empty faint">Select a work item to see what it is meant to move. Select a sprint cell to look inside it.</p>';
  const r = sched.items[it.id];
  const kr = it.kr ? KR[it.kr] : null;
  const dep = it.dependsOn ? (SH[it.dependsOn] || WI[it.dependsOn]) : null;
  return `<div class="insp"><b>${esc(it.title)}</b> <span class="faint">${it.id} \u00B7 ${esc(SQ[it.squad].short)}</span>
    <span>${SIZE_LABEL[it.size]} threads</span>
    <span>${kr ? `Moves <b>${kr.code} ${esc(kr.name)}</b>: predicted <b>${fmtChange(kr, it.change)}</b>` : `${TAG[it.tag]}: no predicted change`}</span>
    ${it.ai ? '<span>\u2726 AI-assisted</span>' : ''}
    ${dep ? `<span>Needs <b>${esc(dep.title)}</b></span>` : ''}
    <span>${r.startSprint ? `Sprints ${r.startSprint} to ${r.finishSprint ?? 'beyond the quarter'}` : 'Not reached this quarter'}</span></div>`;
}

export function renderMonth(root, ctx) {
  const s = ctx.state, m = s.month;
  const d = derive(s);
  const sprints = E.monthSprints(m);
  const head = sprints.map((n) => {
    const sp = SPRINT(n);
    const state = n <= s.closed ? 'closed' : n === s.closed + 1 ? 'now' : '';
    return `<div class="shead ${state}${s.sprint === n ? ' sel' : ''}" data-sprint="${n}"><b>Sprint ${n}${state === 'closed' ? ' <i class="st">\u2713 closed</i>' : state === 'now' ? ' <i class="st">\u25B6 in progress</i>' : ''}</b><span>${sprintRange(sp)}</span>${sp.note ? `<em>${esc(sp.note)}</em>` : ''}${eventChips(n, m === 0 && n === 1, true)}</div>`;
  }).join('');
  const nextLabel = s.closed >= 12 ? 'Quarter complete' : `Next sprint`;
  root.innerHTML = `<section class="monthview" aria-labelledby="mh">
    <h1 id="mh" class="sr-only" tabindex="-1">${MONTH_NAMES[m]}: ${MONTH_FOCUS[m]}. Sprints ${sprints[0]} to ${sprints[3]}.</h1>
    <div class="mwrap">
      <div class="mmain">
        <div class="mtitle"><h2>${MONTH_NAMES[m]} <span class="focus">${MONTH_FOCUS[m]}</span></h2>
          <div class="mtools" role="group" aria-label="Time">
            <span class="clock"><b>${s.closed} of 12</b> sprints closed \u00B7 ${clockText(s)}</span>
            <button type="button" class="btn small" data-act="spot" aria-pressed="${!!s.spot}" title="Show this month's spotlight (S)">Spotlight: ${MONTH_FOCUS[m]} <kbd>S</kbd></button>
            <button type="button" class="btn small" data-act="next" ${s.closed >= 12 ? 'disabled' : ''} title="Close the sprint (N)">${nextLabel} <kbd>N</kbd></button>
            <button type="button" class="btn small" data-act="ff" aria-pressed="${s.ff}" ${s.closed >= 12 ? 'disabled' : ''} title="About one sprint a second (F)">${s.ff ? 'Stop' : 'Fast forward'} <kbd>F</kbd></button>
          </div>
        </div>
        ${stripHtml(s, d, m)}
        ${s.news && s.news.length ? `<ul class="news" aria-label="What just happened">${s.news.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}
        ${s.spot ? spotlightHtml(s, d, m) : `<div class="mgrid" id="mgrid">
          <div class="mhead"><div></div><div class="sheads">${head}</div></div>
          ${data.squads.map((sq) => squadRow(s, d, sq, m, sprints)).join('')}
          ${LANES.map((l) => sharedLane(l, m)).join('')}
          <svg class="threads" id="threads" aria-hidden="true"></svg>
        </div>
        <div class="inspector" aria-live="polite">${inspector(s)}</div>`}
        ${s.spot ? '' : `<p class="legend small faint"><span>\u25CB planned</span> <span>\u25CF in progress</span> <span>\u2713 done</span> <span>\u25B2 live</span> <span class="lg-wait">\u23F3 waiting on a dependency</span> <span>\u2726 AI-assisted</span> <span>\u25BC capacity dip</span> <span>\u25C7 release point</span></p>`}
      </div>
      ${krPanelHtml(s, d)}
    </div>
  </section>`;
  root.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (b) ctx.act(b.dataset.act, { ...b.dataset });
  };
  root.ondblclick = (e) => { const b = e.target.closest('[data-act="cell"]'); if (b) ctx.act('cell-open', { ...b.dataset }); };
  root.__closed = s.closed; if (!s.spot) requestAnimationFrame(() => drawThreads(root, s.closed));
}

/** Dependency threads: from what is being waited for to the point where the waiting ends. Orange while it is still to land, grey once landed. */
export function drawThreads(root, closed) {
  const svg = root.querySelector('#threads'), grid = root.querySelector('#mgrid');
  if (!svg || !grid) return;
  const g = grid.getBoundingClientRect();
  svg.setAttribute('width', g.width); svg.setAttribute('height', g.height);
  svg.setAttribute('viewBox', `0 0 ${g.width} ${g.height}`);
  let out = '<defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" class="arrhead"/></marker><marker id="arrg" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" class="arrhead landed"/></marker></defs>';
  for (const it of data.workItems) {
    if (!it.dependsOn) continue;
    const from = grid.querySelector(`[data-bar="${it.dependsOn}"]`);
    const wait = grid.querySelector(`[data-wait="${it.id}"]`);
    const to = wait || grid.querySelector(`[data-bar="${it.id}"]`);
    if (!from || !to) continue;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const x1 = a.right - g.left - 3, y1 = a.top - g.top + (a.top > b.top ? 2 : a.height - 2);
    const x2 = wait ? b.right - g.left - 3 : b.left - g.left, y2 = wait ? b.top - g.top + b.height / 2 : b.top - g.top + b.height / 2;
    const my = (y1 + y2) / 2;
    const landed = sched.landing[it.dependsOn] !== undefined && sched.landing[it.dependsOn] <= closed;
    out += `<path class="th${landed ? ' landed' : ''}" d="M${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}" marker-end="url(#${landed ? 'arrg' : 'arr'})"/>`;
  }
  svg.innerHTML = out;
}
window.addEventListener('resize', () => {
  const layer = document.querySelector('.layer:last-child');
  if (layer && layer.querySelector('#threads') && layer.__closed !== undefined) drawThreads(layer, layer.__closed);
});
