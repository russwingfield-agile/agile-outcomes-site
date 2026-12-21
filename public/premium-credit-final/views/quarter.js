// Level 1: the quarter. Last quarter reviewed on the left, next quarter on the right, and the carry-forward decision between.
// The same view runs twice: at the start (Q4 -> Q1) and at close-out (Q1 -> Q2).
import { data, E, OBJ, SQ, q4Krs, q4Results, proposal, candidates, CAND, quarterKrs, derive, closeOut, q2Krs, sched, workFor, WI } from '../lib/store.js';
import { esc, fmtVal, fmtChange, fmtBare, direction, plural, fmtDay } from '../lib/format.js';

const VERDICT = {
  over: { icon: '\u25B2', text: 'Over target' },
  met: { icon: '\u2713', text: 'On target' },
  under: { icon: '\u25BC', text: 'Under target' },
};
const CHOICE = { carry: 'Carry', reshape: 'Reshape', retire: 'Retire' };
const CHOICE_HINT = {
  carry: 'Keep the same target and start from where it landed',
  reshape: 'Set a new target and start from where it landed',
  retire: 'Stop tracking it',
};

function track(kr, start, target, result, predicted) {
  const scale = 1.3;
  const p = (v) => Math.max(0, Math.min(scale, kr_progress(start, target, v))) / scale * 100;
  const fill = p(result);
  const pm = predicted != null ? p(predicted) : null;
  return `<div class="track" aria-hidden="true">
    <span class="fill" style="width:${fill}%"></span>
    ${pm != null ? `<span class="pred" style="left:${pm}%"></span>` : ''}
    <span class="tgt" style="left:${100 / scale}%"></span>
  </div>`;
}
const kr_progress = (start, target, v) => (target === start ? 0 : (v - start) / (target - start));

function overshootNote(kr) {
  const top = workFor(kr.id).filter((i) => i.realisation > 1.3).sort((a, b) => b.realisation - a.realisation)[0];
  return top ? `${top.short} moved this more than predicted` : 'Landed further than predicted';
}

const LANES = [
  ['carry', 'Carry', 'Same target, from where it landed'],
  ['reshape', 'Reshape', 'New target, from where it landed'],
  ['retire', 'Retire', 'Stop tracking it'],
];

/** A key result as a small card in the lane for its decision. Draggable between lanes; two buttons do the same without a mouse. */
function card(cfg, row) {
  const { kr } = row;
  const v = VERDICT[row.state];
  const decision = cfg.decisions[kr.id];
  const proposed = cfg.proposals[kr.id] === decision;
  const name = `${kr.code} ${kr.name}`;
  const moves = LANES.filter(([id]) => id !== decision).map(([id, label]) => `
      <button type="button" class="mv" data-act="decide" data-kr="${kr.id}" data-v="${id}" aria-label="Move ${esc(name)} to ${label}" title="${esc(CHOICE_HINT[id])}"><span aria-hidden="true">\u2192</span> ${label}</button>`).join('');
  return `<li class="lcard ${row.state}" ${cfg.locked ? '' : 'draggable="true"'} data-kr="${kr.id}" data-fid="row-${kr.id}" tabindex="-1">
    <div class="lc-top"><span class="code">${kr.code}</span><span class="verdict ${row.state}"><span aria-hidden="true">${v.icon}</span> ${v.text}</span></div>
    <div class="krname">${esc(kr.name)}</div>
    ${track(kr, row.start, row.target, row.result, row.predicted)}
    <div class="vals"><span>Landed <b>${fmtVal(kr, row.result)}</b></span><span>Target <b>${fmtVal(kr, row.target)}</b></span></div>
    ${row.reason ? `<p class="reason">${esc(row.reason)}</p>` : ''}
    ${cfg.locked ? '' : `<div class="lc-foot">${proposed ? '<i class="prop">proposed</i>' : '<span></span>'}<span class="moves">${moves}</span></div>`}
  </li>`;
}

function lanes(cfg) {
  return `<div class="lanes">${LANES.map(([id, label, hint]) => {
    const rows = cfg.rows.filter((r) => cfg.decisions[r.kr.id] === id);
    return `<section class="qlane ${id}" data-lane="${id}" aria-label="${label}: ${hint}">
      <header><h3>${label}</h3><p>${hint}</p><span class="count" aria-hidden="true">${rows.length}</span></header>
      <ul class="lcards">${rows.map((r) => card(cfg, r)).join('')}</ul>
      ${cfg.locked ? '' : `<p class="lanehint" aria-hidden="true">Drop a card here</p>`}
    </section>`;
  }).join('')}</div>`;
}

