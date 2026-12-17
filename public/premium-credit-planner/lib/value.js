// One currency. Every key result has a worth (pounds a year per unit of improvement), so a change to any key result
// becomes pounds a year. Regulatory work is worth the fine exposure it removes, shown separately because it is risk, not income.
import { SIZE_THREADS, WEEKS_PER_MONTH } from './engine.js';

export function itemValue(data, it) {
  let total = 0;
  const byKr = {};
  for (const [id, v] of Object.entries(it.changes || {})) {
    if (!v) continue;
    const kr = data.keyResults.find((k) => k.id === id);
    const pounds = kr.unit === 'gbp' ? v : (kr.direction === 'down' ? -v : v) * kr.worth;
    byKr[id] = pounds; total += pounds;
  }
  return { total, byKr };
}

// the pounds a key result is worth if its target is reached
export function krTargetValue(kr) {
  return kr.unit === 'gbp' ? kr.target - kr.baseline : Math.abs(kr.target - kr.baseline) * kr.worth;
}

/** Everything the page shows in pounds, from a scheduled plan. */
export function valueModel(data, state, model) {
  const items = {}, byKr = {}, squads = {};
  for (const k of data.keyResults) byKr[k.id] = { planned: 0, target: krTargetValue(k) };
  for (const sq of data.squads) squads[sq.id] = { value: 0, spend: 0, roi: 0 };
  let inYear = 0, june = 0, dec = 0, spend = 0, valueAtStake = 0;
  for (const it of state.items) {
    const r = model.sched.items[it.id], v = itemValue(data, it);
    // cost follows squad time: the months the squad needs at its current pace, times what the squad costs a month
    const sq = data.squads.find((q) => q.id === it.squad);
    const cost = SIZE_THREADS[it.size] / state.throughput[it.squad] * sq.monthlyCost;
    const done = it.included !== false && r.scheduled;
    const cap = model.sched.squads[it.squad].capacity;
    const weeks = r.spend.reduce((a, b, w) => a + (cap[w] > 0 ? b / cap[w] : 0), 0); // weeks of squad time actually used
    const spent = weeks / WEEKS_PER_MONTH * sq.monthlyCost;
    items[it.id] = { value: v.total, cost, roi: cost ? v.total / cost : 0, done };
    squads[it.squad].spend += it.included === false ? 0 : spent;
    spend += it.included === false ? 0 : spent;
    if (!done) { valueAtStake += v.total; continue; }
    inYear += v.total * (12 - r.finishMonth) / 12;
    dec += v.total;
    if (r.finishMonth <= 5) june += v.total;
    squads[it.squad].value += v.total;
    for (const [id, p] of Object.entries(v.byKr)) byKr[id].planned += p;
  }
  for (const sq of data.squads) squads[sq.id].roi = squads[sq.id].spend ? squads[sq.id].value / squads[sq.id].spend : 0;
  const reg = [];
  for (const it of state.items) {
    if (!it.regulatory) continue;
    const r = model.sched.items[it.id];
    const done = it.included !== false && r.scheduled;
    const late = done ? Math.max(0, r.finishWeek - it.regulatory.deadlineWeek) : null;
    reg.push({ id: it.id, deadlineWeek: it.regulatory.deadlineWeek, exposure: it.regulatory.exposure, state: done && late === 0 ? 'met' : 'missed', lateWeeks: late });
  }
  const atRisk = reg.filter((x) => x.state === 'missed').reduce((t, x) => t + x.exposure, 0);
  const covered = reg.filter((x) => x.state === 'met').reduce((t, x) => t + x.exposure, 0);
  return { items, byKr, squads, reg, total: { net: inYear - atRisk, inYear, june, dec, spend, returnPer: spend ? dec / spend : 0, atRisk, covered, valueAtStake } };
}
