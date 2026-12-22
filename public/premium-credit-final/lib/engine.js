// Scheduling, release and measurement engine for "A quarter in the new world".
// Pure functions: no DOM, no clock, no randomness. Everything the page draws is derived from
// (data, decisions, closed) by the functions below.
//
// Conventions
//  - Sprints are numbered 1..12 in data and results. Positions ("pos") are floats on 0..12 where
//    pos 0 is the start of sprint 1 and pos 12 is the end of sprint 12.
//  - "closed" is how many sprints have finished (0..12). Decisions for the end of sprint c are open when closed === c.
//  - A dependency only counts as met from the sprint AFTER the one in which it finished (it lands on a Monday;
//    the dependant can start on the Tuesday), so results never depend on the order squads are processed in.

export const SIZES = ['XS', 'S', 'M', 'L', 'XL'];
export const SIZE_THREADS = { XS: 5, S: 10, M: 20, L: 40, XL: 80 };
export const SIZE_NAMES = { XS: 'extra small', S: 'small', M: 'medium', L: 'large', XL: 'extra large' };
export const WEEKS_PER_MONTH = 4.33;
export const SPRINTS = 12;
const EPS = 1e-9;

export const threadsOf = (size) => SIZE_THREADS[size];

/** Threads each squad can deliver in each sprint: monthly throughput / 4.33, shaped by the shared calendar and the squad's own dips. */
export function squadCapacity(squad, sprints) {
  const base = squad.throughput / WEEKS_PER_MONTH;
  return sprints.map((sp) => base * sp.availability * ((squad.dips && squad.dips[sp.n]) ?? 1));
}

/**
 * Lay the quarter out sprint by sprint.
 * Each squad works one item at a time and finishes what it starts. When it is free it takes the highest-priority unfinished
 * item that is ready (its dependency has landed) and spends the sprint's threads on it. Capacity left over when an item finishes carries
 * on into the next ready item in the same sprint. Shared items (Core platform, Data and AI enablement) are on their own
 * fixed plan: they start and land in the sprints written in the data.
 *
 * @param {{workItems:Array, shared:Array, squads:Array, sprints:Array}} input
 */
export function schedule({ workItems, shared = [], squads, sprints }) {
  const N = sprints.length;
  const out = {};
  const remaining = {};
  const finishedSprint = {}; // id -> 1-based sprint in which it finished
  for (const s of shared) finishedSprint[s.id] = s.end;
  for (const it of workItems) {
    remaining[it.id] = SIZE_THREADS[it.size];
    out[it.id] = {
      id: it.id, squad: it.squad, scheduled: false, startPos: null, finishPos: null, startSprint: null, finishSprint: null,
      segments: [], spend: new Array(N).fill(0), waitingSprints: [], readySprint: null, blockedBy: null,
    };
  }
  const squadOut = {};
  const queues = {};
  for (const s of squads) {
    squadOut[s.id] = { capacity: squadCapacity(s, sprints), blockedSprints: [], delivered: new Array(N).fill(0) };
    queues[s.id] = workItems.filter((i) => i.squad === s.id); // array order is priority order
  }
  const depLands = (dep) => finishedSprint[dep]; // 1-based sprint or undefined
  for (let w = 0; w < N; w++) {
    const sprintNo = w + 1;
    const ready = (it) => !it.dependsOn || (depLands(it.dependsOn) !== undefined && depLands(it.dependsOn) < sprintNo);
    const finishedThisSprint = [];
    for (const s of squads) {
      const cap = squadOut[s.id].capacity[w];
      let used = 0;
      const queue = queues[s.id];
      for (let guard = 0; guard < queue.length + 2; guard++) {
        let pick = null;
        const waitingAbove = [];
        // squads finish what they start: a half-done item is never pushed aside when something else becomes ready
        const started = queue.find((it) => !out[it.id].scheduled && out[it.id].startSprint !== null);
        for (const it of queue) {
          if (out[it.id].scheduled) continue;
          if (started) { if (it === started) { pick = it; break; } if (!ready(it)) waitingAbove.push(it); continue; }
          if (ready(it)) { pick = it; break; }
          waitingAbove.push(it);
        }
        for (const it of waitingAbove) {
          const r = out[it.id];
          if (!r.waitingSprints.includes(sprintNo)) r.waitingSprints.push(sprintNo);
          r.blockedBy = it.dependsOn;
        }
        if (waitingAbove.length && !squadOut[s.id].blockedSprints.includes(sprintNo)) squadOut[s.id].blockedSprints.push(sprintNo);
        const room = cap - used;
        if (!pick || room <= EPS) break;
        const r = out[pick.id];
        const spend = Math.min(remaining[pick.id], room);
        const a = w + used / cap;
        if (r.startSprint === null) { r.startSprint = sprintNo; r.startPos = a; }
        const b = w + (used + spend) / cap;
        const last = r.segments[r.segments.length - 1];
        if (last && a - last[1] < 1e-6) last[1] = b; else r.segments.push([a, b]);
        r.spend[w] += spend;
        squadOut[s.id].delivered[w] += spend;
        remaining[pick.id] -= spend;
        used += spend;
        if (remaining[pick.id] <= EPS) {
          remaining[pick.id] = 0;
          r.scheduled = true; r.finishSprint = sprintNo; r.finishPos = w + used / cap;
          finishedThisSprint.push(pick.id);
        } else break;
      }
    }
    // landing is recorded after every squad has been processed, so squad order cannot matter
    for (const id of finishedThisSprint) finishedSprint[id] = sprintNo;
  }
  // when does each waiting item become ready? (the sprint after its dependency lands)
  for (const it of workItems) {
    const r = out[it.id];
    if (it.dependsOn && depLands(it.dependsOn) !== undefined) r.readySprint = depLands(it.dependsOn) + 1;
    if (r.waitingSprints.length === 0) r.blockedBy = null;
  }
  return { items: out, squads: squadOut, landing: { ...finishedSprint } };
}

