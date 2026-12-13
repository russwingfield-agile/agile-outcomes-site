import { memo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { Lens, Squad, Config } from './types'
import { scale, textOn, scoreOf, stateOf, trendOf, flagsOf, FLAG_SHORT } from './model'
import { Glyph, wrap } from './art'

export interface Theme { dark: boolean }
const GREY = {
  light: { nodata: '#dedcd5', notstarted: '#f6f4ee', nooutcome: '#faf8f3', ink: '#25231f' },
  dark: { nodata: '#3a3d43', notstarted: '#2a2d32', nooutcome: '#1b1d21', ink: '#ecebe5' },
}

export function tileLook(s: Squad, lens: Lens, cfg: Config, dark: boolean) {
  const st = stateOf(s, lens), sc = scoreOf(s, lens), g = dark ? GREY.dark : GREY.light
  const fill = st === 'measured' ? scale(sc!) : g[st === 'nodata' ? 'nodata' : st === 'notstarted' ? 'notstarted' : 'nooutcome']
  const pattern = st === 'nodata' ? 'hatch' : st === 'notstarted' ? 'dots' : st === 'measured' && sc! < cfg.stripesBelow ? 'stripes' : null
  // stripes darken the tile by up to 30%, so pick the text colour against the darkened shade
  const dark30 = (h: string) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.7).toString(16).padStart(2, '0')).join('')
  const ink = st === 'measured' ? textOn(pattern === 'stripes' ? dark30(fill) : fill) : g.ink
  return { st, sc, fill, ink, pattern }
}

function Mini({ s, ink }: { s: Squad; ink: string }) {
  // frequency (right = more often) by lead time (up = faster); third marker = change failure rate
  const fx = 1 - Math.log(Math.max(1.5, s.flow.releaseEveryDays) / 1.5) / Math.log(14)
  const fy = Math.log(Math.max(3, s.flow.leadTimeDays) / 3) / Math.log(15)
  const X = 4 + Math.max(0, Math.min(1, fx)) * 28, Y = 4 + Math.max(0, Math.min(1, fy)) * 20
  const high = s.flow.changeFailureRate >= 15
  return (
    <g transform="translate(106,50)" aria-hidden="true">
      <rect width={36} height={28} rx={3} fill="none" stroke={ink} strokeOpacity={0.55} strokeWidth={1.2} />
      <line x1={18} x2={18} y1={0} y2={28} stroke={ink} strokeOpacity={0.25} /><line x1={0} x2={36} y1={14} y2={14} stroke={ink} strokeOpacity={0.25} />
      <circle cx={X} cy={Y} r={4.2} fill={ink} />
      <path d="M30,2 L35,2 L35,7 Z" fill={high ? ink : 'none'} stroke={ink} strokeWidth={1.2} />
    </g>
  )
}

interface Props {
  s: Squad; lens: Lens; cfg: Config; lod: 0 | 1 | 2; dark: boolean; dim: boolean; selected: boolean
  flagged: boolean; reduced: boolean; aria: string; badge?: string
  onSelect: (id: string) => void; onZoom: (id: string) => void
  onTip: (id: string | null, el: Element | null, via: 'pointer' | 'focus') => void
}

