// Scheduling engine for the planning view. Pure functions: no DOM, no clock, no randomness.
// Everything the page draws is derived from (items, throughput, calendar) by the functions below.

export const SIZES = ['XS', 'S', 'M', 'L', 'XL'];
export const SIZE_THREADS = { XS: 5, S: 10, M: 20, L: 40, XL: 80 };
export const SIZE_NAMES = { XS: 'extra small', S: 'small', M: 'medium', L: 'large', XL: 'extra large' };
export const WEEKS_PER_MONTH = 4.33;
const EPS = 1e-9;

export const threadsOf = (size) => SIZE_THREADS[size];

/** Threads a squad can deliver in each week: monthly throughput / 4.33, shaped by calendar and squad availability. */
export function squadCapacity(squad, throughput, calendar) {
  const base = throughput / WEEKS_PER_MONTH;
  return calendar.map((wk, i) => {
    const own = squad.availability && squad.availability[i] != null ? squad.availability[i] : 1;
    return base * wk.availability * own;
  });
}

/**
 * Lay the work out week by week.
 * Each squad works one item at a time. Every week it takes the highest-priority included item that is ready
 * (its dependency finished in an earlier week) and spends the week's threads on it. Capacity left over when an
 * item finishes carries on into the next ready item in the same week.
 *
 * @param {{items:Array, squads:Array, throughput:Object, calendar:Array}} input
 * @returns {{items:Object, squads:Object}}
 */
export function schedule({ items, squads, throughput, calendar }) {
  const N = calendar.length;
  const remaining = {};
  const out = {};
  for (const it of items) {
    remaining[it.id] = Math.max(0, SIZE_THREADS[it.size] - (it.done || 0));
    out[it.id] = {
      id: it.id, scheduled: false, reason: it.included === false ? 'excluded' : null,
      startPos: null, finishPos: null, startWeek: null, finishWeek: null, finishMonth: null,
      readyWeek: null, segments: [], spend: new Array(N).fill(0), waiting: [],
    };
  }
  const byId = new Map(items.map((i) => [i.id, i]));
  const finishedWeek = {};
  const squadOut = {};
  const queues = {};
  for (const s of squads) {
    squadOut[s.id] = { capacity: squadCapacity(s, throughput[s.id], calendar), blocked: [], blockedIdle: new Array(N).fill(0) };
    queues[s.id] = items.filter((i) => i.squad === s.id && i.included !== false).sort((a, b) => a.priority - b.priority);
  }

  for (let w = 0; w < N; w++) {
    const ready = (it) => !it.dependsOn || (finishedWeek[it.dependsOn] !== undefined && finishedWeek[it.dependsOn] < w);
    for (const s of squads) {
      const cap = squadOut[s.id].capacity[w];
      let used = 0;
      const queue = queues[s.id];
      // a safety bound: each pass either finishes an item or uses up the week
      for (let guard = 0; guard < queue.length + 2; guard++) {
        let pick = null;
        const waitingAbove = [];
        for (const it of queue) {
          if (finishedWeek[it.id] !== undefined) continue;
          if (ready(it)) { pick = it; break; }
          waitingAbove.push(it);
        }
        for (const it of waitingAbove) {
          const wl = out[it.id].waiting;
          if (wl[wl.length - 1] !== w) wl.push(w);
          if (out[it.id].readyWeek === null && it.dependsOn && finishedWeek[it.dependsOn] !== undefined) out[it.id].readyWeek = finishedWeek[it.dependsOn] + 1;
        }
        if (waitingAbove.length && !squadOut[s.id].blocked.includes(w)) squadOut[s.id].blocked.push(w);
        const room = cap - used;
        if (!pick) {
          if (waitingAbove.length && room > EPS) squadOut[s.id].blockedIdle[w] = room / cap;
          break;
        }
        if (room <= EPS && remaining[pick.id] > EPS) break;
        const r = out[pick.id];
        const spend = Math.min(remaining[pick.id], Math.max(room, 0));
        const a = w + used / cap;
        if (r.startWeek === null) { r.startWeek = w; r.startPos = a; }
        if (spend > EPS) {
          const b = w + (used + spend) / cap;
          const last = r.segments[r.segments.length - 1];
          if (last && a - last[1] < 1e-6) last[1] = b; else r.segments.push([a, b]);
          r.spend[w] += spend;
        }
        remaining[pick.id] -= spend;
        used += spend;
        if (remaining[pick.id] <= EPS) {
          remaining[pick.id] = 0;
          finishedWeek[pick.id] = w;
          r.scheduled = true; r.finishWeek = w; r.finishPos = w + used / cap; r.finishMonth = calendar[w].month;
          r.reason = null;
        } else break;
      }
    }
  }
  for (const it of items) {
    const r = out[it.id];
    if (r.scheduled) continue;
    if (it.included === false) { r.reason = 'excluded'; continue; }
    const dep = it.dependsOn && byId.get(it.dependsOn);
    r.reason = dep && !out[dep.id].scheduled ? 'waits-on-later' : 'not-finished';
  }
  return { items: out, squads: squadOut };
}

// ---- value: run rate, key result status, objectives ------------------------------------------------------------

export const NEVER = 'never', LATE = 'late', ON_TIME = 'on-time';

/** Run rate per month for one key result: baseline plus every predicted change of items finished by the end of that month. */
export function runRate(kr, items, sched, calendar) {
  const series = new Array(12).fill(kr.baseline);
  for (const it of items) {
    const r = sched.items[it.id];
    const change = it.changes && it.changes[kr.id];
    if (!r.scheduled || !change) continue;
    for (let m = calendar[r.finishWeek].month; m < 12; m++) series[m] += change;
  }
  return series;
}