// ---- releases -------------------------------------------------------------------------------------------------

export const decisionKey = (squadId, sprint) => squadId + ':' + sprint;

/**
 * What happened at the end of one squad's sprint.
 *   status: 'future' | 'pending' (open now, nothing decided) | 'planned' | 'pinned' | 'released' | 'held' | 'auto' | 'nothing'
 * 'auto' means the squad went past the point without a decision and the default (release what is complete) applied.
 */
export function decisionStatus(data, squadId, sprint, decisions, closed, hasWork) {
  const key = decisionKey(squadId, sprint);
  const pre = data.plannedReleases[key];
  const chosen = decisions[key];
  if (sprint > closed) return 'future';
  if (!hasWork) return 'nothing';
  if (chosen === 'defer') return 'held'; // a pinned release the presenter chooses to ship by hand
  if (pre && pre.pinned) return 'pinned';
  if (chosen === 'hold') return 'held';
  if (chosen === 'release') return 'released';
  if (pre) return 'planned';
  const win = data.releaseWindows && data.releaseWindows[squadId];
  if (win && !win.sprints.includes(sprint)) return 'held';
  return sprint < closed ? 'auto' : 'pending';
}

const effective = (status) => status === 'pinned' || status === 'planned' || status === 'released' || status === 'auto';

/**
 * Play the quarter from sprint 1 to `closed`, honouring each decision, and say when every item went live.
 * Returns releasedSprint per item (null while not released), what each decision point looked like, and cumulative
 * delivery (threads released) at the end of each sprint.
 */
export function playReleases(data, sched, decisions, closed) {
  const released = {};
  const status = {};
  const readyToShip = {}; // key -> item ids complete and unreleased at that point
  const deliveryBySprint = [0];
  let releasedThreads = 0;
  const total = data.workItems.reduce((a, i) => a + SIZE_THREADS[i.size], 0);
  for (let s = 1; s <= SPRINTS; s++) {
    for (const sq of data.squads) {
      const key = decisionKey(sq.id, s);
      const waiting = data.workItems.filter((i) => i.squad === sq.id && sched.items[i.id].finishSprint !== null && sched.items[i.id].finishSprint <= s && released[i.id] === undefined);
      readyToShip[key] = waiting.map((i) => i.id);
      const st = decisionStatus(data, sq.id, s, decisions, closed, waiting.length > 0);
      status[key] = st;
      if (s <= closed && effective(st)) {
        for (const i of waiting) { released[i.id] = s; releasedThreads += SIZE_THREADS[i.size]; }
      }
    }
    deliveryBySprint[s] = s <= closed ? releasedThreads / total : null;
  }
  return { released, status, readyToShip, deliveryBySprint, totalThreads: total, releasedThreads };
}

