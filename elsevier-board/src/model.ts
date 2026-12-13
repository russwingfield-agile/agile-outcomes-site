import type { Config, Data, Lens, Squad, State, Trend, Box } from './types'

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

// ------------------------------------------------------------------ scoring
export function computeOverall(o: number | null, d: number | null, a: number | null, cfg: Config): { v: number; rule: 'allred' | 'onered' | null } | null {
  if (o === null) return null
  const parts: [keyof Config['weights'], number][] = [['outcomes', o]]
  if (d !== null) parts.push(['delivery', d])
  if (a !== null) parts.push(['adoption', a])
  const tw = parts.reduce((s, [k]) => s + cfg.weights[k], 0)
  let v = parts.reduce((s, [k, x]) => s + cfg.weights[k] * x, 0) / tw
  let rule: 'allred' | 'onered' | null = null
  if (parts.length === 3) {
    const reds = parts.filter(([, x]) => x < cfg.redBelow).length
    const goods = parts.filter(([, x]) => x >= cfg.goodAtLeast).length
    if (reds === 3) { v = Math.min(v * cfg.allRedFactor, cfg.allRedCap); rule = 'allred' }
    else if (reds === 1 && goods === 2) { v = Math.max(cfg.oneRedRange[0], Math.min(cfg.oneRedRange[1], v)); rule = 'onered' }
  }
  return { v: Math.round(v), rule }
}

export function hydrate(d: Data): Data {
  for (const s of d.squads) {
    const { outcomes: o, delivery: dl, adoption: a } = s.scores
    s.state.overall = s.outcomeId === null ? 'nooutcome' : s.state.outcomes === 'measured' ? 'measured' : s.state.outcomes
    const ov = computeOverall(o, dl, a, d.config)
    s.scores.overall = s.state.overall === 'measured' && ov ? ov.v : null
    s.rule = ov?.rule ?? null
    s.trends.overall = o === null ? [] : s.trends.outcomes.map((x, i) => computeOverall(x, dl === null ? null : s.trends.delivery[i], a === null ? null : s.trends.adoption[i], d.config)!.v)
  }
  return d
}

export const stateOf = (s: Squad, lens: Lens): State => s.state[lens]
export const scoreOf = (s: Squad, lens: Lens): number | null => (s.state[lens] === 'measured' ? s.scores[lens] : null)
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
export function trendOf(series: number[]): Trend | null {
  if (series.length < 6) return null
  const d = mean(series.slice(3)) - mean(series.slice(0, 3))
  return d >= 3 ? 'up' : d <= -3 ? 'down' : 'flat'
}
export const trendWord = (t: Trend | null) => (t === 'up' ? 'rising' : t === 'down' ? 'falling' : t === 'flat' ? 'steady' : 'no trend yet')

// ------------------------------------------------------------------ clusters
export interface ClusterStat { score: number | null; measured: number; total: number; deepest: number; greys: number }
export function clusterStat(squads: Squad[], lens: Lens, cfg: Config): ClusterStat {
  let sw = 0, sx = 0, measured = 0, deepest = 0
  for (const s of squads) {
    const v = scoreOf(s, lens)
    if (v === null) continue
    measured++
    const w = 1 + cfg.worstFactor * Math.pow((100 - v) / 100, 2)
    sw += w; sx += w * v
    if (v < cfg.stripesBelow) deepest++
  }
  return { score: sw ? Math.round(sx / sw) : null, measured, total: squads.length, deepest, greys: squads.length - measured }
}

