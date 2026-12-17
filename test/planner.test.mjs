import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { schedule, squadCapacity, reprioritise, moveTo, resize, toggleIncluded, WEEKS_PER_MONTH } from '../public/premium-credit-planner/lib/engine.js';

const data = JSON.parse(readFileSync(new URL('../public/premium-credit-planner/data.json', import.meta.url)));
const close = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, a + ' vs ' + b);

// A tiny world: 52 flat weeks, one squad doing 4.33 threads a month = 1 thread a week unless stated.
const flat = (n = 52, dips = {}) => Array.from({ length: n }, (_, i) => ({ index: i, month: Math.min(11, Math.floor(i / 4.34)), availability: dips[i] ?? 1 }));
const squad = (id, extra = {}) => ({ id, ...extra });
const item = (id, size, priority, extra = {}) => ({ id, squad: 'a', size, priority, done: 0, included: true, dependsOn: null, changes: {}, ...extra });
const run = (items, { squads = [squad('a')], throughput = { a: 4.33 * 10 }, calendar = flat() } = {}) => schedule({ items, squads, throughput, calendar });

// --- capacity is throughput / 4.33 per week, shaped by availability
{
  const cal = flat(4, { 1: 0.5 });
  const cap = squadCapacity(squad('a', { availability: { 2: 0.5 } }), 43.3, cal);
  close(cap[0], 10); close(cap[1], 5); close(cap[2], 5); close(cap[3], 10);
  assert.equal(WEEKS_PER_MONTH, 4.33);
  console.log('capacity ok');
}

// --- one squad, one item at a time: 10 threads a week, a medium (20) takes two weeks, a small (10) one
{
  const r = run([item('x', 'M', 1), item('y', 'S', 2)]);
  assert.equal(r.items.x.startWeek, 0); assert.equal(r.items.x.finishWeek, 1); close(r.items.x.finishPos, 2);
  assert.equal(r.items.y.startWeek, 2); assert.equal(r.items.y.finishWeek, 2); close(r.items.y.finishPos, 3);
  assert.deepEqual(r.items.x.segments, [[0, 2]]);
  console.log('sequence ok');
}

// --- leftover capacity at the end of an item carries on into the next item in the same week
{
  const r = run([item('x', 'XS', 1), item('y', 'XS', 2)]); // 5 + 5 in one 10-thread week
  close(r.items.x.finishPos, 0.5); close(r.items.y.startPos, 0.5); close(r.items.y.finishPos, 1);
  assert.equal(r.items.y.finishWeek, 0);
  console.log('carry-over ok');
}

// --- partly complete work only needs the rest
{
  const r = run([item('x', 'L', 1, { done: 30 })]); // 10 threads left
  assert.equal(r.items.x.finishWeek, 0); close(r.items.x.finishPos, 1);
  console.log('part-complete ok');
}

// --- reflow after reprioritising: the finish weeks swap
{
  const items = [item('x', 'M', 1), item('y', 'S', 2)];
  const before = run(items), after = run(reprioritise(items, 'y', -1));
  assert.equal(before.items.y.finishWeek, 2);
  assert.equal(after.items.y.finishWeek, 0);
  assert.equal(after.items.x.finishWeek, 2);
  const moved = moveTo(items, 'y', 0);
  assert.deepEqual(moved.map((i) => [i.id, i.priority]), [['x', 2], ['y', 1]]);
  assert.equal(reprioritise(items, 'x', -1), items, 'already at the top: nothing changes');
  console.log('reprioritise ok');
}

// --- resizing and including
{
  const items = [item('x', 'M', 1)];
  assert.equal(resize(items, 'x', 1)[0].size, 'L');
  assert.equal(resize(items, 'x', -1)[0].size, 'S');
  assert.equal(resize([item('x', 'XL', 1)], 'x', 1)[0].size, 'XL');
  assert.equal(run(resize(items, 'x', 1)).items.x.finishWeek, 3);
  assert.equal(toggleIncluded(items, 'x')[0].included, false);
  console.log('resize ok');
}

