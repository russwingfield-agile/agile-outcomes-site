// Wording and number formats only. No logic about the quarter lives here.
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const parts = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return { dow: DAYS[d.getUTCDay()], d: d.getUTCDate(), m: MONTHS[d.getUTCMonth()] }; };
export const fmtDay = (iso) => { const p = parts(iso); return `${p.dow} ${p.d} ${p.m}`; };
export const fmtShort = (iso) => { const p = parts(iso); return `${p.d} ${p.m}`; };
export const sprintRange = (sp) => `${fmtShort(sp.start)} to ${fmtShort(sp.end)}`;
export const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export const MONTH_NAMES = ['Month one', 'Month two', 'Month three'];
export const MONTH_FOCUS = ['Delivery', 'Improvement', 'Measurement'];

const dp = (kr) => (kr.step >= 1 ? 0 : kr.step >= 0.1 ? 1 : 2);
const num = (v, d) => { const s = Number(v).toFixed(d); return d && /\.0+$/.test(s) ? s.replace(/\.0+$/, '') : s; };
export const MINUS = '\u2212';
/** A value in its own unit, as a person would say it. Only the money key result uses pounds. */
export function fmtVal(kr, v) {
  switch (kr.unit) {
    case '%': return `${num(v, v % 1 ? dp(kr) : 0)}%`;
    case '£k': { const m = v / 1000; return `£${num(m, 2).replace(/(\.\d)0$/, '$1')}m`; }
    case 'days': return `${num(v, v % 1 ? dp(kr) : 0)} days`;
    case 'seconds': return `${num(v, v % 1 ? dp(kr) : 0)} s`;
    case 'per release': return `${num(v, dp(kr))} per release`;
    default: return `${num(v, dp(kr))}`;
  }
}
/** The same value for places where the unit sits in the label already. */
export function fmtBare(kr, v) {
  if (kr.unit === '£k') return fmtVal(kr, v);
  if (kr.unit === '%') return `${num(v, v % 1 ? dp(kr) : 0)}`;
  return num(v, v % 1 ? dp(kr) : 0);
}
export const unitWord = (kr) => ({ '%': 'percent', 'days': 'days', '£k': 'pounds, run rate', 'brokers': 'brokers', 'count': 'integrations', 'per release': 'per release', 'seconds': 'seconds' }[kr.unit] || kr.unit);
/** A change in its own unit: +4 pts, −1.2 days, +£300k. */
export function fmtChange(kr, c) {
  if (Math.abs(c) < 1e-9) return 'no change';
  const sign = c < 0 ? MINUS : '+';
  const a = Math.abs(c);
  switch (kr.unit) {
    case '%': return `${sign}${num(a, a % 1 ? 1 : 0)} pts`;
    case '£k': return a >= 1000 ? `${sign}£${num(a / 1000, 2).replace(/(\.\d)0$/, '$1')}m` : `${sign}£${Math.round(a)}k`;
    case 'days': return `${sign}${num(a, a % 1 ? 1 : 0)} days`;
    case 'seconds': return `${sign}${num(a, 1)} s`;
    case 'brokers': return `${sign}${Math.round(a)} brokers`;
    case 'per release': return `${sign}${num(a, 2).replace(/0$/, '')}`;
    default: return `${sign}${num(a, a % 1 ? 1 : 0)}`;
  }
}
export const direction = (kr) => (kr.dir > 0 ? 'higher is better' : 'lower is better');
export const pct = (x) => `${Math.round(x * 100)}%`;
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
export const SIZE_LABEL = { XS: 'XS 5', S: 'S 10', M: 'M 20', L: 'L 40', XL: 'XL 80' };