// ------------------------------------------------------------------ disagreement
export interface Flag { kind: 'fragile' | 'busy' | 'practice'; title: string; lenses: string; meaning: string }
export function flagsOf(s: Squad, cfg: Config): Flag[] {
  const o = scoreOf(s, 'outcomes'), d = scoreOf(s, 'delivery'), a = scoreOf(s, 'adoption')
  const f: Flag[] = []
  const c = cfg.disagree
  if (o !== null && d !== null && d < c.fragile.deliveryBelow && o >= c.fragile.outcomesAtLeast)
    f.push({ kind: 'fragile', title: 'Fragile', lenses: 'Delivery weak, outcomes strong', meaning: 'Customers are getting value, but the way it ships is brittle. Usually a risk to protect, not a failure: look at releases, dependencies and key-person risk before it shows up in the outcome.' })
  if (o !== null && d !== null && d >= c.busy.deliveryAtLeast && o <= c.busy.outcomesAtMost)
    f.push({ kind: 'busy', title: 'Busy, not valuable', lenses: 'Delivery strong, outcomes flat', meaning: 'The squad ships often and well but the outcome is not moving. Usually the work is not aimed at the outcome, or the measure is wrong. Ask what customers can feel.' })
  if (o !== null && a !== null && a >= c.practice.adoptionAtLeast && o < c.practice.outcomesBelow)
    f.push({ kind: 'practice', title: 'Practice, thin payoff', lenses: 'Adoption good, outcomes poor', meaning: 'The practices are in place but have not yet shown up in what customers see. Usually the practice is being applied to the wrong work. Keep it, and point it at the outcome.' })
  return f
}
export const FLAG_SHORT: Record<Flag['kind'], string> = { fragile: 'fragile', busy: 'busy, not valuable', practice: 'practice, thin payoff' }

// ------------------------------------------------------------------ words
export const LENS_NAME: Record<Lens, string> = { overall: 'Overall', outcomes: 'Outcomes', delivery: 'Delivery', adoption: 'Adoption' }
export const LENS_QUESTION: Record<Lens, string> = {
  overall: 'Everything blended, outcomes first',
  outcomes: 'Are we moving the needle?',
  delivery: 'Are we shipping reliably?',
  adoption: 'Are squads using the practices being rolled out?',
}
export const STATE_NAME: Record<State, string> = { measured: 'measured', nodata: 'too little data', notstarted: 'not started', nooutcome: 'no clear outcome yet' }

export function ariaSquad(s: Squad, cfg: Config): string {
  const ov = scoreOf(s, 'overall')
  const overall = s.state.overall === 'measured' && ov !== null ? `overall ${band(ov).name}` : `overall ${STATE_NAME[s.state.overall]}`
  const w = (lens: Lens, label: string) => {
    const st = s.state[lens]
    if (st !== 'measured') return `${label} ${STATE_NAME[st]}`
    if (lens === 'adoption') return `${label} ${s.adoption.stepLabel.toLowerCase()}`
    return `${label} ${trendWord(trendOf(s.trends[lens]))}`
  }
  const flags = flagsOf(s, cfg).map((f) => f.title.toLowerCase())
  return `${s.name}, ${overall}, ${w('outcomes', 'outcome')}, ${w('delivery', 'delivery')}, ${w('adoption', 'adoption')}${flags.length ? ', lenses disagree: ' + flags.join(', ') : ''}`
}

