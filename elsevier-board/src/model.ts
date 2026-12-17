import type { Data, Lens, Squad, State, Trend, Box } from './types'

// ------------------------------------------------------------------ colour scale
// Diverging, colour-blind-safe: deep blue (strong) -> pale neutral -> deep red (poor). Score 0..100.
const STOPS: [number, string][] = [
  [0, '#67001f'], [10, '#b2182b'], [20, '#d6604d'], [30, '#f4a582'], [40, '#fddbc7'], [50, '#f1efe9'],
  [60, '#d1e5f0'], [70, '#92c5de'], [80, '#4393c3'], [90, '#2166ac'], [100, '#053061'],
]
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const toHex = (v: number[]) => '#' + v.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')
export function scale(score: number): string {
  const s = Math.max(0, Math.min(100, score))
  for (let i = 1; i < STOPS.length; i++) {
    if (s <= STOPS[i][0]) {
      const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i]
      const t = (s - a) / (b - a), A = hex(ca), B = hex(cb)
      return toHex(A.map((v, k) => v + (B[k] - v) * t))
    }
  }
  return STOPS[STOPS.length - 1][1]
}
export const SCALE_STOPS = STOPS
const lum = (h: string) => {
  const [r, g, b] = hex(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
export function textOn(bg: string): string { return contrast(bg, '#000000') >= contrast(bg, '#ffffff') ? '#000000' : '#ffffff' }

export const BANDS: { min: number; name: string; plain: string }[] = [
  { min: 80, name: 'deep blue', plain: 'strong' },
  { min: 62, name: 'blue', plain: 'good' },
  { min: 42, name: 'neutral', plain: 'mixed' },
  { min: 20, name: 'red', plain: 'needs attention' },
  { min: 0, name: 'deep red', plain: 'needs attention now' },
]
export const band = (s: number) => BANDS.find((b) => s >= b.min)!

export const hydrate = (d: Data): Data => d

export const stateOf = (s: Squad, lens: Lens): State => s.state[lens]
export const scoreOf = (s: Squad, lens: Lens): number | null => (s.state[lens] === 'measured' ? s.scores[lens] : null)
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
export function trendOf(series: number[]): Trend | null {
  if (series.length < 6) return null
  const d = mean(series.slice(3)) - mean(series.slice(0, 3))
  return d >= 3 ? 'up' : d <= -3 ? 'down' : 'flat'
}
export const trendWord = (t: Trend | null) => (t === 'up' ? 'improving' : t === 'down' ? 'getting worse' : t === 'flat' ? 'steady' : 'no trend yet')

// ------------------------------------------------------------------ clusters: a plain average of the measured squads
export interface ClusterStat { score: number | null; measured: number; total: number }
export function clusterStat(squads: Squad[], lens: Lens): ClusterStat {
  const v = squads.map((s) => scoreOf(s, lens)).filter((x): x is number => x !== null)
  return { score: v.length ? Math.round(mean(v)) : null, measured: v.length, total: squads.length }
}

// what a cluster shows as its number: the plain average score, on Outcomes the average % of work on outcome, on Delivery the average cycle time in days, on Adoption the typical step, on Tech health the average open security alerts per squad
export function clusterLabel(squads: Squad[], lens: Lens): string | null {
  const st = clusterStat(squads, lens)
  if (st.score === null) return null
  if (lens === 'outcomes') return st.score + '%'
  if (lens === 'tech') return mean(squads.filter((s) => scoreOf(s, 'tech') !== null).map((s) => s.tech.alerts)).toFixed(1) + ' avg'
  if (lens === 'adoption') {
    const steps = squads.filter((s) => scoreOf(s, 'adoption') !== null).map((s) => s.adoption.step)
    return ['Not started', 'Trying', 'Practising', 'Embedded'][Math.max(1, Math.min(3, Math.round(mean(steps))))]
  }
  const d = squads.filter((s) => scoreOf(s, 'delivery') !== null).map((s) => s.flow.leadTimeDays)
  return Math.round(mean(d)) + ' d'
}

// ------------------------------------------------------------------ words
export const LENS_NAME: Record<Lens, string> = { outcomes: 'Outcomes', delivery: 'Delivery', adoption: 'Adoption', tech: 'Tech health' }
export const LENS_QUESTION: Record<Lens, string> = {
  outcomes: 'Is the work aimed at an outcome?',
  delivery: 'Is work flowing to production?',
  adoption: 'Are squads using the practices being rolled out?',
  tech: 'Is the code base in good health?',
}
export const LENS_SOURCE: Record<Lens, string> = {
  outcomes: 'Jira: share of finished work linked to an outcome, last six weeks.',
  delivery: 'Jira and GitHub: cycle time from started to live, how often it ships, how much planned work finishes. Average of the three, last six weeks.',
  tech: 'GitHub and Jira: open high or critical security alerts, share of builds that pass, how old open pull requests are, bugs open for over 30 days. Average of the four, last six weeks.',
  adoption: 'GitHub and Jira: how far each squad has got with spec-driven development, GitHub EMU and AI tooling (counted from repos and Copilot use), plus how tidy its Jira is. How I would track it, not something I have run.',
}
export const LENS_LEGEND: Record<Lens, string> = {
  outcomes: 'Share of finished work linked to the squad’s outcome',
  delivery: 'Delivery score, 0 to 100',
  adoption: 'Adoption score, 0 to 100',
  tech: 'Tech health score, 0 to 100',
}
export const STATE_NAME: Record<State, string> = { measured: 'measured', nodata: 'too little data', notstarted: 'not started', nooutcome: 'no outcome linked yet' }

export function ariaSquad(s: Squad): string {
  const w = (lens: Lens, label: string) => {
    const st = s.state[lens]
    if (st !== 'measured') return `${label} ${STATE_NAME[st]}`
    return `${label} ${s.headline[lens].short} ${s.headline[lens].sub}, ${band(s.scores[lens]!).plain}, ${trendWord(trendOf(s.trends[lens]))}`
  }
  return `${s.name}, ${w('outcomes', 'outcomes')}, ${w('delivery', 'delivery')}, ${w('tech', 'tech health')}`
}

export function explain(s: Squad, lens: Lens): string {
  const st = s.state[lens]
  if (st === 'nodata') return s.note ? `Hatched grey: ${s.note}` : 'Hatched grey: too little data for a six-week trend, so no colour rather than a wrong one.'
  if (st === 'notstarted') return 'Pale dots: this practice rollout has not started here. Rollout is early, so not started is grey, not red, and left out of the cluster average.'
  if (st === 'nooutcome') return 'Plain outline: no outcome is linked to this squad yet. It sits in the "No clear outcome yet" corner, which is a finding in itself.'
  if (lens === 'tech') { const t = s.tech; return `Average of four, over six weeks: ${t.alerts} open high or critical security alerts, ${t.ciPassPct}% of builds pass, open pull requests ${t.prAgeDays} days old, ${t.oldBugs} bugs open over 30 days. Score ${s.scores.tech}.` }
  if (lens === 'adoption') { const a = s.adoption, w = ['not started', 'trying', 'practising', 'embedded']; return `70% from three practices (spec-driven development ${w[a.sdd]}, GitHub EMU ${w[a.emu]}, AI tooling ${w[a.aiFluency]}) and 30% from Jira tidiness (${a.jiraTidiness} out of 100). Score ${s.scores.adoption}.` }
  if (lens === 'outcomes') return `${s.scores.outcomes}% of the squad's finished Jira work is linked to its outcome, averaged over six weeks.`
  const f = s.flow
  return `Average of three, over six weeks: ${f.leadTimeDays} days from started to live, a deploy every ${f.releaseEveryDays} days, ${f.plannedFinishedPct}% of planned work finished. Score ${s.scores.delivery}.`
}
export function explainCluster(b: Box, squads: Squad[], lens: Lens): string {
  const c = clusterStat(squads, lens)
  if (c.score === null) return `${b.name}: no squad here is measured on this lens yet, so there is no shade.`
  return `${b.name}${lens === 'delivery' ? `: average cycle time ${clusterLabel(squads, lens)} from started to live, coloured by the average delivery score ${c.score}` : lens === 'adoption' ? `: typically ${clusterLabel(squads, lens)?.toLowerCase()}, coloured by the average adoption score ${c.score}` : lens === 'tech' ? `: ${clusterLabel(squads, lens)?.replace(' avg', '')} open security alerts per squad on average, coloured by the average tech health score ${c.score}` : ` average ${c.score}%`}. Plain averages of ${c.measured} measured squads.${c.total > c.measured ? ` ${c.total - c.measured} grey squad${c.total - c.measured > 1 ? 's' : ''} left out.` : ''}`
}
export const outcomeById = (d: Data, id: string | null) => d.outcomes.find((o) => o.id === id) ?? null
