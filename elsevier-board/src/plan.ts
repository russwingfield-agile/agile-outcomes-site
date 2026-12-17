import type { Data, Squad } from './types'

export const PLAN_KEY = 'elsevier-board-plan-v1'
export const readPlan = (): Record<string, string> => {
  try { const v = JSON.parse(localStorage.getItem(PLAN_KEY) ?? '{}'); return v && typeof v === 'object' ? v : {} } catch { return {} }
}

// the numbers that make up the baseline: everything the board derives for a squad from Jira and GitHub
const BASELINE_FIELDS = ['state', 'scores', 'trends', 'headline', 'flow', 'adoption', 'tech', 'reason', 'suggestedAction'] as const

export function buildPlanFile(data: Data, plan: Record<string, string>) {
  const byId = Object.fromEntries(data.squads.map((s) => [s.id, s]))
  return {
    kind: 'elsevier-board-baseline-plan',
    version: 1,
    savedAt: new Date().toISOString(),
    note: 'Illustrative. Open this file on the board to restore the baseline numbers and the plan.',
    plan: Object.entries(plan).filter(([id]) => byId[id]).map(([id, note]) => ({ squadId: id, squad: byId[id].name, note, suggestedAction: byId[id].suggestedAction })),
    baseline: data.squads.map((s) => Object.fromEntries([['id', s.id], ...BASELINE_FIELDS.map((k) => [k, s[k]])])),
  }
}

export function parsePlanFile(raw: unknown, data: Data): { data: Data; plan: Record<string, string>; savedAt: string } {
  const f = raw as { kind?: string; version?: number; savedAt?: string; plan?: { squadId: string; note?: string }[]; baseline?: (Partial<Squad> & { id: string })[] }
  if (!f || f.kind !== 'elsevier-board-baseline-plan' || f.version !== 1 || !Array.isArray(f.plan) || !Array.isArray(f.baseline)) throw new Error('not a baseline plan file')
  const base = new Map(f.baseline.map((b) => [b.id, b]))
  const squads = data.squads.map((s) => {
    const b = base.get(s.id)
    return b ? ({ ...s, ...Object.fromEntries(BASELINE_FIELDS.filter((k) => b[k] !== undefined).map((k) => [k, b[k]])) } as Squad) : s
  })
  const ids = new Set(squads.map((s) => s.id))
  const plan = Object.fromEntries(f.plan.filter((p) => ids.has(p.squadId)).map((p) => [p.squadId, String(p.note ?? '')]))
  return { data: { ...data, squads }, plan, savedAt: (f.savedAt ?? '').slice(0, 10) || 'earlier' }
}

export function downloadJson(obj: unknown, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