const stepWord = ['not started', 'trying', 'practising', 'embedded']
export function explain(s: Squad, lens: Lens, d: Data): string {
  const cfg = d.config, st = s.state[lens], sc = s.scores
  if (st === 'nodata') return s.note ? `Hatched grey: ${s.note}` : 'Hatched grey: too little data for a six-week trend, so no colour rather than a wrong one. Left out of the cluster average.'
  if (st === 'notstarted') return 'Pale dots: this practice rollout has not started here. Rollout is early, so not started is shown as grey, not red, and left out of the cluster average.'
  if (st === 'nooutcome') return 'Plain outline: no clear outcome is mapped to this squad yet, so it cannot be scored on outcomes. It sits in the "No clear outcome yet" corner, which is a finding in itself.'
  const f = (n: number | null) => (n === null ? 'n/a' : String(n))
  if (lens === 'outcomes') {
    const m = s.outcomeMeasure!
    return `Outcomes ${f(sc.outcomes)}: ${m.label} is ${Math.abs(m.deltaPct)}% ${m.deltaPct >= 0 ? 'better than' : 'behind'} its own target, scored 50 + ${cfg.outcomeScore.perPercent} for each percent better, averaged over six weeks.`
  }
  if (lens === 'delivery') {
    const p = s.deliveryParts
    return `Delivery ${f(sc.delivery)}: the average of five parts over six weeks: release frequency ${p.frequency}, lead time ${p.leadTime}, stability ${p.stability}, predictability ${p.predictability}, quality ${p.quality}.`
  }
  if (lens === 'adoption') {
    const a = s.adoption
    return `Adoption ${f(sc.adoption)}: 70% from three practices (SDD ${stepWord[a.sdd]}, GitHub EMU ${stepWord[a.emu]}, AI fluency ${stepWord[a.aiFluency]}) and 30% from work-tracking hygiene (${s.workTrackingHygiene.score}).`
  }
  const w = cfg.weights
  const parts: string[] = [`${Math.round(w.outcomes * 100)}% outcomes (${f(sc.outcomes)})`]
  if (sc.delivery !== null) parts.push(`${Math.round(w.delivery * 100)}% delivery (${sc.delivery})`)
  if (sc.adoption !== null) parts.push(`${Math.round(w.adoption * 100)}% adoption (${sc.adoption})`)
  const left = [sc.delivery === null ? 'delivery' : '', sc.adoption === null ? 'adoption' : ''].filter(Boolean)
  let t = `Overall ${f(sc.overall)} = ${parts.join(' + ')}${left.length ? `, with ${left.join(' and ')} left out and the weights rebalanced` : ''}`
  if (s.rule === 'allred') t += `. Red on all three lenses, so the floor rule lands it at the deepest red (capped at ${cfg.allRedCap}).`
  else if (s.rule === 'onered') t += `. Only one lens is red and the other two are good, so the floor rule holds it mid-scale (${cfg.oneRedRange[0]} to ${cfg.oneRedRange[1]}).`
  else t += '.'
  return t
}
export function explainCluster(b: Box, squads: Squad[], lens: Lens, d: Data): string {
  const c = clusterStat(squads, lens, d.config)
  if (c.score === null) return `${b.name}: no squad here is measured on this lens yet, so there is no shade.`
  return `${b.name} shade ${c.score}: a weighted average of ${c.measured} measured squads where weaker squads count more (a score under 20 counts about ${(1 + d.config.worstFactor * 0.8 * 1.0).toFixed(0)} times a strong one). ${c.greys ? `${c.greys} grey squad${c.greys > 1 ? 's' : ''} left out. ` : ''}${c.deepest ? `${c.deepest} at the deepest red.` : 'None at the deepest red.'}`
}
export const outcomeById = (d: Data, id: string | null) => d.outcomes.find((o) => o.id === id) ?? null
export const lensHeadlineTitle: Record<Lens, string> = {
  overall: 'Overall score', outcomes: 'Outcomes: movement against own target', delivery: 'Delivery: reliability of shipping', adoption: 'Adoption: practice maturity',
}

export function plainReason(s: Squad, lens: Lens, d: Data): string {
  if (lens === 'overall') return s.reason
  if (s.state[lens] !== 'measured') return explain(s, lens, d)
  if (lens === 'outcomes') {
    const m = s.outcomeMeasure!
    return `${m.label[0].toUpperCase() + m.label.slice(1)} is ${Math.abs(m.deltaPct)}% ${m.deltaPct >= 0 ? 'better than' : 'behind'} its own target and ${trendWord(m.movement)} over six weeks.`
  }
  if (lens === 'delivery') {
    const f = s.flow
    return `Ships every ${f.releaseEveryDays} days and takes ${f.leadTimeDays} days from idea to users (${f.leadTimeChangePct >= 0 ? 'up' : 'down'} ${Math.abs(f.leadTimeChangePct)}% over six weeks); ${f.changeFailureRate}% of changes fail and ${s.predictability.slippedReleases} release${s.predictability.slippedReleases === 1 ? '' : 's'} slipped.`
  }
  const a = s.adoption, w = ['not started', 'trying', 'practising', 'embedded']
  return `Spec-driven development is ${w[a.sdd]}, GitHub EMU ${w[a.emu]}, AI fluency ${w[a.aiFluency]}; work-tracking hygiene is ${s.workTrackingHygiene.score} out of 100 with ${s.workTrackingHygiene.stalePct}% of tickets stale.`
}
