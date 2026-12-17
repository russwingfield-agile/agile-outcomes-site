export type Lens = 'outcomes' | 'delivery' | 'adoption' | 'tech'
export type State = 'measured' | 'nodata' | 'notstarted' | 'nooutcome'
export type Trend = 'up' | 'down' | 'flat'
export const LENSES: Lens[] = ['outcomes', 'delivery', 'adoption', 'tech']

export interface Config { windowWeeks: number }
export interface Outcome { id: string; number: number; name: string; short: string; proxy: string; unit: string; sub: string; lowerIsBetter: boolean }
export interface Box { id: string; name: string; blurb: string; kind: string; x: number; y: number; w: number; h: number; cols: number; rows: number; blob?: string; products?: string[] }
export interface Headline { short: string; sub: string; long: string }
export interface Squad {
  id: string; name: string; short: string; clusterId: string | null; zone: string; outcomeId: string | null
  x: number; y: number; w: number; h: number
  state: Record<Lens, State>
  scores: Record<Lens, number | null>
  trends: Record<Lens, number[]>
  headline: Record<Lens, Headline>
  flow: { releaseEveryDays: number; leadTimeDays: number; leadTimeChangePct: number; throughputPerWeek: number; plannedFinishedPct: number }
  adoption: { sdd: number; emu: number; aiFluency: number; step: number; stepLabel: string; jiraTidiness: number }
  tech: { alerts: number; ciPassPct: number; prAgeDays: number; oldBugs: number }
  reason: string; suggestedAction: string
  tags: string[]; note: string | null
}
export interface Data {
  meta: { title: string; note: string; world: { w: number; h: number }; outcomeKey: { x: number; y: number; w: number; h: number }; tile: { w: number; h: number } }
  config: Config; outcomes: Outcome[]; clusters: Box[]; zones: Box[]; squads: Squad[]
}
export type Selection = { kind: 'squad'; id: string } | { kind: 'cluster'; id: string } | null