function rightKr(cfg, k) {
  const added = k.carried === 'new';
  const tag = { carry: 'Carried', reshape: 'Reshaped', new: 'New' }[k.carried];
  const work = cfg.workCount(k.id);
  const gap = k.target - k.start;
  return `<li class="nkr ${k.carried}" data-fid="n-${k.id}">
    <div class="krtop"><span class="code">${k.code}</span><span class="krname">${esc(k.name)}</span><span class="tag ${k.carried}">${tag}</span></div>
    <div class="vals"><span>Start <b>${fmtVal(k, k.start)}</b></span><span aria-hidden="true">\u2192</span><span>Target <b>${fmtVal(k, k.target)}</b></span><span class="faint">${fmtChange(k, gap)} to find</span></div>
    ${k.alreadyMet ? '<p class="flag"><span aria-hidden="true">!</span> Already beyond this target: nothing left to chase. Reshape it, or retire it.</p>' : ''}
    ${cfg.showWork && work === 0 ? '<p class="flag"><span aria-hidden="true">!</span> No work planned for this yet: a key result without work is a wish.</p>' : ''}
    ${added && !cfg.locked ? `<button type="button" class="linkbtn" data-act="remove" data-kr="${k.id}" aria-label="Remove ${esc(k.name)}">Remove</button>` : ''}
  </li>`;
}

function capacityBars() {
  const totals = data.squads.map((sq) => ({ sq, t: sched.squads[sq.id].capacity.reduce((a, b) => a + b, 0) }));
  const max = Math.max(...totals.map((x) => x.t));
  return `<div class="caps"><h3>Capacity for the quarter</h3>
    <ul>${totals.map(({ sq, t }) => `<li>
      <span class="cname">${esc(sq.short)}</span>
      <span class="cbar" role="img" aria-label="${esc(sq.short)}: about ${Math.round(t)} threads this quarter"><span style="width:${t / max * 100}%"></span></span>
      <span class="cfig"><b>${sq.throughput}</b> threads a month</span></li>`).join('')}</ul>
    <p class="faint small">Easter weekend takes 40% off the last sprint. Squads differ: the same size of work takes each a different time.</p></div>`;
}