// --- dependency waits: a blocked top item is skipped, the squad takes the next ready one, and the blocked time is recorded
{
  const items = [
    item('a1', 'S', 1, { squad: 'a' }), // finishes in week 0
    item('b1', 'M', 1, { squad: 'b', dependsOn: 'a1' }), // squad b: top item waits
    item('b2', 'XS', 2, { squad: 'b' }),
  ];
  const squads = [squad('a'), squad('b')];
  const r = run(items, { squads, throughput: { a: 43.3, b: 43.3 } });
  assert.equal(r.items.a1.finishWeek, 0);
  // b1 may not start in week 0: a1 only finishes in week 0, so b1 is ready from week 1
  assert.equal(r.items.b1.startWeek, 1);
  assert.deepEqual(r.items.b1.waiting, [0]);
  assert.equal(r.items.b2.startWeek, 0, 'the squad works the next ready item meanwhile');
  assert.equal(r.items.b2.finishWeek, 0);
  assert.equal(r.items.b1.readyWeek, 1);
  assert.equal(r.items.b1.finishWeek, 2);
  assert.ok(r.squads.b.blocked.includes(0));
  console.log('dependency ok');
}

// --- idle time when everything is blocked shows as blocked-idle, not as free time
{
  const items = [item('a1', 'M', 1, { squad: 'a' }), item('b1', 'S', 1, { squad: 'b', dependsOn: 'a1' })];
  const r = run(items, { squads: [squad('a'), squad('b')], throughput: { a: 43.3, b: 43.3 } });
  assert.deepEqual(r.items.b1.waiting, [0, 1]);
  close(r.squads.b.blockedIdle[0], 1); close(r.squads.b.blockedIdle[1], 1);
  assert.equal(r.items.b1.startWeek, 2);
  console.log('blocked idle ok');
}

// --- the Easter dip stretches a bar over the low-capacity weeks
{
  const items = [item('x', 'L', 1)]; // 40 threads
  const cal = (dips) => flat(52, dips);
  const plain = run(items, { calendar: cal({}) }).items.x;
  const dipped = run(items, { calendar: cal({ 1: 0.5, 2: 0.5, 3: 0.5 }) }).items.x;
  assert.equal(plain.finishWeek, 3); // 4 weeks at 10 a week
  assert.equal(dipped.finishWeek, 5); // 10 + 5 + 5 + 5 + 10 = 35 by week 4, so week 5 finishes it
  assert.ok(dipped.finishPos > plain.finishPos);
  close(dipped.spend[1], 5);
  console.log('dip ok');
}

// --- the Later lane: excluded, unfinished, and anything waiting on those
{
  const items = [item('x', 'XL', 1), item('y', 'XS', 2, { dependsOn: 'x' }), item('z', 'S', 3, { included: false })];
  const r = run(items, { throughput: { a: 4.33 } }); // 1 thread a week: an XL cannot finish in 52 weeks
  assert.equal(r.items.x.scheduled, false); assert.equal(r.items.x.reason, 'not-finished');
  assert.equal(r.items.y.reason, 'waits-on-later');
  assert.equal(r.items.z.reason, 'excluded');
  assert.ok(r.items.x.segments.length > 0, 'it still shows how far it gets');
  const ok = run([item('x', 'S', 1), item('z', 'S', 2, { included: false })]);
  assert.equal(ok.items.x.scheduled, true); assert.equal(ok.items.z.scheduled, false);
  console.log('later ok');
}

// --- squad capacity is not shared: a squad's items never overlap in time
{
  const r = schedule({ items: data.items, squads: data.squads, throughput: Object.fromEntries(data.squads.map((s) => [s.id, s.throughput])), calendar: data.calendar });
  for (const s of data.squads) {
    const segs = data.items.filter((i) => i.squad === s.id).flatMap((i) => r.items[i.id].segments).sort((a, b) => a[0] - b[0]);
    for (let k = 1; k < segs.length; k++) assert.ok(segs[k][0] >= segs[k - 1][1] - 1e-6, s.id + ' overlaps');
  }
  console.log('no overlap ok');
}