/** Planned delivery: everything released as soon as it is complete (the faint reference line). */
export function plannedDelivery(data, sched) {
  const total = data.workItems.reduce((a, i) => a + SIZE_THREADS[i.size], 0);
  const out = [0];
  for (let s = 1; s <= SPRINTS; s++) {
    let t = 0;
    for (const i of data.workItems) { const f = sched.items[i.id].finishSprint; if (f !== null && f <= s) t += SIZE_THREADS[i.size]; }
    out[s] = t / total;
  }
  return out;
}

// ---- key results: predicted and actual --------------------------------------------------------------------------

/** Items that predict a change on this key result. */
export const itemsFor = (data, krId) => data.workItems.filter((i) => i.kr === krId && i.change != null);

/**
 * Predicted value arrives with the release; the actual arrives `lag` sprints later, scaled by what really happened
 * (item.realisation, 1 = as predicted, 0 = did not move). Measurement noise is baked into data (kr.noise[t]).
 * Returns arrays indexed 0..12 (null after `closed`).
 */
export function krSeries(data, kr, released, closed) {
  const items = itemsFor(data, kr.id);
  const predicted = [], actual = [];
  let pendingActual = 0; // released but not yet measured, as of `closed`
  for (let t = 0; t <= SPRINTS; t++) {
    if (t > closed) { predicted.push(null); actual.push(null); continue; }
    let p = 0, a = 0;
    for (const it of items) {
      const r = released[it.id];
      if (r === undefined || r > t) continue;
      p += it.change;
      if (r + kr.lag <= t) a += it.change * it.realisation;
    }
    predicted.push(kr.start + p);
    actual.push(kr.start + a + (t === 0 ? 0 : kr.noise[t - 1]));
  }
  for (const it of items) {
    const r = released[it.id];
    if (r !== undefined && r + kr.lag > closed) pendingActual += it.change * it.realisation;
  }
  return { predicted, actual, pendingActual };
}

/** How far a value has travelled from start to target, 0 at start, 1 at target (can exceed 1, can be below 0). */
export const progressOf = (kr, v) => (kr.target === kr.start ? 0 : (v - kr.start) / (kr.target - kr.start));

/** Settlement against target: 'over' (beyond target by more than 10% of the distance), 'met' (within 10%), 'under'. */
export function settle(kr, value) {
  const p = progressOf(kr, value);
  if (p > 1.1) return 'over';
  if (p >= 0.9) return 'met';
  return 'under';
}

/**
 * Both lines for the strip across the top. delivery: share of threads released. keyResults: mean progress of the
 * chosen key results on measured values (each clipped to 0..1, so one overshoot cannot hide a miss).
 * Also a faint predicted line from the same releases.
 */
export const EARLY_SIGNAL = 0.2; // the share of an expected movement that shows up straight after a sprint-1 release, as early feedback; later releases give less
export function progressStrip(data, sched, decisions, closed, krs) {
  const play = playReleases(data, sched, decisions, closed);
  const delivery = play.deliveryBySprint;
  const series = krs.map((kr) => krSeries(data, kr, play.released, closed));
  // early feedback: work that is live but not yet measured already nudges the line a little
  const early = (kr, t) => itemsFor(data, kr.id).reduce((a, it) => { const r = play.released[it.id]; return r !== undefined && r <= t && r + kr.lag > t ? a + it.change * it.realisation * EARLY_SIGNAL * ((13 - r) / 12) : a; }, 0);
  const mean = (pick) => Array.from({ length: SPRINTS + 1 }, (_, t) => {
    if (t > closed) return null;
    if (!krs.length) return 0;
    let sum = 0;
    krs.forEach((kr, i) => { const v = series[i][pick][t] + (pick === 'actual' ? early(kr, t) : 0); sum += Math.max(0, Math.min(1, progressOf(kr, v))); });
    return sum / krs.length;
  });
  return { delivery, planned: plannedDelivery(data, sched), measured: mean('actual'), predicted: mean('predicted'), play, series };
}

