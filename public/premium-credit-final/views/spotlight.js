// The three monthly spotlights. All three months run the same rhythm; each spotlights one focus.
//   Month one: Delivery. Month two: Improvement. Month three: Measurement.
import { data, E, SQ, WI, KR, sched, SPRINT } from '../lib/store.js';
import { esc, fmtVal, fmtChange, fmtDay, fmtShort, plural, MINUS } from '../lib/format.js';
import { eventChips } from './cards.js';

export function spotlightHtml(s, d, m) {
  return m === 0 ? delivery(s, d) : m === 1 ? improvement(s, d) : measurement(s, d);
}

// ---- month one: delivery -------------------------------------------------------------------------------------------------
function delivery(s, d) {
  const sprints = E.monthSprints(0);
  const cell = (sq, n) => {
    const key = E.decisionKey(sq.id, n);
    const st = d.play.status[key], pre = data.plannedReleases[key];
    const t = {
      future: pre ? [pre.pinned ? '\u2316' : '\u25C7', pre.pinned ? 'Pinned' : 'Planned', pre.pinned ? 'pinned' : 'planned'] : ['\u25C7', 'Your choice', 'quiet'],
      nothing: ['\u2013', 'Nothing to release', 'quiet'], pending: ['?', 'Open now', 'pendingdec'], planned: ['\u25B2', 'Planned, released', 'planned'], pinned: ['\u2316', 'Pinned, released', 'pinned'],
      released: ['\u25B2', 'You released', 'released'], held: ['\u2016', 'You held', 'held'], auto: ['\u25B2', 'Released by default', 'released'],
    }[st];
    return `<td class="rc ${t[2]}"><span aria-hidden="true">${t[0]}</span><span class="rw">${t[1]}</span></td>`;
  };
  let planned = 0, pinned = 0, choice = 0;
  for (const sq of data.squads) for (const n of sprints) { const pre = data.plannedReleases[E.decisionKey(sq.id, n)]; if (pre && pre.pinned) pinned++; else if (pre) planned++; else choice++; }
  const waits = data.workItems.filter((i) => i.dependsOn && sched.items[i.id].waitingSprints.some((n) => sprints.includes(n)));
  return `<section class="spot" aria-labelledby="spt1">
    <h2 id="spt1">Delivery: one cadence, a release decision at the end of every sprint</h2>
    <div class="spotgrid">
      <div class="spotcol">
        <h3>Release points this month: ${planned + pinned} planned, ${choice} your choice</h3>
        <table class="rtable"><caption class="sr-only">Release points by squad and sprint</caption>
          <thead><tr><th scope="col">Squad</th>${sprints.map((n) => `<th scope="col">Sprint ${n}<small>${fmtShort(SPRINT(n).end)}</small></th>`).join('')}</tr></thead>
          <tbody>${data.squads.map((sq) => `<tr><th scope="row">${esc(sq.short)}</th>${sprints.map((n) => cell(sq, n)).join('')}</tr>`).join('')}</tbody></table>
        <p class="faint small">Planned and pinned releases are agreed in advance (the pinned one has a regulatory date). Everything else is the squad\u2019s choice: ship when ready, or hold. Shipping more often is a choice the squads can make.</p>
      </div>
      <div class="spotcol">
        <h3>Sessions that keep the cadence</h3>
        <ul class="sessions">
          <li><button type="button" class="chip big" data-act="event" data-events="quarterly" data-sprint="1"><span aria-hidden="true">\u2605</span> Quarterly planning and collaboration</button><span class="faint small">At the start, once a quarter</span></li>
          <li><button type="button" class="chip" data-act="event" data-events="share" data-sprint="${s.sprint >= 1 && s.sprint <= 4 ? s.sprint : 1}"><span aria-hidden="true">\u25C6</span> Squads share progress</button><span class="faint small">Every Tuesday, after the sprint review</span></li>
          <li><button type="button" class="chip" data-act="event" data-events="dependency" data-sprint="${s.sprint >= 1 && s.sprint <= 4 ? s.sprint : 1}"><span aria-hidden="true">\u21C4</span> Dependency check</button><span class="faint small">Every Thursday, 20 minutes</span></li>
        </ul>
        <h3>Dependencies seen early</h3>
        <ul class="deps">${waits.map((i) => {
          const dep = data.shared.find((x) => x.id === i.dependsOn) || WI[i.dependsOn];
          const land = data.shared.find((x) => x.id === i.dependsOn) ? dep.end : sched.items[dep.id].finishSprint;
          return `<li><b>${esc(i.short)}</b> waits for ${esc(dep.title)}, lands ${fmtDay(SPRINT(land).end)}</li>`;
        }).join('') || '<li class="faint">None this month</li>'}</ul>
        <p class="faint small">Every squad starts and ends its sprint on the same days. That is what makes a dependency between squads, or on a shared team, visible a month before it hurts.</p>
      </div>
    </div>
  </section>`;
}

