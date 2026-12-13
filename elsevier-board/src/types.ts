export type Lens = 'overall' | 'outcomes' | 'delivery' | 'adoption'
export type State = 'measured' | 'nodata' | 'notstarted' | 'nooutcome'
export type Trend = 'up' | 'down' | 'flat'
export const LENSES: Lens[] = ['overall', 'outcomes', 'delivery', 'adoption']

export interface Config {
  windowWeeks: number
  weights: { outcomes: number; delivery: number; adoption: number }
  redBelow: number; goodAtLeast: number; allRedCap: number; allRedFactor: number
  oneRedRange: [number, number]; stripesBelow: number; worstFactor: number
  outcomeScore: { perPercent: number }
  disagree: {
    fragile: { deliveryBelow: number; outcomesAtLeast: number }
    busy: { deliveryAtLeast: number; outcomesAtMost: number }
    practice: { adoptionAtLeast: number; outcomesBelow: number }
  }
}
export interface Outcome { id: string; number: number; name: string; short: string; proxy: string; unit: string; sub: string; lowerIsBetter: boolean }
export interface Box { id: string; name: string; blurb: string; kind: string; x: number; y: number; w: number; h: number; cols: number; rows: number; blob?: string; products?: string[] }
export interface Headline { short: string; sub: string; long: string }
export interface Dep { squadId: string; note: string; kind: 'blocked' | 'depends' }
export interface Squad {
  id: string; name: string; short: string; clusterId: string | null; zone: string; outcomeId: string | null
  x: number; y: number; w: number; h: number
  state: Record<Lens, State>
  scores: Record<Lens, number | null>
  trends: Record<Lens, number[]>
  headline: Record<Lens, Headline>
  outcomeMeasure: { label: string; unit: string; actual: number; target: number; deltaPct: number; lowerIsBetter: boolean; movement: Trend } | null
  flow: { releaseEveryDays: number; leadTimeDays: number; leadTimeChangePct: number; changeFailureRate: number; throughputPerWeek: number; wip: number }
  deliveryParts: { frequency: number; leadTime: number; stability: number; predictability: number; quality: number }
  predictability: { plannedVsDeliveredPct: number; slippedReleases: number }
  quality: { escapedDefectsPerRelease: number; reworkPct: number; timeToFixDays: number }
  workTrackingHygiene: { score: number; consistentTypes: number; linksToOutcomes: number; stalePct: number; epicToOutcomePct: number }
  adoption: { sdd: number; emu: number; aiFluency: number; step: number; stepLabel: string }
  reason: string; suggestedAction: string
  dependsOn: Dep[]; initiatives: string[]; tags: string[]; note: string | null
  rule?: 'allred' | 'onered' | null
}
export interface Initiative { id: string; name: string; owner: string; risk: 'low' | 'medium' | 'high'; dependency: string; why: string; nudge: string; squads: string[]; dash: string }
export interface Data {
  meta: { title: string; note: string; world: { w: number; h: number }; outcomeKey: { x: number; y: number; w: number; h: number }; tile: { w: number; h: number } }
  config: Config; outcomes: Outcome[]; clusters: Box[]; zones: Box[]; squads: Squad[]; initiatives: Initiative[]
}
export type Selection = { kind: 'squad'; id: string } | { kind: 'cluster'; id: string } | null
