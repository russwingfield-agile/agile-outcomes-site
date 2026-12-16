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
  assert.equal(data.squads.length, 8);
  assert.equal(data.objectives.length, 4);
  assert.deepEqual([...new Set(data.items.map((i) => i.category))].sort(), ['mandatory', 'okr', 'strategic', 'tech']);
  for (const s of data.squads) assert.ok(s.throughput >= 18 && s.throughput <= 38, s.id);
  const avg = data.squads.reduce((t, s) => t + s.throughput, 0) / data.squads.length;
  assert.ok(avg >= 20 && avg <= 26, 'average squad delivers about 20 to 25 threads a month');
  const r = schedule({ items: data.items, squads: data.squads, throughput: Object.fromEntries(data.squads.map((s) => [s.id, s.throughput])), calendar: cal });
  const after = data.items.filter((i) => r.items[i.id].scheduled && r.items[i.id].finishWeek >= 26).length;
  const deep = data.items.filter((i) => r.items[i.id].scheduled && r.items[i.id].finishWeek >= 39).length;
  const later = data.items.filter((i) => !r.items[i.id].scheduled).length;
  assert.ok(after >= 4 && after <= 8, 'about five finish after June, got ' + after);
  assert.ok(deep >= 2 && deep <= 3, 'two or three run past the faded midpoint, got ' + deep);
  assert.ok(later >= 1, 'something sits in the Later lane');
  const deps = data.items.filter((i) => i.dependsOn && data.items.find((d) => d.id === i.dependsOn).squad !== i.squad);
  assert.ok(deps.length >= 3 && deps.length <= 5, 'three or four cross-squad dependencies');
  console.log('seed ok');
}