// ---- month two: improvement ---------------------------------------------------------------------------------------------
function improvement(s, d) {
  const bar = (v, max, cls) => `<span class="eb ${cls}" style="width:${Math.max(3, (v / max) * 100)}%"></span>`;
  return `<section class="spot" aria-labelledby="spt2">
    <h2 id="spt2">Improvement: small experiments, honest results</h2>
    <p class="faint">Each has a hypothesis, one measure, and a before and after. Results arrive as the sprints close.</p>
    <div class="exps">${data.experiments.map((e) => {
      const done = s.closed >= e.sprints[1];
      const running = s.closed >= e.sprints[0] - 1 && !done;
      const max = Math.max(e.before, e.after) * 1.1;
      const better = e.lowerIsBetter ? e.after < e.before : e.after > e.before;
      const change = e.after - e.before;
      const status = !done ? (running ? `Running, sprints ${e.sprints[0]} to ${e.sprints[1]}` : `Starts sprint ${e.sprints[0]}`) : e.verdict === 'kept' ? 'Kept' : 'Dropped';
      const icon = !done ? '\u25CB' : e.verdict === 'kept' ? '\u2713' : '\u2715';
      return `<article class="exp ${done ? e.verdict : 'pending'}" aria-label="${esc(e.title)}: ${status}">
        <header><h3>${esc(e.title)}</h3><span class="verd ${done ? e.verdict : 'pending'}"><span aria-hidden="true">${icon}</span> ${status}</span></header>
        <p class="hyp"><b>Hypothesis</b> ${esc(e.hypothesis)}</p>
        <p class="meas"><b>Measure</b> ${esc(e.measure)} (${esc(e.unit)}, lower is better)</p>
        <div class="ba" role="img" aria-label="${esc(e.measure)}: before ${e.before}${done ? `, after ${e.after}` : ', after not yet measured'}">
          <div class="barrow"><span class="bl">Before</span><span class="btrack">${bar(e.before, max, 'before')}</span><b>${e.before}</b></div>
          <div class="barrow"><span class="bl">After</span><span class="btrack">${done ? bar(e.after, max, better ? 'after' : 'worse') : '<span class="eb none"></span>'}</span><b>${done ? e.after : '\u2013'}</b></div>
        </div>
        ${done ? `<p class="enote"><b>${change > 0 ? '+' : MINUS}${Math.abs(Math.round(change * 10) / 10)} ${esc(e.unit)}</b> ${better ? 'better' : 'worse'}. ${esc(e.note)}</p>` : '<p class="enote faint">Result arrives when the experiment ends.</p>'}
        <p class="faint small">${esc(e.n)}</p>
      </article>`;
    }).join('')}</div>
  </section>`;
}

// ---- month three: measurement ---------------------------------------------------------------------------------------------
const MEASURES = [
  { id: 'cycleTime', label: 'Cycle time', unit: 'days', better: -1 },
  { id: 'wip', label: 'Work in progress', unit: 'items', better: -1 },
  { id: 'throughput', label: 'Throughput', unit: 'threads', better: 0 },
  { id: 'predictability', label: 'Predictability', unit: '% delivered of planned', better: 0, target: 100 },
  { id: 'blockerAge', label: 'Blocker age', unit: 'days', better: -1 },
  { id: 'escaped', label: 'Escaped defects', unit: 'count', better: -1 },
];
const slope = (ys) => { const n = ys.length; if (n < 3) return 0; const mx = (n - 1) / 2, my = ys.reduce((a, b) => a + b, 0) / n; let num = 0, den = 0; ys.forEach((y, i) => { num += (i - mx) * (y - my); den += (i - mx) ** 2; }); return den ? num / den : 0; };

