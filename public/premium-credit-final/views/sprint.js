// Level 3: one squad's sprint. A light flow of a few work items across To do, In progress and Done,
// one of them blocked by a dependency, with an action to raise it. No burn-downs.
import { data, E, SQ, SH, WI, KR, sched, SPRINT } from '../lib/store.js';
import { esc, fmtDay, fmtShort, addDays, fmtChange, SIZE_LABEL, sprintRange, plural } from '../lib/format.js';
import { eventChips } from './cards.js';

const DAYS = [
  { id: 'tue', label: 'Tue', off: 0 }, { id: 'wed', label: 'Wed', off: 1 }, { id: 'thu', label: 'Thu', off: 2 },
  { id: 'fri', label: 'Fri', off: 3 }, { id: 'mon', label: 'Mon', off: 6 },
];

/** Working days of a sprint and how far through the sprint's capacity each day ends (Easter takes Fri and Mon). */
export function workingDays(n) {
  const sp = SPRINT(n);
  const day = DAYS.map((d) => ({ ...d, date: addDays(sp.start, d.off) }));
  const hol = (d) => (n === 12 && (d.id === 'fri' || d.id === 'mon'));
  const working = day.filter((d) => !hol(d));
  return day.map((d) => ({ ...d, holiday: hol(d), frac: hol(d) ? 1 : (working.indexOf(d) + 1) / working.length }));
}

function blockedNow(it, n) {
  if (!it.dependsOn) return false;
  const l = sched.landing[it.dependsOn];
  return l === undefined || l >= n;
}

function card(s, it, col, t, n) {
  const r = sched.items[it.id];
  const kr = it.kr ? KR[it.kr] : null;
  const blocked = col === 'todo' && blockedNow(it, n);
  const dep = it.dependsOn ? (SH[it.dependsOn] || WI[it.dependsOn]) : null;
  const landSprint = dep ? (SH[it.dependsOn] ? dep.end : sched.items[it.dependsOn].finishSprint) : null;
  const lands = landSprint ? fmtDay(SPRINT(landSprint).end) : 'not this quarter';
  const raised = s.raised[it.id];
  const label = `${it.id} ${it.title}, ${SIZE_LABEL[it.size]} threads, ${col === 'todo' ? 'to do' : col === 'doing' ? 'in progress' : 'done'}${blocked ? `, blocked: waiting for ${dep.title}, lands ${lands}` : ''}`;
  return `<li class="wcard t-${it.tag}${blocked ? ' blocked' : ''}" aria-label="${esc(label)}" data-fid="wc-${it.id}">
    <div class="wt"><span class="wid">${it.id}</span> ${esc(it.title)}</div>
    <div class="wm"><span class="sz">${it.size} ${E.SIZE_THREADS[it.size]}</span>${kr ? `<span>KR ${kr.code} ${fmtChange(kr, it.change)}</span>` : `<span>${it.tag === 'mandatory' ? '\u2691 Mandatory' : '\u2692 Tech health'}</span>`}${it.ai ? '<span class="ai">\u2726 AI-assisted</span>' : ''}</div>
    ${blocked ? `<div class="wb"><span aria-hidden="true">\u23F3</span> Blocked: waiting for <b>${esc(dep.title)}</b>, lands ${lands}.
      ${raised ? `<p class="raised"><span aria-hidden="true">\u2713</span> Raised at Thursday\u2019s dependency check. The owner confirms ${esc(lands)}, so this is next in line from the Tuesday after. Meanwhile the squad carries on with other work.</p>`
        : `<button type="button" class="btn small" data-act="raise" data-item="${it.id}" data-fid="raise-${it.id}"><span aria-hidden="true">\u21C4</span> Raise at the dependency check</button>`}</div>` : ''}
  </li>`;
}