export const Tile = memo(function Tile({ s, lens, cfg, lod, dark, dim, selected, flagged, reduced, aria, badge, onSelect, onZoom, onTip }: Props) {
  const { st, sc, fill, ink, pattern } = tileLook(s, lens, cfg, dark)
  const dur = reduced ? 0 : 0.45
  const h = s.headline[lens]
  const tr = trendOf(s.trends[lens])
  const glyph = st !== 'measured' ? st : tr ?? 'flat'
  const lines = wrap(s.short, 14, 3)
  const text = st === 'measured' ? h.short : st === 'nodata' ? 'No data' : st === 'notstarted' ? 'Not started' : 'No outcome'
  const hs = lens === 'delivery' && st === 'measured' ? 19 : lens === 'adoption' || st !== 'measured' ? 17 : 24
  const om = s.outcomeMeasure
  const flag = flagged ? flagsOf(s, cfg)[0] : null
  const stroke = dark ? '#d9d6cc' : '#47443c'
  return (
    <g
      id={'sq-' + s.id} className={'tile' + (dim ? ' dim' : '') + (selected ? ' selected' : '')} data-zoomtarget="squad" data-sq={s.id}
      transform={`translate(${s.x},${s.y})`} tabIndex={0} role="button" aria-label={aria}
      onClick={() => onSelect(s.id)} onDoubleClick={() => onZoom(s.id)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(s.id) } }}
      onPointerEnter={(e) => e.pointerType === 'mouse' && onTip(s.id, e.currentTarget, 'pointer')} onPointerLeave={() => onTip(null, null, 'pointer')}
      onFocus={(e) => e.currentTarget.matches(':focus-visible') && onTip(s.id, e.currentTarget, 'focus')} onBlur={() => onTip(null, null, 'focus')}
    >
      <motion.rect width={s.w} height={s.h} rx={8} initial={false} animate={{ fill }} transition={{ duration: dur }} />
      <AnimatePresence initial={false}>
        {pattern && (
          <motion.rect key={pattern} width={s.w} height={s.h} rx={8} fill={`url(#p-${pattern})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: dur }} pointerEvents="none" />
        )}
      </AnimatePresence>
      <rect className="tile-edge" width={s.w} height={s.h} rx={8} fill="none" stroke={stroke} strokeWidth={st === 'nooutcome' ? 1.5 : 1.6} strokeOpacity={st === 'nooutcome' ? 0.85 : 1} />
      <AnimatePresence initial={false}>
        <motion.g key={lens + st} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: dur }} fill={ink} {...(pattern === "hatch" || pattern === "dots" ? { stroke: fill, strokeWidth: 3.4, paintOrder: "stroke", strokeLinejoin: "round" as const } : {})} pointerEvents="none">
          {lod === 0 ? (
            <>
              <text x={s.w / 2} y={s.h / 2 + 8} textAnchor="middle" fontSize={st === 'measured' && lens !== 'adoption' ? 30 : 20} fontWeight={800}>{text}</text>
              <g transform="translate(135,16)"><Glyph kind={glyph} color={ink} /></g>
            </>
          ) : (
            <>
              {lines.map((l, i) => <text key={i} x={10} y={19 + i * 15} fontSize={14} fontWeight={650}>{l}</text>)}
              <g transform="translate(136,17)"><Glyph kind={glyph} color={ink} /></g>
              <text x={10} y={lod === 2 && st === 'measured' ? 71 : 77} fontSize={hs} fontWeight={800} letterSpacing={-0.2}>{lens === 'overall' && st === 'measured' ? <>{text.split(' ')[0]}<tspan fontSize={14} fontWeight={700} dx={3}>{text.split(' ').slice(1).join(' ')}</tspan></> : text}</text>
              {lod === 2 && st === 'measured' && <text x={10} y={s.h - 3} fontSize={10.5} opacity={0.92}>{h.sub}</text>}
              {lens === 'delivery' && st === 'measured' && (
                <>
                  <Mini s={s} ink={ink} />
                  {om && <g transform="translate(137,37)"><text x={-3} y={0} fontSize={10.5} fontWeight={800} textAnchor="end" dominantBaseline="central">O</text><g transform="translate(6,0) scale(0.62)"><Glyph kind={om.movement} color={ink} /></g></g>}
                </>
              )}
              {lens !== 'delivery' && badge && st !== 'nooutcome' && (
                <g transform="translate(134,64)"><circle r={10.5} fill="none" stroke={ink} strokeWidth={1.6} /><text textAnchor="middle" dominantBaseline="central" fontSize={12.5} fontWeight={800}>{badge}</text></g>
              )}
            </>
          )}
        </motion.g>
      </AnimatePresence>
      {flagged && <rect width={s.w + 8} height={s.h + 8} x={-4} y={-4} rx={12} fill="none" stroke="#111" strokeWidth={2.6} strokeDasharray="7 4" className="flag-ring" pointerEvents="none" />}
      <rect className="focus-ring-outer" x={-5} y={-5} width={s.w + 10} height={s.h + 10} rx={13} fill="none" pointerEvents="none" />
      <rect className="focus-ring-inner" x={-2} y={-2} width={s.w + 4} height={s.h + 4} rx={11} fill="none" pointerEvents="none" />
      {selected && <rect x={-6} y={-6} width={s.w + 12} height={s.h + 12} rx={14} fill="none" className="sel-ring" pointerEvents="none" />}
      {flag && (
        <g className="sticker" transform="translate(6,-20)" pointerEvents="none">
          <rect width={FLAG_SHORT[flag.kind].length * 6.4 + 14} height={17} rx={3} fill="#ffe27a" stroke="#6b5a00" strokeWidth={1.2} transform="rotate(-1.5)" />
          <text x={7} y={12.5} fontSize={11.5} fontWeight={800} fill="#2b2400">{FLAG_SHORT[flag.kind]}</text>
        </g>
      )}
    </g>
  )
})