function spark(vals, upTo, better) {
  const w = 132, h = 38, pad = 3;
  const ys = vals.slice(0, upTo);
  if (ys.length < 2) return `<svg class="spk" viewBox="0 0 ${w} ${h}" aria-hidden="true"></svg>`;
  const lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1;
  const x = (i) => pad + (i / 11) * (w - 2 * pad), y = (v) => h - pad - ((v - lo) / span) * (h - 2 * pad);
  const mx = (ys.length - 1) / 2, my = ys.reduce((a, b) => a + b, 0) / ys.length, sl = slope(ys);
  const t0 = my + sl * (0 - mx), t1 = my + sl * (ys.length - 1 - mx);
  const pts = ys.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return `<svg class="spk" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline class="sl" points="${pts}"/><line class="trend" x1="${x(0)}" y1="${y(Math.max(lo, Math.min(hi, t0)))}" x2="${x(ys.length - 1)}" y2="${y(Math.max(lo, Math.min(hi, t1)))}"/><circle class="sd" cx="${x(ys.length - 1)}" cy="${y(ys[ys.length - 1])}" r="3.2"/></svg>`;
}
function trendWord(vals, upTo, m) {
  const ys = vals.slice(0, upTo);
  if (ys.length < 4) return ['\u2013', 'Too early', 'flat'];
  const sl = slope(ys), mean = ys.reduce((a, b) => a + b, 0) / ys.length;
  if (m.id === 'escaped' && mean < 0.25) return ['\u2192', 'Rare', 'flat'];
  const rel = mean ? sl / Math.abs(mean) : 0;
  if (Math.abs(rel) < 0.015) return ['\u2192', 'Steady', 'flat'];
  const good = m.better === 0 ? null : (sl * m.better > 0);
  if (m.id === 'predictability') { const dev = (v) => Math.abs(v - 100); const a = ys.slice(0, Math.ceil(ys.length / 2)).reduce((x, v) => x + dev(v), 0), b = ys.slice(Math.floor(ys.length / 2)).reduce((x, v) => x + dev(v), 0); return b / ys.slice(Math.floor(ys.length / 2)).length < a / Math.ceil(ys.length / 2) ? ['\u25B2', 'Closer to plan', 'good'] : ['\u25BC', 'Further from plan', 'bad']; }
  if (good === null) return [sl > 0 ? '\u2197' : '\u2198', sl > 0 ? 'Rising' : 'Falling', 'flat'];
  return good ? ['\u25B2', 'Improving', 'good'] : ['\u25BC', 'Slipping', 'bad'];
}

const median = (a) => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : null; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

function aiPanel(s) {
  const done = data.workItems.filter((i) => i.outcome && sched.items[i.id].finishSprint !== null && sched.items[i.id].finishSprint <= s.closed);
  const grp = (flag) => done.filter((i) => i.ai === flag);
  const stat = (g) => ({ n: g.length, cycle: median(g.map((i) => i.outcome.cycleDays)), rework: mean(g.map((i) => i.outcome.reworkPct)), esc: g.length ? g.reduce((a, i) => a + i.outcome.escaped, 0) / g.length * 10 : null });
  const a = stat(grp(true)), b = stat(grp(false));
  const f = (v, d = 1) => (v == null ? '\u2013' : v.toFixed(d));
  const row = (label, unit, av, bv, d, lower) => {
    const max = Math.max(av || 0, bv || 0, 0.001) * 1.15;
    return `<tr><th scope="row">${label}<small>${unit}</small></th>
      <td><span class="btrack"><span class="eb ai" style="width:${((av || 0) / max) * 100}%"></span></span><b>${f(av, d)}</b></td>
      <td><span class="btrack"><span class="eb noai" style="width:${((bv || 0) / max) * 100}%"></span></span><b>${f(bv, d)}</b></td></tr>`;
  };
  return `<section class="aipanel" aria-labelledby="aih"><h3 id="aih">AI-assisted work, measured like anything else</h3>
    <table class="aitable"><thead><tr><th scope="col"><span class="sr-only">Measure</span></th><th scope="col">\u2726 AI-assisted <small>${plural(a.n, 'item')}</small></th><th scope="col">Not AI-assisted <small>${plural(b.n, 'item')}</small></th></tr></thead>
      <tbody>${row('Cycle time', 'median days', a.cycle, b.cycle, 1)}${row('Rework', 'average % reopened after review', a.rework, b.rework, 0)}${row('Escaped defects', 'per 10 items', a.esc, b.esc, 1)}</tbody></table>
    <p class="faint small">Small numbers, so treat this as a prompt for questions, not a verdict. The practice stays the same: small slices, human judgement, clear ownership.</p></section>`;
}

