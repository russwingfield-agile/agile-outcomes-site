import assert from 'node:assert/strict';
import {
  schedule, squadCapacity, playReleases, krSeries, progressStrip, arrivalsAt, settle, progressOf,
  proposeCarry, nextQuarter, linkage, decisionStatus, SIZE_THREADS, WEEKS_PER_MONTH, itemState, monthSprints,
} from '../public/premium-credit-final/lib/engine.js';
import data from '../public/premium-credit-final/data.js';

const close = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, a + ' vs ' + b);
const flat = (n = 12, dips = {}) => Array.from({ length: n }, (_, i) => ({ n: i + 1, availability: dips[i + 1] ?? 1 }));
const squad = (id, throughput = WEEKS_PER_MONTH * 10, extra = {}) => ({ id, throughput, dips: {}, ...extra }); // 10 threads a sprint
const item = (id, size, extra = {}) => ({ id, squad: 'a', size, dependsOn: null, ...extra });
const run = (workItems, { squads = [squad('a')], sprints = flat(), shared = [] } = {}) => schedule({ workItems, shared, squads, sprints });

// --- sizes double: XS 5, S 10, M 20, L 40, XL 80
assert.deepEqual(SIZE_THREADS, { XS: 5, S: 10, M: 20, L: 40, XL: 80 });

// --- capacity is throughput / 4.33 per sprint, shaped by the shared calendar and the squad's own dips
{
  const cap = squadCapacity(squad('a', 43.3, { dips: { 3: 0.5 } }), flat(4, { 2: 0.6 }));
  close(cap[0], 10); close(cap[1], 6); close(cap[2], 5); close(cap[3], 10);
  console.log('capacity ok');
}

// --- sprint completion: one squad, one item at a time; leftover capacity carries on in the same sprint
{
  const r = run([item('x', 'M'), item('y', 'S'), item('z', 'XS'), item('w', 'XS')]);
  assert.equal(r.items.x.finishSprint, 2); close(r.items.x.finishPos, 2);
  assert.equal(r.items.y.startSprint, 3); assert.equal(r.items.y.finishSprint, 3);
  close(r.items.z.startPos, 3); close(r.items.z.finishPos, 3.5); close(r.items.w.finishPos, 4); assert.equal(r.items.w.finishSprint, 4);
  console.log('completion ok');
}

// --- the Easter dip: sprint 12 has 60% of the capacity and an item that would have just fitted does not
{
  const items = [item('a1', 'L'), item('a2', 'L'), item('a3', 'S'), item('a4', 'S'), item('a5', 'S'), item('a6', 'S')]; // 110 fills sprints 1 to 11, then 10 more
  const eased = run(items, { sprints: flat(12, { 12: 0.6 }) });
  close(eased.squads.a.capacity[11], 6);
  assert.equal(eased.items.a5.finishSprint, 11);
  assert.equal(eased.items.a6.finishSprint, null, 'the last small item no longer fits once Easter takes 40% of sprint 12');
  close(eased.items.a6.segments[0][1] - eased.items.a6.segments[0][0], 1, 1e-6); // it used the whole of the short sprint
  const full = run(items, { sprints: flat() });
  assert.equal(full.items.a6.finishSprint, 12, 'without the dip it finishes in sprint 12');
  // the seeded world: sprint 12 is the Easter sprint and capacity drops to 60% for every squad
  assert.equal(data.sprints[11].availability, 0.6);
  assert.match(data.sprints[11].note, /Easter/);
  const sched = schedule(data);
  for (const sq of data.squads) close(sched.squads[sq.id].capacity[11] / (sq.throughput / WEEKS_PER_MONTH), 0.6);
  console.log('easter dip ok');
}

// --- dependency waits: an item waits until the sprint after its dependency lands, and the squad works on something else meanwhile
{
  const sp = flat();
  const shared = [{ id: 'P', lane: 'platform', title: 'p', size: 'M', start: 1, end: 3 }];
  const r = run([item('blocked', 'S', { dependsOn: 'P' }), item('other', 'M')], { shared, sprints: sp });
  assert.deepEqual(r.items.blocked.waitingSprints, [1, 2, 3]);
  assert.equal(r.items.blocked.readySprint, 4);
  assert.equal(r.items.other.startSprint, 1); // the squad was not idle
  assert.ok(r.items.blocked.startSprint >= 4);
  // a dependency finishing in sprint n only frees the dependant in sprint n+1, so squad order cannot matter
  const two = schedule({ workItems: [{ id: 'x', squad: 'a', size: 'S', dependsOn: 'y' }, { id: 'y', squad: 'b', size: 'S', dependsOn: null }], shared: [], squads: [squad('a'), squad('b')], sprints: sp });
  const swapped = schedule({ workItems: [{ id: 'x', squad: 'a', size: 'S', dependsOn: 'y' }, { id: 'y', squad: 'b', size: 'S', dependsOn: null }], shared: [], squads: [squad('b'), squad('a')], sprints: sp });
  assert.equal(two.items.x.startSprint, 2); assert.equal(swapped.items.x.startSprint, 2);
  // the seeded world: a mid-term item waits on a Core platform item, a quote item waits on a partner item
  const s = schedule(data);
  const m01 = data.workItems.find((i) => i.id === 'M01'), q01 = data.workItems.find((i) => i.id === 'Q01');
  assert.equal(data.shared.find((x) => x.id === m01.dependsOn).lane, 'platform');
  assert.equal(data.workItems.find((i) => i.id === q01.dependsOn).squad, 'partners');
  assert.ok(s.items.M01.startSprint > data.shared.find((x) => x.id === m01.dependsOn).end);
  assert.ok(s.items.Q01.startSprint > s.items[q01.dependsOn].finishSprint);
  assert.ok(s.items.M01.waitingSprints.length >= 3);
  console.log('dependency waits ok');
}