// --- the seeded world
{
  const cal = data.calendar;
  assert.equal(cal.length, 52);
  assert.equal(cal[0].start, '2027-01-04');
  assert.equal(cal[11].start, '2027-03-22'); assert.ok(cal[11].label.includes('Good Friday'));
  assert.equal(cal[12].start, '2027-03-29'); assert.ok(cal[12].label.includes('Easter Monday'));
  assert.equal(cal[17].start, '2027-05-03'); assert.equal(cal[21].start, '2027-05-31'); assert.equal(cal[34].start, '2027-08-30');
  assert.equal(cal.filter((w) => w.zone === 'sharp').length, 26);
  assert.equal(cal[25].month, 5); assert.equal(cal[26].month, 6, 'the first 26 weeks are January to June');
  assert.ok(cal[12].availability < cal[14].availability && cal[14].availability === 1, 'dips at Easter, recovers in April');
  assert.equal(data.squads.length, 6);
  assert.equal(data.objectives.length, 3);
  assert.equal(data.keyResults.length, 6);
  assert.deepEqual([...new Set(data.items.map((i) => i.category))].sort(), ['mandatory', 'okr', 'strategic', 'tech']);
  for (const s of data.squads) assert.ok(s.throughput >= 18 && s.throughput <= 38, s.id);
  const avg = data.squads.reduce((t, s) => t + s.throughput, 0) / data.squads.length;
  assert.ok(avg >= 20 && avg <= 26, 'average squad delivers about 20 to 25 threads a month');
  const r = schedule({ items: data.items, squads: data.squads, throughput: Object.fromEntries(data.squads.map((s) => [s.id, s.throughput])), calendar: cal });
  const after = data.items.filter((i) => r.items[i.id].scheduled && r.items[i.id].finishWeek >= 26).length;
  const deep = data.items.filter((i) => r.items[i.id].scheduled && r.items[i.id].finishWeek >= 39).length;
  const later = data.items.filter((i) => !r.items[i.id].scheduled).length;
  assert.ok(after >= 5 && after <= 15, 'a good share finish in the second half, got ' + after);
  assert.ok(deep >= 2 && deep <= 8, 'a few run into the last quarter, got ' + deep);
  assert.ok(later >= 1, 'something sits in the Later lane');
  const deps = data.items.filter((i) => i.dependsOn && data.items.find((d) => d.id === i.dependsOn).squad !== i.squad);
  assert.equal(deps.length, 0, 'no cross-squad dependencies: squads are planned independently');
  console.log('seed ok');
}

// =====================================================================================================================
// Step 2: run rate, key result status, objectives
import { runRate, krStatus, computeModel, compareModels, annualisedValue, worstState, meetsTarget } from '../public/premium-credit-planner/lib/engine.js';

// month index of a week in the flat test calendar is Math.floor(i / 4.34), so week 0-4 January, 5-8 February ...
const kr = (extra = {}) => ({ id: 'k', objective: 1, unit: 'percent', direction: 'up', baseline: 50, target: 70, neededBy: null, ...extra });

// --- run-rate steps land in the month the item finishes, and stay
{
  const cal = flat();
  const items = [item('x', 'S', 1, { changes: { k: 4 } }), item('y', 'L', 2, { changes: { k: 6 } })];
  const sched = run(items, { calendar: cal }); // x finishes week 0 (January); y finishes week 4 (still January: 10+40 threads, 10 a week)
  const rr = runRate(kr(), items, sched, cal);
  assert.equal(rr.length, 12);
  assert.equal(rr[0], 60, 'both finish in January so both are in the January run rate');
  assert.ok(rr.every((v) => v === 60));
  const big = [item('x', 'S', 1, { changes: { k: 4 } }), item('y', 'XL', 2, { changes: { k: 6 } })]; // y: 80 threads, 8 weeks after x => finishes week 8, in February (week 8 / 4.34 = 1)
  const s2 = run(big, { calendar: cal });
  const r2 = runRate(kr(), big, s2, cal);
  assert.equal(s2.items.y.finishWeek, 8);
  assert.equal(r2[0], 54); assert.equal(r2[1], 60); assert.equal(r2[11], 60, 'a step stays for the rest of the year');
  console.log('run rate ok');
}