export function renderSprint(root, ctx) {
  const s = ctx.state, n = s.sprint, sq = SQ[s.squad], sp = SPRINT(n);
  const days = workingDays(n);
  const di = Math.min(s.day ?? 0, days.length - 1);
  const t = n - 1 + days[di].frac;
  const items = data.workItems.filter((i) => i.squad === sq.id);
  const cols = { todo: [], doing: [], done: [] };
  for (const it of items) {
    const r = sched.items[it.id];
    if (r.finishPos !== null && r.finishPos <= t + 1e-9) { if (r.finishPos > n - 2) cols.done.push(it); }
    else if (r.startPos !== null && r.startPos <= t + 1e-9) cols.doing.push(it);
    else cols.todo.push(it);
  }
  cols.todo.sort((a, b) => Number(blockedNow(b, n)) - Number(blockedNow(a, n)));
  const showTodo = cols.todo.slice(0, 4);
  const cap = sched.squads[sq.id].capacity[n - 1];
  const dip = sp.availability < 1 ? sp.note : sq.dipNotes[n] || '';
  const blockedAny = cols.todo.some((i) => blockedNow(i, n));
  const key = E.decisionKey(sq.id, n);
  const squadTabs = data.squads.map((q) => `<button type="button" class="btn small" data-act="squad" data-squad="${q.id}" aria-pressed="${q.id === sq.id}">${esc(q.short)}</button>`).join('');
  const dayBtns = days.map((d, i) => `<button type="button" class="day${i === di ? ' on' : ''}${d.holiday ? ' hol' : ''}" data-act="day" data-day="${i}" aria-pressed="${i === di}" aria-label="${d.label} ${fmtShort(d.date)}${d.holiday ? ', bank holiday' : ''}"><b>${d.label}</b><span>${fmtShort(d.date)}</span>${d.holiday ? '<em>bank holiday</em>' : ''}</button>`).join('');
  const col = (id, title, list, extra) => `<section class="wcol c-${id}" aria-label="${title}"><h3>${title} <span class="cnt">${list.length}${extra || ''}</span></h3><ul>${list.map((it) => card(s, it, id, t, n)).join('') || '<li class="empty faint">Nothing here</li>'}</ul></section>`;
  root.innerHTML = `<section class="sprintview" aria-labelledby="sh">
    <h1 id="sh" class="sr-only" tabindex="-1">Sprint ${n}, ${esc(sq.name)}, ${sprintRange(sp)}</h1>
    <div class="spt"><h2>Sprint ${n} <span class="faint">${fmtDay(sp.start)} to ${fmtDay(sp.end)}</span></h2>
      <p class="detail">Sprint runs Tuesday to Monday; Tuesday is review, retro and planning.</p></div>
    <div class="sqtabs" role="group" aria-label="Squad">${squadTabs}</div>
    <div class="spmeta"><h3>${esc(sq.name)}</h3><span><b>${cap.toFixed(1)}</b> threads of capacity${dip ? ` <span class="dipt"><span aria-hidden="true">\u25BC</span> ${esc(dip)}</span>` : ''}</span><span>Release point: <b>${decisionWord(s, ctx, sq.id, n)}</b></span></div>
    <div class="daystrip" role="group" aria-label="Day of the sprint">${dayBtns}<button type="button" class="btn small play" data-act="play" aria-pressed="${!!s.play}">${s.play ? 'Pause' : 'Play the week'}</button></div>
    ${eventChips(n, false)}
    <div class="wboard">${col('todo', 'To do', showTodo, cols.todo.length > showTodo.length ? ` of ${cols.todo.length}` : '')}${col('doing', 'In progress', cols.doing)}${col('done', 'Done', cols.done)}</div>
    ${!blockedAny ? '<p class="faint small nothing">Nothing in this squad is blocked this sprint. Pick another squad or sprint to see a dependency at work (try Mid-term changes in sprint 2, or Quote to finance in sprint 1).</p>' : ''}
    <div class="sfoot"><button type="button" class="btn" data-act="zoom-month">\u2190 Back to the month, where Release or Hold sits <kbd>Esc</kbd></button><span class="faint small">\u2190 \u2192 change sprint \u00B7 \u2191 \u2193 change squad</span></div>
  </section>`;
  root.onclick = (e) => { const b = e.target.closest('[data-act]'); if (b) ctx.act(b.dataset.act, { ...b.dataset }); };
}

function decisionWord(s, ctx, squadId, n) {
  const d = ctx.derive(s);
  const st = d.play.status[E.decisionKey(squadId, n)];
  const pre = data.plannedReleases[E.decisionKey(squadId, n)];
  return { future: pre ? (pre.short || pre.label) : 'to be decided', nothing: 'nothing to release', pending: 'open now', planned: 'planned, released', pinned: 'pinned, released', released: 'released', held: 'held', auto: 'released by default' }[st] || '';
}