// --- release moves delivery but not the key result; the actual arrives after the lag
{
  const sp = flat();
  const kr = { id: 'k', start: 50, target: 60, lag: 2, noise: new Array(12).fill(0), dir: 1 };
  const d = {
    squads: [squad('a')], sprints: sp, shared: [], plannedReleases: {},
    workItems: [item('i1', 'S', { kr: 'k', change: 4, realisation: 0.5 }), item('i2', 'S', { kr: 'k', change: 4, realisation: 1 })],
  };
  const sched = schedule(d);
  assert.equal(sched.items.i1.finishSprint, 1);
  const none = playReleases(d, sched, { 'a:1': 'hold', 'a:2': 'hold' }, 2);
  assert.equal(none.released.i1, undefined);
  assert.equal(none.deliveryBySprint[2], 0, 'held: nothing delivered');
  // release at the end of sprint 1: delivery moves at once
  const play = playReleases(d, sched, { 'a:1': 'release' }, 1);
  assert.equal(play.released.i1, 1);
  close(play.deliveryBySprint[1], 0.5);
  const s1 = krSeries(d, kr, play.released, 1);
  close(s1.predicted[1], 54); // prediction appears at once
  close(s1.actual[1], 50);    // the measurement has not arrived: the key result has not moved
  close(s1.pendingActual, 2);
  // two sprints later the measurement arrives, at half the prediction
  const later = playReleases(d, sched, { 'a:1': 'release' }, 3);
  const s3 = krSeries(d, kr, later.released, 3);
  close(s3.actual[2], 50); // still waiting in sprint 2 (lag 2 from release in sprint 1 means sprint 3)
  close(s3.actual[3], 52);
  assert.equal(arrivalsAt(d, [kr], later.released, 3)[0].delta, 2);
  assert.equal(arrivalsAt(d, [kr], later.released, 2).length, 0);
  // i2 completed in sprint 2 and is released by default when the squad moves past sprint 2 (auto), landing at 3+2
  const strip = progressStrip(d, sched, { 'a:1': 'release' }, 3, [kr]);
  assert.ok(strip.delivery[3] > strip.delivery[1]);
  assert.ok(strip.measured[1] > 0 && strip.measured[1] < strip.delivery[1] * 0.5, 'key results show only a small early signal before the measurement arrives');
  console.log('release and measurement ok');
}

// --- decision statuses: planned, pinned, pending, held
{
  const d = { plannedReleases: { 'a:2': { label: 'p' }, 'a:3': { pinned: true } } };
  assert.equal(decisionStatus(d, 'a', 1, {}, 1, true), 'pending');
  assert.equal(decisionStatus(d, 'a', 1, {}, 2, true), 'auto');
  assert.equal(decisionStatus(d, 'a', 2, {}, 2, true), 'planned');
  assert.equal(decisionStatus(d, 'a', 2, { 'a:2': 'hold' }, 2, true), 'held');
  assert.equal(decisionStatus(d, 'a', 3, { 'a:3': 'hold' }, 3, true), 'pinned', 'a pinned release cannot be held');
  assert.equal(decisionStatus(d, 'a', 4, {}, 3, true), 'future');
  assert.equal(decisionStatus(d, 'a', 1, {}, 3, false), 'nothing');
  assert.ok(Object.values(data.plannedReleases).some((p) => p.pinned), 'one release is pinned to a regulatory date');
  console.log('decision status ok');
}

// --- held work goes out with the next release
{
  const d = {
    squads: [squad('a')], sprints: flat(), shared: [], plannedReleases: {},
    workItems: [item('i1', 'S', { kr: null }), item('i2', 'S', { kr: null })],
  };
  const sched = schedule(d);
  const p = playReleases(d, sched, { 'a:1': 'hold', 'a:2': 'release' }, 2);
  assert.equal(p.released.i1, 2); assert.equal(p.released.i2, 2);
  console.log('hold ok');
}

// --- settle
{
  const k = { start: 10, target: 20 };
  assert.equal(settle(k, 25), 'over'); assert.equal(settle(k, 19.5), 'met'); assert.equal(settle(k, 14), 'under');
  const down = { start: 21, target: 12 };
  assert.equal(settle(down, 15), 'under'); assert.equal(settle(down, 11), 'over'); close(progressOf(down, 16.5), 0.5);
  console.log('settle ok');
}

