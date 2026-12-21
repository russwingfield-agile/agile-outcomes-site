// Small cards for events: who is in the room, what they look at, what gets decided. A few lines each.
import { data, SPRINT } from '../lib/store.js';
import { esc, fmtDay, addDays } from '../lib/format.js';

const EV = Object.fromEntries(data.events.map((e) => [e.id, e]));
// where in the sprint each event falls (days after the Tuesday start)
const OFFSET = { quarterly: 0, share: 0, review: 0, retro: 0, planning: 0, dependency: 2, release: 6 };

export function eventDate(id, sprint) {
  const sp = SPRINT(sprint);
  return fmtDay(addDays(sp.start, OFFSET[id] ?? 0));
}

export function cardHtml(ids, sprint, active) {
  const list = ids.map((i) => EV[i]).filter(Boolean);
  const cur = list.find((e) => e.id === active) || list[0];
  const tabs = list.length > 1 ? `<div class="tabs" role="group" aria-label="Events">${list.map((e) => `<button type="button" class="btn small" data-card-tab="${e.id}" aria-pressed="${e.id === cur.id}">${esc(e.title)}</button>`).join('')}</div>` : '';
  const when = cur.id === 'quarterly' ? cur.when : `${eventDate(cur.id, sprint)}, sprint ${sprint}${cur.id === 'dependency' || cur.id === 'release' ? '' : ''}`;
  return `<h2 id="card-title">${esc(cur.title)}</h2>${tabs}
    <p class="when">${esc(when)}${cur.when && cur.id !== 'quarterly' ? ` \u00B7 ${esc(cur.when)}` : ''}</p>
    <h3>Who is in the room</h3><ul class="clist">${cur.who.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
    <h3>What they look at</h3><ul class="clist">${cur.looks.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
    <h3>What gets decided</h3><ul class="clist">${cur.decides.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
    <form method="dialog"><button class="btn primary" autofocus>Close</button></form>`;
}

export function openCard(dialog, ids, sprint, active) {
  dialog.innerHTML = cardHtml(ids, sprint, active);
  dialog.onclick = (e) => {
    const t = e.target.closest('[data-card-tab]');
    if (t) { const cur = t.dataset.cardTab; dialog.innerHTML = cardHtml(ids, sprint, cur); const b = dialog.querySelector(`[data-card-tab="${cur}"]`); if (b) b.focus(); }
  };
  if (!dialog.open) dialog.showModal();
}

/** Compact chips for the events of one sprint. */
export function eventChips(n, withQuarterly, compact = false) {
  if (compact) {
    return `<span class="evchips">
    ${withQuarterly ? `<button type="button" class="chip big" data-act="event" data-events="quarterly" data-sprint="${n}"><span aria-hidden="true">\u2605</span> Quarterly planning</button>` : ''}
    <button type="button" class="chip" data-act="event" data-events="review,retro,planning,share,dependency,release" data-sprint="${n}" title="Review, retro, planning, share progress, dependency check, release decision">Sprint events</button>
  </span>`;
  }
  return `<span class="evchips">
    ${withQuarterly ? `<button type="button" class="chip big" data-act="event" data-events="quarterly" data-sprint="${n}"><span aria-hidden="true">\u2605</span> Quarterly planning</button>` : ''}
    <button type="button" class="chip" data-act="event" data-events="review,retro,planning" data-sprint="${n}" title="Tuesday: review, retrospective and planning">Tue review \u00B7 retro \u00B7 plan</button>
    <button type="button" class="chip" data-act="event" data-events="share" data-sprint="${n}" title="Squads share progress, Tuesday"><span aria-hidden="true">\u25C6</span> Share progress<span class="sr-only"> (squads share progress)</span></button>
    <button type="button" class="chip" data-act="event" data-events="dependency" data-sprint="${n}" title="Dependency check, Thursday"><span aria-hidden="true">\u21C4</span> Thu dependencies<span class="sr-only"> (dependency check)</span></button>
    <button type="button" class="chip" data-act="event" data-events="release" data-sprint="${n}" title="Release decision, Monday"><span aria-hidden="true">\u25C7</span> Mon release<span class="sr-only"> decision</span></button>
  </span>`;
}
