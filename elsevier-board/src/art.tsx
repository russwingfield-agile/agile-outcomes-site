import type { Trend, State } from './types'

// small deterministic wobble so connectors look hand-drawn but never jump between renders
export function hash(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0) / 4294967295 }

export function wobbleLine(x1: number, y1: number, x2: number, y2: number, seed: string, amp = 7): string {
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1
  const nx = -dy / L, ny = dx / L
  const a = (hash(seed) - 0.5) * 2 * amp, b = (hash(seed + 'b') - 0.5) * 2 * amp
  return `M${x1.toFixed(1)},${y1.toFixed(1)} C${(x1 + dx * 0.3 + nx * a).toFixed(1)},${(y1 + dy * 0.3 + ny * a).toFixed(1)} ${(x1 + dx * 0.7 + nx * b).toFixed(1)},${(y1 + dy * 0.7 + ny * b).toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`
}
export function threadPath(pts: [number, number][], seed: string): string {
  if (pts.length < 2) return ''
  const j = pts.map(([x, y], i) => [x + (hash(seed + i) - 0.5) * 10, y + (hash(seed + 'y' + i) - 0.5) * 10] as [number, number])
  let d = `M${j[0][0].toFixed(1)},${j[0][1].toFixed(1)}`
  for (let i = 0; i < j.length - 1; i++) {
    const p0 = j[Math.max(0, i - 1)], p1 = j[i], p2 = j[i + 1], p3 = j[Math.min(j.length - 1, i + 2)]
    d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`
  }
  return d
}

// trend / state glyph centred on (0,0), about 14 units wide
export function Glyph({ kind, color, size = 1 }: { kind: Trend | State | 'none'; color: string; size?: number }) {
  const t = `scale(${size})`
  if (kind === 'up') return <polygon transform={t} points="0,-7 7.5,6 -7.5,6" fill={color} />
  if (kind === 'down') return <polygon transform={t} points="0,7 7.5,-6 -7.5,-6" fill={color} />
  if (kind === 'flat') return <rect transform={t} x={-7.5} y={-2.8} width={15} height={5.6} rx={2.5} fill={color} />
  if (kind === 'nodata') return <text transform={t} textAnchor="middle" dominantBaseline="central" fontSize="17" fontWeight="800" fill={color}>?</text>
  if (kind === 'notstarted') return <circle transform={t} r={5.5} fill="none" stroke={color} strokeWidth={2.4} strokeDasharray="2.2 2.2" />
  if (kind === 'nooutcome') return <rect transform={t} x={-7} y={-1.6} width={14} height={3.2} fill={color} />
  return null
}

export function wrap(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.replace(/ and /g, ' & ').split(' ')
  let lines: string[] = [], cur = ''
  for (const w of words) {
    const t = (cur ? cur + ' ' : '') + w
    if (t.length <= maxChars) cur = t
    else { if (cur) lines.push(cur); cur = w }
  }
  if (cur) lines.push(cur)
  if (lines.length > maxLines) { lines = lines.slice(0, maxLines); const l = lines[maxLines - 1]; lines[maxLines - 1] = l.slice(0, Math.max(1, maxChars - 1)).trimEnd() + '…' }
  return lines
}

export function Sparkline({ values, w = 120, h = 34, color, label }: { values: number[]; w?: number; h?: number; color: string; label: string }) {
  if (values.length < 2) return <svg width={w} height={h} role="img" aria-label={`${label}: no trend yet`}><line x1={2} x2={w - 2} y1={h / 2} y2={h / 2} stroke={color} strokeDasharray="3 4" opacity={0.6} /></svg>
  const lo = Math.min(...values, 0), hi = Math.max(...values, 100)
  const x = (i: number) => 4 + (i * (w - 8)) / (values.length - 1)
  const y = (v: number) => h - 4 - ((v - lo) / (hi - lo || 1)) * (h - 8)
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  return (
    <svg width={w} height={h} role="img" aria-label={`${label}: ${values.join(', ')} over six weeks`}>
      <line x1={2} x2={w - 2} y1={y(50)} y2={y(50)} stroke="currentColor" opacity={0.25} strokeDasharray="2 3" />
      <path d={d} fill="none" stroke={color} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={3.6} fill={color} />
    </svg>
  )
}