// --- a delayed item moves its step by the right number of months
{
  const cal = flat();
  const items = [item('a', 'XL', 1, { changes: { k: 10 } }), item('b', 'XL', 2, { changes: { k: 5 } })];
  const k = kr();
  const first = runRate(k, items, run(items, { calendar: cal }), cal); // a finishes week 7 (Feb); b week 15 (Apr)
  const swapped = reprioritise(items, 'b', -1);
  const later = runRate(k, swapped, run(swapped, { calendar: cal }), cal);
  const stepMonth = (series, from) => series.findIndex((v) => v >= from);
  assert.equal(stepMonth(first, 60), 1);
  assert.equal(stepMonth(later, 60), 3, 'the +10 step moves from February to April');
  assert.equal(stepMonth(first, 55), 1);
  assert.equal(stepMonth(later, 55), 1, 'the +5 step moves earlier, from April to February');
  // excluded or later items add nothing
  const out = toggleIncluded(items, 'a');
  assert.equal(runRate(k, out, run(out, { calendar: cal }), cal)[11], 55);
  console.log('delay moves step ok');
}

// --- negative changes (days to onboard) and the direction of a target
{
  const cal = flat();
  const k = kr({ unit: 'days', direction: 'down', baseline: 21, target: 7 });
  const items = [item('x', 'S', 1, { changes: { k: -9 } }), item('y', 'S', 2, { changes: { k: -5 } })];
  const rr = runRate(k, items, run(items, { calendar: cal }), cal);
  assert.equal(rr[11], 7);
  assert.equal(meetsTarget(k, 7), true); assert.equal(meetsTarget(k, 8), false);
  assert.equal(krStatus(k, rr).state, 'on-time');
  console.log('direction ok');
}

// --- key result status: on time, late, never
{
  const s = (...v) => v.concat(new Array(12 - v.length).fill(v[v.length - 1]));
  const k = kr({ target: 70, neededBy: 5 });
  assert.deepEqual(krStatus(k, s(50, 55, 60, 65, 70)), { state: 'on-time', monthMet: 4 });
  assert.deepEqual(krStatus(k, s(50, 55, 60, 65, 66, 66, 70)), { state: 'late', monthMet: 6 });
  assert.deepEqual(krStatus(k, s(50, 55, 60)), { state: 'never', monthMet: null });
  assert.deepEqual(krStatus(kr({ target: 70 }), s(50, 70)), { state: 'on-time', monthMet: 1 }, 'no needed-by month: reaching it at all is on time');
  assert.equal(krStatus(k, s(50, 55, 60, 65, 70, 70)).state, 'on-time', 'reaching it in the needed month counts');
  assert.equal(worstState(['on-time', 'late', 'on-time']), 'late');
  assert.equal(worstState(['late', 'never']), 'never');
  assert.equal(worstState([]), 'on-time');
  console.log('status ok');
}

// --- annualised value in place only sums money key results, as gain over baseline
{
  const ks = [{ id: 'm', unit: 'gbp', baseline: 100 }, { id: 'p', unit: 'percent', baseline: 10 }];
  const series = { m: [100, 150, 250], p: [10, 20, 30] };
  assert.equal(annualisedValue(ks, series, 0), 0);
  assert.equal(annualisedValue(ks, series, 2), 150);
  console.log('value ok');
}

