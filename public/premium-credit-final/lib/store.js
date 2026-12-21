// In-memory state and everything derived from it. Nothing is persisted: R resets, a reload resets.
import data from '../data.js';
import * as E from './engine.js';

export { data, E };
const by = (a) => Object.fromEntries(a.map((x) => [x.id, x]));
export const sched = E.schedule(data);
export const KR = by(data.keyResults), WI = by(data.workItems), SQ = by(data.squads), SH = by(data.shared), OBJ = by(data.objectives);
export const SPRINT = (n) => data.sprints[n - 1];

// last quarter as it stands, the same numbers the carry-forward starts from
export const q4Krs = data.keyResults.filter((k) => k.q4).map((k) => ({ ...k, start: k.q4.start, target: k.q4.target }));
export const q4Results = Object.fromEntries(q4Krs.map((k) => [k.id, k.q4.result]));
export const workFor = (id) => data.workItems.filter((i) => i.kr === id);
export const proposal = E.proposeCarry(q4Krs, q4Results, (id) => workFor(id).length > 0);
export const candidates = data.keyResults.filter((k) => k.state === 'new' || k.state === 'candidate').map((k) => ({ ...k, start: k.q1.start, target: k.q1.target }));
export const CAND = by(candidates);
export const defaultAdditions = candidates.filter((k) => k.state === 'new').map((k) => k.id);

export function initial() {
  return {
    stage: 'intro',           // intro | canvas | outro
    view: 'quarter',          // quarter | month | sprint
    qmode: 'start',           // start | close  (the quarter view shows the start of the quarter or its close-out)
    month: 0, sprint: 1, squad: 'quote',
    locked: false,
    q1: { ...proposal }, additions: [...defaultAdditions],
    closed: 0, decisions: {},
    raised: {},               // blocked items raised at the dependency check
    q2: null,                 // carry decisions at close-out, set the first time that view opens
    q2add: [],
    spot: false, table: false, ff: false,
    stop: 'review',
  };
}

export const quarterKrs = (s) => E.nextQuarter(q4Krs, q4Results, s.q1, s.additions.map((id) => CAND[id]).filter(Boolean));

let memo = { key: '', val: null };
export function derive(s) {
  const key = JSON.stringify([s.q1, s.additions, s.closed, s.decisions]);
  if (memo.key === key) return memo.val;
  const krs = quarterKrs(s);
  const strip = E.progressStrip(data, sched, s.decisions, s.closed, krs);
  const link = E.linkage(data, krs.map((k) => k.id));
  const val = { krs, strip, play: strip.play, link, kr: by(krs) };
  memo = { key, val };
  return val;
}

/** Close-out: where each chosen key result landed, against its target and what it predicted. */
export function closeOut(s) {
  const d = derive(s);
  const closed = Math.max(s.closed, 12);
  return d.krs.map((kr) => {
    const ser = E.krSeries(data, kr, d.play.released, 12);
    const result = ser.actual[12];
    return { kr, result, predicted: ser.predicted[12], pending: ser.pendingActual, state: E.settle(kr, result), progress: E.progressOf(kr, result) };
  });
}
export const q2Krs = (s, outs) => {
  const krs = outs.map((o) => ({ ...o.kr, reshapeTarget: o.kr.reshape2 ?? o.kr.reshapeTarget }));
  const results = Object.fromEntries(outs.map((o) => [o.kr.id, o.result]));
  return { krs, results };
};
