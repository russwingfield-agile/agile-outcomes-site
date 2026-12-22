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

/** Where we are, as a chart. Review: start of the quarter to where it landed, against the target line.
 *  Close-out: the measured line and the predicted line across the twelve sprints, against the target line. */
function chart(kr, row) {
  const W = 300, H = 118, L = 10, R = 196, T = 12, B = 26;
  const ser = row.series;
  const vals = [row.start, row.target, row.result, ...(ser ? [...ser.actual, ...ser.predicted].filter((v) => v != null) : [])];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo || 1) * 0.2; lo -= pad; hi += pad;
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const x = (t) => L + (t / (ser ? 12 : 1)) * (R - L);
  const cls = row.state !== 'under' ? 'good' : 'short';
  const fv = (v) => (kr.unit === 'per release' ? fmtBare(kr, v) : fmtVal(kr, v));
  const yt = y(row.target), yr = y(row.result), ys = y(row.start);
  // direct labels in the right-hand gutter, pushed apart if the two would overlap
  let ly = yr + 5, ty = yt + 4;
  if (Math.abs(ly - ty) < 17) { if (ly <= ty) { ly -= 8; ty += 8; } else { ly += 8; ty -= 8; } }
  const labels = `<text class="cv ${cls}" x="${R + 12}" y="${ly.toFixed(1)}">${esc(fv(row.result))}</text>
    <text class="ct" x="${R + 12}" y="${ty.toFixed(1)}">target ${esc(fv(row.target))}</text>`;
  let body, foot;
  if (ser) {
    const line = (arr) => arr.map((v, t) => (v == null ? '' : `${t === 0 || arr[t - 1] == null ? 'M' : 'L'}${x(t).toFixed(1)} ${y(v).toFixed(1)}`)).join(' ');
    body = `<path class="pred" d="${line(ser.predicted)}"/><path class="act ${cls}" d="${line(ser.actual)}"/>
      <circle class="beg" cx="${x(0)}" cy="${ys.toFixed(1)}" r="4.5"/><circle class="end ${cls}" cx="${x(12)}" cy="${yr.toFixed(1)}" r="5.5"/>`;
    foot = `<text class="cs" x="${x(0)}" y="${H - 8}">start ${esc(fv(row.start))}</text><text class="cs" x="${x(12)}" y="${H - 8}" text-anchor="end">sprint 12</text>`;
  } else {
    body = `<line class="gap ${cls}" x1="${x(1)}" x2="${x(1)}" y1="${yr.toFixed(1)}" y2="${yt.toFixed(1)}"/>
      <path class="act ${cls}" d="M${x(0)} ${ys.toFixed(1)} L${x(1)} ${yr.toFixed(1)}"/>
      <circle class="beg" cx="${x(0)}" cy="${ys.toFixed(1)}" r="4.5"/><circle class="end ${cls}" cx="${x(1)}" cy="${yr.toFixed(1)}" r="5.5"/>`;
    foot = `<text class="cs" x="${x(0)}" y="${H - 8}">start ${esc(fv(row.start))}</text><text class="cs" x="${x(1)}" y="${H - 8}" text-anchor="end">end</text>`;
  }
  const alt = `${kr.name}: started at ${fmtVal(kr, row.start)}, ${ser ? 'ended' : 'landed'} at ${fmtVal(kr, row.result)}, target ${fmtVal(kr, row.target)}${kr.dir < 0 ? ' (lower is better)' : ''}.`;
  return `<svg class="kchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(alt)}">
    <line class="tgtline" x1="${L}" x2="${R + 6}" y1="${yt.toFixed(1)}" y2="${yt.toFixed(1)}"/>
    ${body}${labels}${foot}</svg>`;
}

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
    ${chart(kr, row)}
    ${kr.dir < 0 ? `<p class="dirnote">${kr.unit === 'per release' ? 'per release \u00B7 ' : ''}lower is better</p>` : ''}
    ${row.reason ? `<p class="reason">${esc(row.reason)}</p>` : ''}
    ${cfg.locked ? '' : `<div class="lc-foot">${proposed ? '<i class="prop">proposed</i>' : '<span></span>'}<span class="moves">${moves}</span></div>`}
  </li>`;
}

function tray(cfg) {
  if (cfg.locked || !cfg.cand.length) return '';
  return `<section class="tray" aria-labelledby="tray-h"><h3 id="tray-h">New key results to consider</h3>
    <p class="faint small">Drag one into the list below, or press Add.</p>
    <ul class="ccards">${cfg.cand.map((c) => `<li class="ccard" draggable="true" data-cand="${c.id}">
      <div class="lc-top"><span class="code">${c.code}</span><span class="tag new">New</span></div>
      <div class="krname">${esc(c.name)}</div>
      <div class="vals"><span>Start <b>${fmtVal(c, c.start)}</b></span><span aria-hidden="true">\u2192</span><span>Target <b>${fmtVal(c, c.target)}</b></span></div>
      <button type="button" class="btn small primary" data-act="add" data-kr="${c.id}" aria-label="Add ${esc(c.name)} to next quarter"><span aria-hidden="true">+</span> Add to next quarter</button>
    </li>`).join('')}</ul></section>`;
}

function lanes(cfg) {
  const wide = cfg.rows.filter((r) => cfg.decisions[r.kr.id] === 'carry').length > 4;
  return `<div class="lanes${wide ? ' wide' : ''}">${LANES.map(([id, label, hint]) => {
    const rows = cfg.rows.filter((r) => cfg.decisions[r.kr.id] === id);
    return `<section class="qlane ${id}" data-lane="${id}" aria-label="${label}: ${hint}">
      <header><h3>${label}</h3><span class="count" aria-hidden="true">${rows.length}</span></header>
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

function historyChart(sq) {
  const v = sq.history, w = 240, h = 34, n = v.length, gap = 8, bw = (w - gap * (n - 1)) / n;
  const avg = v.reduce((a, b) => a + b, 0) / n, max = Math.max(...v, avg) * 1.1;
  const y = (x) => h - (x / max) * h;
  const bars = v.map((x, i) => `<rect x="${(i * (bw + gap)).toFixed(1)}" y="${y(x).toFixed(1)}" width="${bw.toFixed(1)}" height="${(h - y(x)).toFixed(1)}"/>`).join('');
  return `<svg class="hist" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${esc(sq.short)}: threads delivered in each of the last 12 sprints, average ${avg.toFixed(1)}">${bars}<line x1="0" x2="${w}" y1="${y(avg).toFixed(1)}" y2="${y(avg).toFixed(1)}"/></svg>`;
}
function capacityBars() {
  return `<div class="caps"><h3>What the squads deliver</h3>
    <p class="faint small">Threads per sprint over the last 12 sprints. The line is the average.</p>
    <ul>${data.squads.map((sq) => `<li>
      <span class="cname">${esc(sq.short)}</span>
      ${historyChart(sq)}
      <span class="cfig"><b>${(sq.history.reduce((a, b) => a + b, 0) / sq.history.length).toFixed(1)}</b> a sprint</span></li>`).join('')}</ul>
    <p class="faint small">Easter weekend takes 40% off the last sprint of the quarter. Squads differ: the same size of work takes each a different time.</p></div>`;
}

function renderCloseOut(root, ctx) {
  const s = ctx.state;
  const outs = closeOut(s);
  const rows = outs.map((o) => ({
    kr: o.kr, start: o.kr.start, target: o.kr.target, result: o.result, predicted: o.predicted, state: o.state,
    series: E.krSeries(data, o.kr, derive(s).play.released, 12),
    reason: o.state === 'under' ? o.kr.why1 || 'Fell short of the prediction' : o.state === 'over' ? overshootNote(o.kr) : '',
  }));
  const unfinished = data.workItems.filter((i) => sched.items[i.id].finishSprint === null);
  const pend = outs.filter((o) => Math.abs(o.pending) > 1e-9);
  const counts = ['over', 'met', 'under'].map((k) => [k, rows.filter((r) => r.state === k).length]);
  const cards = rows.map((r) => {
    const v = VERDICT[r.state];
    return `<li class="lcard ${r.state}" data-fid="co-${r.kr.id}">
      <div class="lc-top"><span class="code">${r.kr.code}</span><span class="verdict ${r.state}"><span aria-hidden="true">${v.icon}</span> ${v.text}</span></div>
      <div class="krname">${esc(r.kr.name)}</div>
      ${chart(r.kr, r)}
      ${r.kr.dir < 0 ? `<p class="dirnote">${r.kr.unit === 'per release' ? 'per release \u00B7 ' : ''}lower is better</p>` : ''}
      ${r.reason ? `<p class="reason">${esc(r.reason)}</p>` : ''}
    </li>`;
  }).join('');
  root.innerHTML = `<section class="quarter closeout" aria-labelledby="qh">
    <h1 id="qh" class="sr-only" tabindex="-1">Close-out: how the quarter landed</h1>
    <header class="qhead"><p class="eyebrow">This quarter</p><h2>Q1 2027, landed</h2>
      <p class="faint">Solid line: measured. Dotted line: what we predicted when the work was released. Dashed line: the target.</p>
      <p class="cosum">${counts.map(([k, n]) => `<span class="verdict ${k}"><span aria-hidden="true">${VERDICT[k].icon}</span> ${n} ${VERDICT[k].text.toLowerCase()}</span>`).join(' ')}</p></header>
    <ul class="cogrid">${cards}</ul>
    <footer class="qfoot"><p class="trace">${data.workItems.length - unfinished.length} of ${data.workItems.length} work items finished; ${unfinished.length} carry over.${pend.length ? ` Late releases are still being measured: ${pend.map((o) => o.kr.code).join(', ')}.` : ''}</p><span class="spacer"></span>
      <button type="button" class="btn primary big" data-act="outro">What I would focus on <span aria-hidden="true">\u2192</span></button></footer>
  </section>`;
  root.onclick = (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) ctx.act(b.dataset.act, { ...b.dataset }); };
}

export function renderQuarter(root, ctx) {
  const s = ctx.state;
  const close = s.qmode === 'close';
  if (close) return renderCloseOut(root, ctx);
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
      kr: o.kr, start: o.kr.start, target: o.kr.target, result: o.result, predicted: o.predicted, state: o.state, series: E.krSeries(data, o.kr, derive(s).play.released, 12),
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
        <header class="qhead"><p class="eyebrow">${cfg.nextTitle[0]}</p><h2>${cfg.nextTitle[1]}</h2></header>
        ${tray(cfg)}
        <div class="dropzone" aria-hidden="true">Drop here to add to next quarter</div>
        ${objs}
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
  let dragging = null, dragKind = null;
  root.ondragstart = (e) => {
    const row = e.target.closest('.lcard'), cand = e.target.closest('.ccard');
    if (!row && !cand) return;
    dragging = row ? row.dataset.kr : cand.dataset.cand;
    dragKind = row ? 'move' : 'add';
    e.dataTransfer.setData('text/plain', dragging);
    e.dataTransfer.effectAllowed = 'move';
    (row || cand).classList.add('lifted');
    root.classList.add(row ? 'dragging' : 'dragadd');
  };
  const clear = () => { dragging = null; dragKind = null; root.classList.remove('dragging', 'dragadd', 'over'); root.querySelectorAll('.qlane.over,.lcard.lifted').forEach((n) => n.classList.remove('over', 'lifted')); root.querySelectorAll('.ccard.lifted').forEach((n) => n.classList.remove('lifted')); };
  root.ondragend = clear;
  root.querySelectorAll('.qlane').forEach((lane) => {
    lane.ondragover = (e) => { if (dragging && dragKind === 'move') { e.preventDefault(); lane.classList.add('over'); } };
    lane.ondragleave = (e) => { if (!lane.contains(e.relatedTarget)) lane.classList.remove('over'); };
    lane.ondrop = (e) => {
      e.preventDefault();
      const id = e.dataTransfer.getData('text/plain') || dragging;
      const v = lane.dataset.lane;
      const kind = dragKind; clear(); dragKind = kind;
      if (id && dragKind !== 'add' && cfg.decisions[id] !== v) { ctx.state.focusCard = id; ctx.act('decide', { kr: id, v, scope, viaDrag: '1' }); }
    };
  });
  const right = root.querySelector('.qright');
  right.ondragover = (e) => { if (dragging && dragKind === 'add') { e.preventDefault(); root.classList.add('over'); } };
  right.ondragleave = (e) => { if (!right.contains(e.relatedTarget)) root.classList.remove('over'); };
  right.ondrop = (e) => {
    if (dragKind !== 'add') return;
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || dragging;
    clear();
    if (id) ctx.act('add', { kr: id, scope });
  };
}
