// Plain-English formatting for dates, values and changes. No state.
import { SIZE_NAMES, SIZE_THREADS } from './engine.js';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));
export const CATEGORY_NAMES = { okr: 'OKR work', strategic: 'Strategic priorities', mandatory: 'Mandatory change', tech: 'Technology health' };
export const CATEGORY_GLYPH = { okr: '●', strategic: '◆', mandatory: '■', tech: '▲' };

export function dayMonth(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()];
}
export const weekOf = (calendar, w) => 'week of ' + dayMonth(calendar[w].start);
export const sizeLabel = (size) => SIZE_NAMES[size] + ', ' + SIZE_THREADS[size] + ' threads';

const trim = (n, dp) => String(parseFloat(n.toFixed(dp)));
export function fmtMoney(v, signed = false) {
  const abs = Math.abs(v);
  const sign = v < 0 ? '−' : signed && v > 0 ? '+' : '';
  if (abs >= 1e6) return sign + '£' + trim(abs / 1e6, 2) + 'm';
  if (abs >= 1e3) return sign + '£' + trim(abs / 1e3, 0) + 'k';
  return sign + '£' + trim(abs, 0);
}
export function fmtValue(kr, v) {
  if (kr.unit === 'gbp') return fmtMoney(v);
  if (kr.unit === 'percent') return trim(v, 1) + '%';
  if (kr.unit === 'brokers') return trim(v, 0) + ' brokers';
  return trim(v, 1) + ' days';
}
export function fmtDelta(kr, v) {
  if (kr.unit === 'gbp') return fmtMoney(v, true);
  const sign = v < 0 ? '−' : '+';
  const n = trim(Math.abs(v), 1);
  return sign + n + (kr.unit === 'percent' ? ' points' : kr.unit === 'brokers' ? ' brokers' : ' days');
}
/** For screen readers: "adds 4 points to key result 1.1". */
export function describeChange(kr, v) {
  const n = trim(Math.abs(v), 1);
  if (kr.unit === 'gbp') return (v < 0 ? 'removes ' : 'adds ') + fmtMoney(Math.abs(v)) + ' annualised ' + (v < 0 ? 'from' : 'to') + ' key result ' + kr.id;
  const u = kr.unit === 'percent' ? (Math.abs(v) === 1 ? ' point' : ' points') : kr.unit === 'brokers' ? (Math.abs(v) === 1 ? ' broker' : ' brokers') : (Math.abs(v) === 1 ? ' day' : ' days');
  return (v < 0 ? 'takes ' + n + u + ' off' : 'adds ' + n + u + ' to') + ' key result ' + kr.id;
}
export const fmtMoneyShift = (v) => (v === 0 ? 'unchanged' : (v > 0 ? 'up ' : 'down ') + fmtMoney(Math.abs(v)));

export function statusText(kr, st) {
  if (st.state === 'never') return 'Does not reach target in 2027';
  const m = MONTHS_SHORT[st.monthMet];
  if (st.state === 'late') return 'Reaches target late (' + m + ', needed ' + MONTHS_SHORT[kr.neededBy] + ')';
  return kr.neededBy != null ? 'Reaches target by ' + MONTHS_SHORT[kr.neededBy] + ' (' + m + ')' : 'Reaches target in ' + m;
}
export const STATUS_ICON = { 'on-time': '✓', late: '!', never: '✕' };
export const STATUS_SHORT = { 'on-time': 'On time', late: 'Late', never: 'Not in 2027' };

// the conversion from a key result's own unit to pounds a year, said in words: "1 point = £20k a year"
export const unitWord = (kr) => (kr.unit === 'percent' ? 'point' : kr.unit === 'brokers' ? 'broker' : 'day');
export const conversionText = (kr) => (kr.worth ? `1 ${unitWord(kr)} = ${fmtMoney(kr.worth)} a year` : '');