// --- on the seeded world: statuses, roll-ups, and the demo trade-offs
{
  const throughput = Object.fromEntries(data.squads.map((s) => [s.id, s.throughput]));
  const base = computeModel(data, { items: data.items, throughput });
  const st = (m, id) => m.status[id].state;
  assert.equal(st(base, '2.1'), 'on-time');
  assert.equal(st(base, '3.2'), 'late');
  assert.equal(base.objectives[1], 'on-time'); assert.equal(base.objectives[2], 'on-time'); assert.equal(base.objectives[3], 'late');
  assert.ok(base.valueJune > 0 && base.valueDec > base.valueJune);
  for (const id of Object.keys(base.series)) for (let m = 1; m < 12; m++) {
    const k = data.keyResults.find((x) => x.id === id);
    assert.ok(k.direction === 'down' ? base.series[id][m] <= base.series[id][m - 1] : base.series[id][m] >= base.series[id][m - 1], id + ' only ever improves');
  }
  // pulling a mandatory item forward slips a key result a month
  const pulled = moveTo(data.items, 'b4', 0);
  const m2 = computeModel(data, { items: pulled, throughput });
  assert.equal(st(m2, '2.1'), 'late');
  const diff = compareModels(data, base, m2, pulled);
  assert.ok(diff.statusChanges.some((c) => c.id === '2.1' && c.from.state === 'on-time' && c.to.state === 'late'));
  assert.ok(diff.moved.some((m) => m.id === 'b3' && m.to - m.from >= 1));
  assert.ok(diff.june.delta < 0, 'less value in place at the end of June');
  // excluding the last piece of the puzzle: a key result no longer reaches target
  const ex = toggleIncluded(toggleIncluded(data.items, 'f4'), 'f6');
  const m3 = computeModel(data, { items: ex, throughput });
  assert.equal(st(m3, '1.2'), 'never');
  // pure: the inputs are not mutated
  assert.equal(data.items.find((i) => i.id === 'b4').priority, 5);
  console.log('seeded trade-offs ok');
}

// ---- value: one currency, regulatory deadlines ----
{
  const { valueModel, itemValue, krTargetValue } = await import('../public/premium-credit-planner/lib/value.js');
  const E = await import('../public/premium-credit-planner/lib/engine.js');
  const fs = await import('node:fs');
  const d = JSON.parse(fs.readFileSync(new URL('../public/premium-credit-planner/data.json', import.meta.url)));
  const st = { items: d.items, throughput: Object.fromEntries(d.squads.map((q) => [q.id, q.throughput])) };
  const run = (x) => valueModel(d, x, E.computeModel(d, x));
  // worth converts every key result to pounds a year; lower-is-better days count as a gain
  assert.equal(itemValue(d, { changes: { '2.1': -5 } }).total, 75000);
  assert.equal(itemValue(d, { changes: { '1.2': 6, '1.1': 6 } }).total, 432000);
  assert.equal(krTargetValue(d.keyResults.find((k) => k.id === '2.1')), 14 * 15000);
  const base = run(st);
  assert.ok(base.total.inYear > 0 && base.total.dec >= base.total.june);
  assert.equal(base.reg.filter((x) => x.state === 'missed').length, 0);
  // reordering changes the headline number, and the seeded trade-off misses a regulatory deadline
  const moved = run({ ...st, items: E.moveTo(st.items, 'p4', 0) });
  assert.ok(moved.total.inYear > base.total.inYear);
  assert.deepEqual(moved.reg.filter((x) => x.state === 'missed').map((x) => x.id), ['p3']);
  assert.equal(moved.total.atRisk, 800000);
  // the fine comes off the headline: gross value rises a little, net value falls
  assert.equal(base.total.net, base.total.inYear);
  assert.ok(moved.total.net < base.total.net && moved.total.net === moved.total.inYear - 800000);
  // leaving out a regulatory item removes its cover
  const left = run({ ...st, items: E.toggleIncluded(st.items, 'p3') });
  assert.equal(left.total.atRisk, 800000);
  // cost follows squad time: the same work costs more when the squad is slower, and is zero-priced nowhere
  const slow = run({ ...st, throughput: { ...st.throughput, quote: 15 } });
  assert.ok(slow.items.q1.cost > base.items.q1.cost * 1.9 && slow.items.q1.cost < base.items.q1.cost * 2.1, 'half the pace, twice the cost');
  assert.equal(Math.round(base.items.b1.cost), Math.round(20 / 24 * 62000));
  assert.ok(base.total.spend > 0 && base.total.spend < d.squads.reduce((t, q) => t + q.monthlyCost * 12, 0), 'spend is the squad time used, never more than the squads cost');
  console.log('value ok');
}

