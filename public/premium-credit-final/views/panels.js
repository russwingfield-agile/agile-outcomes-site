// Panels shared by the month view: the two-line progress strip and the key results with predicted against actual.
import { data, E, SPRINT } from '../lib/store.js';
import { esc, fmtVal, fmtChange, fmtDay, pct, MINUS } from '../lib/format.js';

const W = 1000, H = 104, L = 44, R = 168, T = 8, B = 20;
const px = (t) => L + (t / 12) * (W - L - R);
const py = (v) => T + (1 - Math.max(0, Math.min(1, v))) * (H - T - B);

function path(arr, upto) {
  let d = '', pen = false;
  arr.forEach((v, t) => { if (v == null || t > upto) { pen = false; return; } d += `${pen ? 'L' : 'M'}${px(t).toFixed(1)} ${py(v).toFixed(1)} `; pen = true; });
  return d;
}

/** Two lines, never one: delivery (work released, at once) and key results (measured value, when the measurement arrives). */
export function stripHtml(s, d, monthIdx) {
  const st = d.strip, c = Math.min(s.closed, (monthIdx + 1) * 4);
  const at = (arr) => (arr[c] == null ? 0 : arr[c]);
  const dl = at(st.delivery), kl = at(st.measured), kp = at(st.predicted);
  const m0 = monthIdx * 4, m1 = m0 + 4;
  const dots = (arr, shape) => arr.map((v, t) => (v == null || t === 0 ? '' : shape === 'c'
    ? `<circle class="dot dl" cx="${px(t).toFixed(1)}" cy="${py(v).toFixed(1)}" r="4.5"/>`
    : `<rect class="dot kl" x="${(px(t) - 4).toFixed(1)}" y="${(py(v) - 4).toFixed(1)}" width="8" height="8" transform="rotate(45 ${px(t).toFixed(1)} ${py(v).toFixed(1)})"/>`)).join('');
  const ticks = Array.from({ length: 13 }, (_, t) => `<line class="tk" x1="${px(t)}" x2="${px(t)}" y1="${H - B}" y2="${H - B + 4}"/>${t ? `<text class="tl" x="${px(t - 0.5)}" y="${H - 4}" text-anchor="middle">${t}</text>` : ''}`).join('');
  const label = (v, y, cls, text) => `<text class="lab ${cls}" x="${px(12) + 12}" y="${y}" >${text}</text>`;
  // keep the two direct labels apart
  let yd = py(dl) + 4, yk = py(kl) + 4;
  if (Math.abs(yd - yk) < 17) { if (yd <= yk) { yd -= 7; yk += 7; } else { yd += 7; yk -= 7; } }
  const summary = `Progress after ${c} of 12 sprints. Delivery, work released: ${pct(dl)}. Key results, measured value: ${pct(kl)} of the way to target.`;
  return `<figure class="strip" aria-label="Progress strip">
    <figcaption><span class="sk sk-d"><svg width="22" height="12" aria-hidden="true"><line x1="0" y1="6" x2="22" y2="6" class="ldl"/><circle cx="11" cy="6" r="4.5" class="dot dl"/></svg><b>Delivery</b> work released: moves the moment you press Release</span>
      <span class="sk sk-k"><svg width="22" height="12" aria-hidden="true"><line x1="0" y1="6" x2="22" y2="6" class="lkl"/><rect x="7" y="2" width="8" height="8" class="dot kl" transform="rotate(45 11 6)"/></svg><b>Key results</b> measured value: a little early feedback at release, the full measurement when it arrives</span>
      <span class="sk sk-p"><svg width="22" height="12" aria-hidden="true"><line x1="0" y1="6" x2="22" y2="6" class="lpl"/></svg>predicted</span></figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(summary)}" class="stripsvg">
      <rect class="band" x="${px(m0)}" y="${T - 4}" width="${px(m1) - px(m0)}" height="${H - T - B + 8}" rx="6"/>
      ${[0, 0.5, 1].map((v) => `<line class="gl" x1="${L}" x2="${W - R}" y1="${py(v)}" y2="${py(v)}"/><text class="yl" x="${L - 6}" y="${py(v) + 4}" text-anchor="end">${v * 100}%</text>`).join('')}
      <path class="ln lpl" d="${path(st.planned, 12)}"/>
      <path class="ln lpk" d="${path(st.predicted, c)}"/>
      <path class="ln ldl" d="${path(st.delivery, c)}"/>
      <path class="ln lkl" d="${path(st.measured, c)}"/>
      ${dots(st.delivery, 'c')}${dots(st.measured, 'd')}
      ${c > 0 ? `<line class="now" x1="${px(c)}" x2="${px(c)}" y1="${T - 4}" y2="${H - B}"/>` : ''}
      ${ticks}
      <text class="lab dl" x="${px(12) + 12}" y="${yd}">Delivery ${pct(dl)}</text>
      <text class="lab kl" x="${px(12) + 12}" y="${yk}">Key results ${pct(kl)}</text>
      ${c > 0 && kp - kl > 0.01 ? `<text class="lab pk" x="${px(12) + 12}" y="${Math.max(12, Math.min(H - B, py(kp) + 4))}" opacity="0">predicted ${pct(kp)}</text>` : ''}
    </svg>
    <p class="sr-only" role="status">${esc(summary)}</p>
  </figure>`;
}

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Key results: prediction as a faint dashed marker, actual as a solid fill that arrives after the lag. */
export function krPanelHtml(s, d) {
  const c = s.closed;
  const rows = d.krs.map((kr, i) => {
    const ser = d.strip.series[i];
    const pred = ser.predicted[c], act = ser.actual[c];
    const scale = 1.3;
    const pos = (v) => clamp(E.progressOf(kr, v), 0, scale) / scale * 100;
    const arrivals = data.workItems.filter((it) => it.kr === kr.id && d.play.released[it.id] !== undefined && d.play.released[it.id] + kr.lag > c).map((it) => d.play.released[it.id] + kr.lag);
    const next = arrivals.length ? Math.min(...arrivals) : null;
    const released = data.workItems.filter((it) => it.kr === kr.id && d.play.released[it.id] !== undefined).length;
    const total = data.workItems.filter((it) => it.kr === kr.id).length;
    const moved = act - kr.start;
    const state = c === 0 ? null : E.settle(kr, act);
    const hasPred = Math.abs(pred - kr.start) > 1e-9;
    const label = `${kr.code} ${kr.name}. Start ${fmtVal(kr, kr.start)}, target ${fmtVal(kr, kr.target)}. Measured ${fmtVal(kr, act)}${hasPred ? `, predicted ${fmtVal(kr, pred)}` : ', nothing released against it yet'}${next ? `. Next measurement arrives in sprint ${next}` : ''}.`;
    return `<li class="kr" aria-label="${esc(label)}">
      <div class="krh"><span class="code">${kr.code}</span><span class="krn">${esc(kr.name)}</span></div>
      <div class="track" aria-hidden="true"><span class="fill" style="width:${pos(act)}%"></span>${hasPred ? `<span class="pred" style="left:${pos(pred)}%"></span>` : ''}<span class="tgt" style="left:${100 / scale}%"></span></div>
      <div class="kv"><span>Now <b>${fmtVal(kr, act)}</b></span><span class="pv">${hasPred ? `Predicted <b>${fmtVal(kr, pred)}</b>` : 'Predicted \u2013'}</span><span>Target <b>${fmtVal(kr, kr.target)}</b></span></div>
      ${released || next ? `<div class="kn">${released} of ${total} live${next ? ` \u00B7 <b>measurement due sprint ${next}</b>` : ''}</div>` : ''}
    </li>`;
  }).join('');
  return `<aside class="krpanel" aria-label="Key results: predicted and measured"><h2>Key results</h2>
    <p class="faint small">Solid is measured. Dashed is predicted. The line marks the target.</p><ul>${rows}</ul></aside>`;
}

export function clockText(s) {
  const c = s.closed;
  if (c === 0) return `Quarter starts ${fmtDay(data.sprints[0].start)}`;
  if (c === 12) return `Quarter complete: ${fmtDay(data.sprints[11].end)}`;
  return `End of sprint ${c}: ${fmtDay(SPRINT(c).end)}`;
}
