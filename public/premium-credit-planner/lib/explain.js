// Turns a comparison of two plans into plain English, for the live region and the decisions log.
import { weekOf, statusText, fmtMoneyShift, MONTHS_SHORT } from './format.js';

export function describeDiff(data, diff, items) {
  const title = (id) => (items.find((i) => i.id === id) || {}).title || id;
  const moved = diff.moved.map((m) => {
    if (m.kind === 'later') return `${title(m.id)} drops into the Later lane (was ${weekOf(data.calendar, m.from)})`;
    if (m.kind === 'in') return `${title(m.id)} comes back onto the timeline, finishing ${weekOf(data.calendar, m.to)}`;
    const w = m.to - m.from;
    return `${title(m.id)} finishes ${weekOf(data.calendar, m.to)} (${Math.abs(w)} week${Math.abs(w) === 1 ? '' : 's'} ${w > 0 ? 'later' : 'earlier'})`;
  });
  const statuses = diff.statusChanges.map((c) => {
    const kr = data.keyResults.find((k) => k.id === c.id);
    return `${kr.id} ${kr.title}: ${statusText(kr, c.to).replace(/^Reaches/, 'reaches').replace(/^Does/, 'does')}` + (c.from.state !== c.to.state ? '' : ` (was ${c.from.monthMet != null ? MONTHS_SHORT[c.from.monthMet] : 'not in 2027'})`);
  });
  const value = [];
  if (Math.abs(diff.june.delta) > 1) value.push('annualised value in place at the end of June ' + fmtMoneyShift(diff.june.delta));
  if (Math.abs(diff.dec.delta) > 1) value.push('annualised value in place at the end of December ' + fmtMoneyShift(diff.dec.delta));
  return { moved, statuses, value };
}

export function announcement(data, diff, items) {
  const d = describeDiff(data, diff, items);
  const parts = [];
  if (d.moved.length) parts.push(`${d.moved.length} item${d.moved.length === 1 ? '' : 's'} moved`);
  if (d.statuses.length) parts.push(`${d.statuses.length} key result${d.statuses.length === 1 ? '' : 's'} changed: ${d.statuses.map((s) => s.replace(/^(\S+) [^:]+: /, '$1 ')).join('; ')}`);
  parts.push(...d.value);
  return parts.length ? 'Plan reflowed. ' + parts.join('; ') + '.' : 'Plan reflowed. No finish moved by a week or more.';
}
