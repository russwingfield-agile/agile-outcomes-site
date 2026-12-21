// Table view: the same information as the canvas, as plain tables. Also what the print stylesheet prints.
import { data, E, sched, SQ, WI, KR, OBJ } from '../lib/store.js';
import { esc, fmtVal, fmtChange, fmtShort, SIZE_LABEL, MONTH_NAMES, pct, MINUS } from '../lib/format.js';

const STATUS = {
  future: 'Not yet', pending: 'Open: decide now', planned: 'Release (planned)', pinned: 'Release (regulatory, cannot be held)',
  released: 'Released', held: 'Held, goes with the next release', auto: 'Released (default)', nothing: 'Nothing to release',
};
const SETTLE = { over: 'Over target', met: 'On target', under: 'Under target' };

export function tableHtml(s, d) {
  const c = s.closed;
  const play = d.play;
  const closedNote = c === 0 ? 'The quarter has not started yet.' : `${c} of 12 sprints closed.`;

  const krRows = d.krs.map((kr) => {
    const ser = E.krSeries(data, kr, play.released, c);
    const act = ser.actual[c], pred = ser.predicted[c];
    const verdict = c >= 12 ? SETTLE[E.settle(kr, act)] : '';
    return `<tr><th scope="row">${esc(kr.code)} ${esc(kr.name)}</th><td>${esc(OBJ[kr.objective] ? OBJ[kr.objective].title : '')}</td>
      <td>${fmtVal(kr, kr.start)}</td><td>${fmtVal(kr, kr.target)}</td><td>${pred == null ? '' : fmtVal(kr, pred)}</td>
      <td>${act == null ? '' : fmtVal(kr, act)}</td><td>${kr.lag} sprint${kr.lag === 1 ? '' : 's'}</td><td>${verdict}</td></tr>`;
  }).join('');

  const itemRows = data.workItems.map((i) => {
    const r = sched.items[i.id];
    const rel = play.released[i.id];
    const state = rel !== undefined ? `Released in sprint ${rel}` : r.finishSprint !== null && r.finishSprint <= c ? 'Complete, waiting for a release'
      : r.startSprint !== null && r.startSprint <= c ? 'In progress' : 'To do';
    const kr = d.kr[i.kr];
    return `<tr><th scope="row">${esc(i.title)}</th><td>${esc(SQ[i.squad].short)}</td><td>${SIZE_LABEL[i.size]}</td>
      <td>${kr ? esc(kr.code) : 'No key result'}</td><td>${i.dependsOn ? esc(WI[i.dependsOn] ? WI[i.dependsOn].title : i.dependsOn) : ''}</td>
      <td>${r.startSprint ?? ''}</td><td>${r.finishSprint ?? ''}</td><td>${state}</td></tr>`;
  }).join('');

  const relRows = data.squads.map((q) => `<tr><th scope="row">${esc(q.short)}</th>${data.sprints.map((sp) => {
    const has = (play.readyToShip[E.decisionKey(q.id, sp.n)] || []).length > 0;
    return `<td>${STATUS[E.decisionStatus(data, q.id, sp.n, s.decisions, c, has)]}</td>`;
  }).join('')}</tr>`).join('');

  const capRows = data.squads.map((q) => {
    const cap = E.squadCapacity(q, data.sprints);
    return `<tr><th scope="row">${esc(q.short)}</th>${cap.map((v) => `<td>${Math.round(v)}</td>`).join('')}</tr>`;
  }).join('');

  const hs = Math.max(1, c);
  const hrows = data.squads.map((q) => {
    const m = data.healthMeasures.find((h) => h.squad === q.id && h.sprint === hs);
    return m ? `<tr><th scope="row">${esc(q.short)}</th><td>${m.cycleTime} days</td><td>${m.wip}</td><td>${m.predictability}%</td><td>${m.blockerAge} days</td><td>${m.escaped}</td></tr>` : '';
  }).join('');

  return `<div class="tv-wrap">
  <div class="tv-head"><h1 tabindex="-1" id="tv-title">Table view</h1>
  <p class="faint">${closedNote} The same information as the canvas. Illustrative data. <button type="button" class="btn small" data-tool="table">Back to the canvas <kbd>V</kbd></button></p></div>
  <section aria-labelledby="tv-kr"><h2 id="tv-kr">Key results</h2>
    <table><caption class="sr-only">Key results with start, target, predicted and measured value</caption>
    <thead><tr><th scope="col">Key result</th><th scope="col">Objective</th><th scope="col">Start</th><th scope="col">Target</th><th scope="col">Predicted now</th><th scope="col">Measured now</th><th scope="col">Measurement lag</th><th scope="col">Close-out</th></tr></thead>
    <tbody>${krRows}</tbody></table></section>
  <section aria-labelledby="tv-wi"><h2 id="tv-wi">Work items (Threads: XS 5, S 10, M 20, L 40, XL 80)</h2>
    <table><caption class="sr-only">Work items by squad</caption>
    <thead><tr><th scope="col">Work item</th><th scope="col">Squad</th><th scope="col">Size</th><th scope="col">Key result</th><th scope="col">Waits for</th><th scope="col">Starts, sprint</th><th scope="col">Finishes, sprint</th><th scope="col">Status</th></tr></thead>
    <tbody>${itemRows}</tbody></table></section>
  <section aria-labelledby="tv-rel"><h2 id="tv-rel">Release decisions at the end of each sprint</h2>
    <table><caption class="sr-only">Release decision per squad per sprint</caption>
    <thead><tr><th scope="col">Squad</th>${data.sprints.map((sp) => `<th scope="col">Sprint ${sp.n}</th>`).join('')}</tr></thead><tbody>${relRows}</tbody></table></section>
  <section aria-labelledby="tv-cap"><h2 id="tv-cap">Capacity per sprint, in Threads</h2>
    <table><caption class="sr-only">Capacity per squad per sprint, including leave and the Easter dip</caption>
    <thead><tr><th scope="col">Squad</th>${data.sprints.map((sp) => `<th scope="col" title="${esc(sp.note || '')}">Sprint ${sp.n}</th>`).join('')}</tr></thead><tbody>${capRows}</tbody></table>
    <p class="faint small">${data.sprints.filter((sp) => sp.note).map((sp) => `Sprint ${sp.n}: ${esc(sp.note)}`).join('. ')}.</p></section>
  <section aria-labelledby="tv-h"><h2 id="tv-h">Delivery health, sprint ${hs}</h2>
    <p class="faint small">Compare a squad to its own trend, not to other squads. No league tables.</p>
    <table><caption class="sr-only">Delivery health measures for each squad</caption>
    <thead><tr><th scope="col">Squad</th><th scope="col">Cycle time</th><th scope="col">Work in progress</th><th scope="col">Predictability</th><th scope="col">Blocker age</th><th scope="col">Escaped defects</th></tr></thead>
    <tbody>${hrows}</tbody></table></section>
  </div>`;
}