export function renderQuarter(root, ctx) {
  const s = ctx.state;
  const close = s.qmode === 'close';
  let cfg;
  if (!close) {
    const rows = q4Krs.map((k) => ({ kr: k, start: k.q4.start, target: k.q4.target, result: k.q4.result, predicted: null, state: E.settle(k, k.q4.result), reason: k.q4.reason }));
    const next = quarterKrs(s);
    const d = derive(s);
    cfg = {
      title: ['Last quarter', 'Q4 2026, reviewed'], nextTitle: ['Next quarter', 'Q1 2027'], nextSub: `Twelve weekly sprints, ${fmtDay(data.sprints[0].start)} to ${fmtDay(data.sprints[11].end)}`,
      rows, decisions: s.q1, proposals: proposal, next, locked: s.locked, landed: 'Landed',
      cand: candidates.filter((c) => !s.additions.includes(c.id)), act: 'q1', showWork: true, workCount: (id) => workFor(id).length,
      link: d.link, caps: true,
    };
  } else {
    const outs = closeOut(s);
    const { krs, results } = q2Krs(s, outs);
    if (!s.q2) s.q2 = E.proposeCarry(krs, results, (id) => krs.find((k) => k.id === id).continues2);
    const rows = outs.map((o) => ({
      kr: o.kr, start: o.kr.start, target: o.kr.target, result: o.result, predicted: o.predicted, state: o.state,
      reason: o.state === 'under' ? o.kr.why1 || 'Fell short of the prediction' : o.state === 'over' ? overshootNote(o.kr) : '',
    }));
    const next = E.nextQuarter(krs, results, s.q2, s.q2add.map((id) => CAND[id]).filter(Boolean));
    cfg = {
      title: ['This quarter', 'Q1 2027, landed'], nextTitle: ['Next quarter', 'Q2 2027, half shaped from what we learned'], nextSub: 'Targets are proposals until the planning session',
      rows, decisions: s.q2, proposals: E.proposeCarry(krs, results, (id) => krs.find((k) => k.id === id).continues2), next, locked: false, landed: 'Landed',
      cand: candidates.filter((c) => !s.q2add.includes(c.id) && !s.additions.includes(c.id)), act: 'q2', showWork: false, workCount: () => 1, link: null, caps: false,
    };
  }
  const left = lanes(cfg);
  const objs = data.objectives.map((o) => {
    const ks = cfg.next.filter((k) => k.objective === o.id);
    return `<section class="obj"><h4>${esc(o.title)}</h4>${ks.length ? `<ul>${ks.map((k) => rightKr(cfg, k)).join('')}</ul>` : '<p class="flag"><span aria-hidden="true">!</span> No key result yet: this objective has nothing to measure it by.</p>'}</section>`;
  }).join('');
  const addList = cfg.cand.length && !cfg.locked ? `<div class="adds"><h3>Add a key result</h3><ul>${cfg.cand.map((c) => `<li><button type="button" class="btn small" data-act="add" data-kr="${c.id}"><span aria-hidden="true">+</span> ${esc(c.name)}</button></li>`).join('')}</ul></div>` : '';
  let status = '';
  if (cfg.link) {
    status = `<p class="trace" aria-live="polite">${cfg.link.linked.length} of ${data.workItems.length} work items trace to a key result${cfg.link.unlinked.length ? `, <b class="warnt">${cfg.link.unlinked.length} would be left without one</b>` : ''}. ${plural(cfg.link.neutral.length, 'item')} are mandatory change or technology health and carry no predicted change.</p>`;
  }
  if (close) {
    const unfinished = data.workItems.filter((i) => sched.items[i.id].finishSprint === null);
    const outs = closeOut(s);
    const pend = outs.filter((o) => Math.abs(o.pending) > 1e-9);
    const rel = derive(s).play.released;
    status = `<p class="trace">${data.workItems.length - unfinished.length} of ${data.workItems.length} work items finished; ${unfinished.length} carry into next quarter (${unfinished.map((i) => esc(i.short)).join(', ')}).${pend.length ? ` Late releases are still being measured: ${pend.map((o) => o.kr.code).join(', ')}.` : ''}</p>`;
  }
  const cta = close
    ? '<button type="button" class="btn primary big" data-act="outro">What I would focus on <span aria-hidden="true">\u2192</span></button>'
    : s.locked ? '<button type="button" class="btn primary big" data-act="zoom-month">Open the month <span aria-hidden="true">\u2192</span></button>'
      : `<button type="button" class="btn primary big" data-act="start">Start the quarter <span aria-hidden="true">\u2192</span></button>`;
  root.innerHTML = `<section class="quarter" aria-labelledby="qh">
    <h1 id="qh" class="sr-only" tabindex="-1">${close ? 'Close-out and next quarter' : 'The quarter: last quarter reviewed, next quarter planned'}</h1>
    <div class="qgrid" data-act-scope="${cfg.act}">
      <section class="qleft" aria-label="${cfg.title[0]}, ${cfg.title[1]}">
        <header class="qhead"><p class="eyebrow">${cfg.title[0]}</p><h2>${cfg.title[1]}</h2>${cfg.locked ? '<p class="faint small">The quarter has started: these choices are locked in.</p>' : close ? '<p class="faint small">Next quarter is already half shaped from what we learned. Change any of it: drag a card between the lanes, or use the buttons on the card.</p>' : '<p class="faint small">Choose what carries forward. Proposals are pre-selected. Drag a card between the lanes, or use the buttons on the card.</p>'}</header>
        ${left}
      </section>
      <section class="qright" aria-label="${cfg.nextTitle[0]}, ${cfg.nextTitle[1]}">
        <header class="qhead"><p class="eyebrow">${cfg.nextTitle[0]}</p><h2>${cfg.nextTitle[1]}</h2><p class="faint small">${cfg.nextSub}</p></header>
        ${objs}
        ${addList}
        ${cfg.caps ? capacityBars() : ''}
      </section>
    </div>
    <footer class="qfoot">${status}<span class="spacer"></span>${cta}</footer>
  </section>`;
  attach(root, ctx, cfg);
}

function attach(root, ctx, cfg) {
  const scope = cfg.act;
  root.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    if (b.dataset.act === 'decide') ctx.state.focusCard = b.dataset.kr;
    ctx.act(b.dataset.act, { ...b.dataset, scope });
  };
  if (ctx.state.focusCard) {
    const el = root.querySelector(`[data-fid="row-${ctx.state.focusCard}"]`);
    ctx.state.focusCard = null;
    if (el) el.focus({ preventScroll: true });
  }
  if (cfg.locked) return;
  let dragging = null;
  root.ondragstart = (e) => {
    const row = e.target.closest('.lcard');
    if (!row) return;
    dragging = row.dataset.kr;
    e.dataTransfer.setData('text/plain', dragging);
    e.dataTransfer.effectAllowed = 'move';
    row.classList.add('lifted');
    root.classList.add('dragging');
  };
  const clear = () => { dragging = null; root.classList.remove('dragging'); root.querySelectorAll('.qlane.over,.lcard.lifted').forEach((n) => n.classList.remove('over', 'lifted')); };
  root.ondragend = clear;
  root.querySelectorAll('.qlane').forEach((lane) => {
    lane.ondragover = (e) => { if (dragging) { e.preventDefault(); lane.classList.add('over'); } };
    lane.ondragleave = (e) => { if (!lane.contains(e.relatedTarget)) lane.classList.remove('over'); };
    lane.ondrop = (e) => {
      e.preventDefault();
      const id = e.dataTransfer.getData('text/plain') || dragging;
      const v = lane.dataset.lane;
      clear();
      if (id && cfg.decisions[id] !== v) { ctx.state.focusCard = id; ctx.act('decide', { kr: id, v, scope, viaDrag: '1' }); }
    };
  });
}