/** Which measurements arrived exactly at sprint `t` (for the live-region announcement). */
export function arrivalsAt(data, krs, released, t) {
  const out = [];
  for (const kr of krs) {
    let delta = 0, predicted = 0, n = 0;
    for (const it of itemsFor(data, kr.id)) {
      const r = released[it.id];
      if (r !== undefined && r + kr.lag === t) { delta += it.change * it.realisation; predicted += it.change; n++; }
    }
    if (n) out.push({ kr, delta, predicted, items: n });
  }
  return out;
}

// ---- carry forward ----------------------------------------------------------------------------------------------

/**
 * Proposal for each key result of the quarter just ended: what fell short is carried, what landed is reshaped
 * (a new target) unless nothing in the plan would move it any more, in which case it retires.
 * `result` is where it landed. `hasWork(krId)` says whether planned work still moves it.
 */
export function proposeCarry(krs, results, hasWork) {
  const out = {};
  for (const kr of krs) {
    const state = settle({ start: kr.start, target: kr.target }, results[kr.id]);
    out[kr.id] = state === 'under' ? 'carry' : hasWork(kr.id) ? 'reshape' : 'retire';
  }
  return out;
}

/**
 * Next quarter's key results from decisions on this quarter's.
 *  carry   -> same target, starting from where it landed
 *  reshape -> a new target (kr.reshapeTarget) starting from where it landed
 *  retire  -> gone
 * Added key results come in at their baseline. Nothing here invents a value: the targets live in data.
 */
export function nextQuarter(krs, results, decisions, additions = []) {
  const out = [];
  for (const kr of krs) {
    const d = decisions[kr.id];
    if (!d || d === 'retire') continue;
    out.push({
      ...kr, carried: d, start: results[kr.id],
      target: d === 'reshape' ? kr.reshapeTarget : kr.target,
      alreadyMet: d === 'carry' && progressOf({ start: kr.start, target: kr.target }, results[kr.id]) >= 1,
    });
  }
  for (const a of additions) out.push({ ...a, carried: 'new' });
  return out;
}

/** The work that traces to a chosen key result, and what is left unlinked because its key result was not carried. */
export function linkage(data, chosenIds) {
  const chosen = new Set(chosenIds);
  const linked = [], unlinked = [], neutral = [];
  for (const it of data.workItems) {
    if (it.kr == null) neutral.push(it);
    else if (chosen.has(it.kr)) linked.push(it);
    else unlinked.push(it);
  }
  return { linked, unlinked, neutral };
}

// ---- helpers shared with the page ---------------------------------------------------------------------------------

/** Sprint a month covers: month 0 -> sprints 1..4 etc. */
export const monthSprints = (m) => [m * 4 + 1, m * 4 + 2, m * 4 + 3, m * 4 + 4];
export const monthOf = (sprint) => Math.floor((sprint - 1) / 4);

/** A squad's threads released by the end of sprint `s`, for the small figures. */
export function threadsDeliveredBy(sched, squadId, s) {
  return sched.squads[squadId].delivered.slice(0, s).reduce((a, b) => a + b, 0);
}

/** Where an item sits at the start of a given sprint: 'done' | 'doing' | 'blocked' | 'todo'. */
export function itemState(sched, id, sprint) {
  const r = sched.items[id];
  if (r.finishSprint !== null && r.finishSprint < sprint) return 'done';
  if (r.finishSprint === sprint) return 'finishing';
  if (r.startSprint !== null && r.startSprint <= sprint) return 'doing';
  if (r.waitingSprints.includes(sprint)) return 'blocked';
  return 'todo';
}