// --- carry-forward
{
  const q4 = data.keyResults.filter((k) => k.q4).map((k) => ({ ...k, start: k.q4.start, target: k.q4.target }));
  const results = Object.fromEntries(data.keyResults.filter((k) => k.q4).map((k) => [k.id, k.q4.result]));
  const hasWork = (id) => data.workItems.some((i) => i.kr === id);
  const prop = proposeCarry(q4, results, hasWork);
  assert.equal(prop['kr-rt'], 'carry'); assert.equal(prop['kr-onboard'], 'carry');
  assert.equal(prop['kr-value'], 'reshape'); assert.equal(prop['kr-live'], 'reshape');
  assert.equal(prop['kr-integ'], 'retire', 'landed and nothing left to move it');
  const q1 = nextQuarter(q4, results, prop, []);
  assert.equal(q1.length, q4.length - 1);
  const rt = q1.find((k) => k.id === 'kr-rt');
  assert.equal(rt.start, 66); assert.equal(rt.target, 74, 'carry keeps the target and starts where it landed');
  const val = q1.find((k) => k.id === 'kr-value');
  assert.equal(val.start, 2300); assert.equal(val.target, 3400, 'reshape takes the new target');
  assert.equal(q1.find((k) => k.id === 'kr-integ'), undefined);
  // carrying a key result that already landed is flagged, not hidden
  const odd = nextQuarter(q4, results, { ...prop, 'kr-live': 'carry' }, []);
  assert.equal(odd.find((k) => k.id === 'kr-live').alreadyMet, true);
  // additions come in at their baseline
  const add = data.keyResults.find((k) => k.id === 'kr-viaint');
  const withAdd = nextQuarter(q4, results, prop, [{ ...add, ...add.q1 }]);
  assert.equal(withAdd.at(-1).start, 31);
  // work whose key result is not carried is shown unlinked
  const link = linkage(data, withAdd.map((k) => k.id));
  assert.equal(link.unlinked.length, 0);
  assert.ok(link.neutral.every((i) => ['mandatory', 'tech'].includes(i.tag)));
  const fewer = linkage(data, withAdd.map((k) => k.id).filter((id) => id !== 'kr-rt'));
  assert.ok(fewer.unlinked.some((i) => i.id === 'Q01'));
  console.log('carry forward ok');
}

// --- the seeded world holds together
{
  assert.equal(data.sprints.length, 12);
  assert.equal(data.sprints[0].start, '2027-01-05'); assert.equal(data.sprints[11].end, '2027-03-29');
  for (const s of data.sprints) {
    assert.equal(new Date(s.start + 'T00:00:00Z').getUTCDay(), 2, 'sprints start on a Tuesday');
    assert.equal(new Date(s.end + 'T00:00:00Z').getUTCDay(), 1, 'sprints end on a Monday');
  }
  assert.deepEqual(monthSprints(1), [5, 6, 7, 8]);
  assert.equal(data.squads.length, 5);
  for (const sq of data.squads) assert.ok(sq.throughput >= 18 && sq.throughput <= 38);
  assert.ok(data.workItems.length >= 38 && data.workItems.length <= 42);
  const kr = new Set(data.keyResults.map((k) => k.id));
  for (const it of data.workItems) {
    assert.ok(it.kr === null || kr.has(it.kr), it.id);
    if (it.kr === null) assert.equal(it.change, null, 'mandatory and tech health carry no predicted change');
    else assert.ok(it.change !== 0 && it.change !== null, it.id + ' has a predicted change');
  }
  assert.ok(data.workItems.some((i) => i.ai) && data.workItems.some((i) => !i.ai));
  assert.ok(data.workItems.some((i) => i.realisation === 0), 'one does not move at all');
  assert.ok(data.workItems.some((i) => i.realisation > 1.5), 'one overshoots');
  assert.equal(data.objectives.length, 3);
  assert.equal(data.healthMeasures.length, 60);
  assert.equal(data.experiments.filter((e) => e.verdict === 'dropped').length, 1);
  // only the money key result uses pounds
  assert.deepEqual(data.keyResults.filter((k) => k.unit.includes('£')).map((k) => k.id), ['kr-value']);
  // every item that finishes has a done sprint equal to the engine's
  const s = schedule(data);
  for (const it of data.workItems) assert.equal(it.doneSprint, s.items[it.id].finishSprint);
  // at least some work is complete before the quarter ends so releases mean something
  assert.ok(data.workItems.filter((i) => i.doneSprint !== null).length >= 30);
  console.log('seeded world ok');
}

// --- determinism: playing the same decisions twice gives the same answer, and item state helper
{
  const s = schedule(data);
  const a = playReleases(data, s, { 'quote:3': 'hold' }, 8), b = playReleases(data, s, { 'quote:3': 'hold' }, 8);
  assert.deepEqual(a, b);
  assert.equal(itemState(s, 'M01', 1), 'blocked');
  console.log('determinism ok');
}
console.log('all final tests passed');