export function meetsTarget(kr, v) {
  return kr.direction === 'down' ? v <= kr.target + EPS : v >= kr.target - EPS;
}

/** Status of a key result: reaches target by the needed month, reaches it late, or not in 2027. */
export function krStatus(kr, series) {
  const monthMet = series.findIndex((v) => meetsTarget(kr, v));
  if (monthMet < 0) return { state: NEVER, monthMet: null };
  if (kr.neededBy != null && monthMet > kr.neededBy) return { state: LATE, monthMet };
  return { state: ON_TIME, monthMet };
}

const RANK = { [ON_TIME]: 0, [LATE]: 1, [NEVER]: 2 };
export const worstState = (states) => states.reduce((w, s) => (RANK[s] > RANK[w] ? s : w), ON_TIME);

/** Annualised value in place at the end of a month: gain over baseline, summed across money key results. */
export function annualisedValue(keyResults, series, month) {
  let total = 0;
  for (const kr of keyResults) {
    const w = kr.worth != null ? kr.worth * (kr.direction === 'down' ? -1 : 1) : kr.unit === 'gbp' ? 1 : 0; // pounds a year per unit gained
    total += (series[kr.id][month] - kr.baseline) * w;
  }
  return total;
}

/** Everything the page needs, from one state. */
export function computeModel(data, state) {
  const sched = schedule({ items: state.items, squads: data.squads, throughput: state.throughput, calendar: data.calendar });
  const series = {}, status = {};
  for (const kr of data.keyResults) {
    series[kr.id] = runRate(kr, state.items, sched, data.calendar);
    status[kr.id] = krStatus(kr, series[kr.id]);
  }
  const objectives = {};
  for (const o of data.objectives) {
    objectives[o.id] = worstState(data.keyResults.filter((k) => k.objective === o.id).map((k) => status[k.id].state));
  }
  return {
    sched, series, status, objectives,
    valueJune: annualisedValue(data.keyResults, series, 5),
    valueDec: annualisedValue(data.keyResults, series, 11),
  };
}

/** What moved between two models: items shifted a week or more, key result status changes, value in place. */
export function compareModels(data, before, after, items) {
  const moved = [];
  for (const it of items) {
    const a = before.sched.items[it.id], b = after.sched.items[it.id];
    if (!a || !b) continue;
    if (a.scheduled && b.scheduled) {
      if (Math.abs(b.finishWeek - a.finishWeek) >= 1) moved.push({ id: it.id, from: a.finishWeek, to: b.finishWeek, kind: 'shift' });
    } else if (a.scheduled !== b.scheduled) {
      moved.push({ id: it.id, from: a.scheduled ? a.finishWeek : null, to: b.scheduled ? b.finishWeek : null, kind: b.scheduled ? 'in' : 'later' });
    }
  }
  const statusChanges = [];
  for (const kr of data.keyResults) {
    const a = before.status[kr.id], b = after.status[kr.id];
    if (a.state !== b.state || a.monthMet !== b.monthMet) statusChanges.push({ id: kr.id, from: a, to: b });
  }
  return {
    moved, statusChanges,
    june: { before: before.valueJune, after: after.valueJune, delta: after.valueJune - before.valueJune },
    dec: { before: before.valueDec, after: after.valueDec, delta: after.valueDec - before.valueDec },
  };
}

// ---- edits (pure: return new items) ------------------------------------------------------------------------------

/** Move an item up (-1, higher priority) or down (+1) within its squad. Priorities stay 1..n. */
export function reprioritise(items, id, direction) {
  const it = items.find((i) => i.id === id);
  if (!it) return items;
  const order = items.filter((i) => i.squad === it.squad).sort((a, b) => a.priority - b.priority).map((i) => i.id);
  const at = order.indexOf(id), to = at + direction;
  if (to < 0 || to >= order.length) return items;
  order.splice(at, 1); order.splice(to, 0, id);
  return renumber(items, it.squad, order);
}

/** Put an item at a given position (0 is top) within its squad. */
export function moveTo(items, id, index) {
  const it = items.find((i) => i.id === id);
  const order = items.filter((i) => i.squad === it.squad).sort((a, b) => a.priority - b.priority).map((i) => i.id);
  order.splice(order.indexOf(id), 1);
  order.splice(Math.max(0, Math.min(order.length, index)), 0, id);
  return renumber(items, it.squad, order);
}

function renumber(items, squad, order) {
  return items.map((i) => (i.squad === squad ? { ...i, priority: order.indexOf(i.id) + 1 } : i));
}

export function resize(items, id, direction) {
  return items.map((i) => {
    if (i.id !== id) return i;
    const k = SIZES.indexOf(i.size) + direction;
    return k < 0 || k >= SIZES.length ? i : { ...i, size: SIZES[k] };
  });
}

export function setSize(items, id, size) { return items.map((i) => (i.id === id ? { ...i, size } : i)); }
export function toggleIncluded(items, id) { return items.map((i) => (i.id === id ? { ...i, included: i.included === false } : i)); }
export function setChange(items, id, krId, amount) {
  return items.map((i) => {
    if (i.id !== id) return i;
    const changes = { ...(i.changes || {}) };
    if (!amount) delete changes[krId]; else changes[krId] = amount;
    return { ...i, changes };
  });
}

/** Squads in the order items appear on screen: by start position, with unscheduled items last. */
export function squadSequence(items, sched, squadId) {
  return items.filter((i) => i.squad === squadId).sort((a, b) => {
    const ra = sched.items[a.id], rb = sched.items[b.id];
    if (ra.scheduled !== rb.scheduled) return ra.scheduled ? -1 : 1;
    if (ra.scheduled) return ra.startPos - rb.startPos || a.priority - b.priority;
    return a.priority - b.priority;
  });
}