function measurement(s, d) {
  const c = s.closed;
  const grid = data.squads.map((sq) => {
    const rows = data.healthMeasures.filter((h) => h.squad === sq.id).sort((a, b) => a.sprint - b.sprint);
    const cells = MEASURES.map((m) => {
      const vals = rows.map((r) => r[m.id]);
      const last = c > 0 ? vals[c - 1] : null;
      const [icon, word, cls] = trendWord(vals, c, m);
      const lastTxt = last == null ? '\u2013' : m.id === 'predictability' ? `${last}%` : Number.isInteger(last) ? last : last.toFixed(1);
      return `<td class="hm ${cls}"><div class="hv"><b>${lastTxt}</b><span class="tw"><span aria-hidden="true">${icon}</span> ${word}</span></div>${spark(vals, c, m)}<span class="sr-only">${esc(sq.short)}, ${m.label}: ${lastTxt}, ${word}</span></td>`;
    }).join('');
    return `<tr><th scope="row">${esc(sq.short)}</th>${cells}</tr>`;
  }).join('');
  const closedMsg = c < 8 ? '<p class="flag"><span aria-hidden="true">!</span> Only ' + c + ' sprints have closed. Press F or N to let the actuals arrive.</p>' : '';
  const gap = d.krs.map((kr, i) => {
    const ser = d.strip.series[i], pred = ser.predicted[c], act = ser.actual[c];
    const moved = Math.abs(pred - kr.start) > 1e-9;
    const pr = E.progressOf(kr, pred), ar = E.progressOf(kr, act);
    return { kr, pred, act, moved, diff: ar - pr };
  }).filter((g) => g.moved);
  return `<section class="spot" aria-labelledby="spt3">
    <h2 id="spt3">Measurement: the actuals arrive</h2>
    ${closedMsg}
    <p class="permanent"><span aria-hidden="true">\u26D4</span> Compare a squad to its own trend, not to other squads. No league tables.</p>
    <div class="spotgrid wide">
      <div>
        <table class="health"><caption class="sr-only">Delivery health by squad, each against its own trend</caption>
          <thead><tr><th scope="col">Squad</th>${MEASURES.map((m) => `<th scope="col">${m.label}<small>${m.unit}</small></th>`).join('')}</tr></thead><tbody>${grid}</tbody></table>
        <p class="faint small">Each small chart is one squad\u2019s own measure by sprint, with a dashed line for its own trend. Scales are not shared between squads on purpose.</p>
      </div>
      <div>
        ${aiPanel(s)}
        <section class="settle" aria-labelledby="sth"><h3 id="sth">Key results settle against their predictions</h3>
          <ul>${gap.map((g) => `<li><span class="code">${g.kr.code}</span><span class="sn">${esc(g.kr.name)}</span><span class="sv">predicted <b>${fmtVal(g.kr, g.pred)}</b>, measured <b>${fmtVal(g.kr, g.act)}</b></span><span class="sg ${g.diff < -0.05 ? 'short' : g.diff > 0.05 ? 'over' : 'near'}"><span aria-hidden="true">${g.diff < -0.05 ? '\u25BC' : g.diff > 0.05 ? '\u25B2' : '\u2248'}</span> ${g.diff < -0.05 ? 'short' : g.diff > 0.05 ? 'over' : 'near'}</span></li>`).join('') || '<li class="faint">Nothing released against a key result yet.</li>'}</ul>
        </section>
      </div>
    </div>
  </section>`;
}
