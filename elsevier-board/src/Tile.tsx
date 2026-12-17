import { memo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { Lens, Squad } from './types'
import { scale, textOn, scoreOf, stateOf, trendOf } from './model'
import { Glyph, wrap } from './art'

const GREY = {
  light: { nodata: '#dedcd5', notstarted: '#f6f4ee', nooutcome: '#faf8f3', ink: '#25231f' },
  dark: { nodata: '#3a3d43', notstarted: '#2a2d32', nooutcome: '#1b1d21', ink: '#ecebe5' },
}

export function tileLook(s: Squad, lens: Lens, dark: boolean) {
  const st = stateOf(s, lens), sc = scoreOf(s, lens), g = dark ? GREY.dark : GREY.light
  const fill = st === 'measured' ? scale(sc!) : g[st]
  const ink = st === 'measured' ? textOn(fill) : g.ink
  return { st, sc, fill, ink, pattern: st === 'nodata' ? 'hatch' : st === 'notstarted' ? 'dots' : null }
}

interface Props {
  s: Squad; lens: Lens; lod: 0 | 1 | 2; dark: boolean; dim: boolean; selected: boolean
  reduced: boolean; aria: string; planned: boolean
  onSelect: (id: string) => void
  onTip: (id: string | null, el: Element | null, via: 'pointer' | 'focus') => void
}

export const Tile = memo(function Tile({ s, lens, lod, dark, dim, selected, reduced, aria, planned, onSelect, onTip }: Props) {
  const { st, fill, ink, pattern } = tileLook(s, lens, dark)
  const dur = reduced ? 0 : 0.45
  const h = s.headline[lens]
  const tr = trendOf(s.trends[lens])
  const lines = wrap(s.short, 14, 3)
  const text = st === 'measured' ? h.short : st === 'nodata' ? 'No data' : st === 'notstarted' ? 'Not started' : 'No outcome'
  const big = st === 'measured' && lens !== 'adoption' ? 26 : 17
  const stroke = dark ? '#d9d6cc' : '#47443c'
  const arrow = st === 'measured' && (tr === 'up' || tr === 'down') ? tr : null
  return (
    <g
      id={'sq-' + s.id} className={'tile' + (dim ? ' dim' : '') + (selected ? ' selected' : '')} data-zoomtarget="squad" data-sq={s.id}
      transform={`translate(${s.x},${s.y})`} tabIndex={0} role="button" aria-label={aria}
      onClick={() => onSelect(s.id)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(s.id) } }}
      onPointerEnter={(e) => e.pointerType === 'mouse' && onTip(s.id, e.currentTarget, 'pointer')} onPointerLeave={() => onTip(null, null, 'pointer')}
      onFocus={(e) => e.currentTarget.matches(':focus-visible') && onTip(s.id, e.currentTarget, 'focus')} onBlur={() => onTip(null, null, 'focus')}
    >
      <motion.rect width={s.w} height={s.h} rx={8} initial={false} animate={{ fill }} transition={{ duration: dur }} />
      <AnimatePresence initial={false}>
        {pattern && <motion.rect key={pattern} width={s.w} height={s.h} rx={8} fill={`url(#p-${pattern})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: dur }} pointerEvents="none" />}
      </AnimatePresence>
      <rect className="tile-edge" width={s.w} height={s.h} rx={8} fill="none" stroke={stroke} strokeWidth={1.6} strokeOpacity={st === 'nooutcome' ? 0.85 : 1} />
      <AnimatePresence initial={false}>
        <motion.g key={lens + st} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: dur }} fill={ink} {...(pattern ? { stroke: fill, strokeWidth: 3.4, paintOrder: 'stroke', strokeLinejoin: 'round' as const } : {})} pointerEvents="none">
          {lod === 0 ? (
            <text x={s.w / 2} y={s.h / 2 + 9} textAnchor="middle" fontSize={st === 'measured' && lens !== 'adoption' && lens !== 'tech' ? 32 : lens === 'tech' && st === 'measured' ? 24 : 20} fontWeight={800}>{text}</text>
          ) : (
            <>
              {lines.map((l, i) => <text key={i} x={10} y={19 + i * 15} fontSize={14} fontWeight={650}>{l}</text>)}
              {arrow && <g transform="translate(136,17)"><Glyph kind={arrow} color={ink} /></g>}
              <text x={10} y={lod === 2 && st === 'measured' ? 71 : 77} fontSize={big} fontWeight={800} letterSpacing={-0.2}>{lens === 'tech' && st === 'measured' ? <>{text.split(' ')[0]}<tspan fontSize={14} fontWeight={700} dx={4}>{text.split(' ')[1]}</tspan></> : text}</text>
              {lod === 2 && st === 'measured' && <text x={10} y={s.h - 3} fontSize={10.5} opacity={0.92}>{h.sub}</text>}
            </>
          )}
        </motion.g>
      </AnimatePresence>
      <rect className="focus-ring-outer" x={-5} y={-5} width={s.w + 10} height={s.h + 10} rx={13} fill="none" pointerEvents="none" />
      <rect className="focus-ring-inner" x={-2} y={-2} width={s.w + 4} height={s.h + 4} rx={11} fill="none" pointerEvents="none" />
      {planned && <g transform={`translate(${s.w - 4},${s.h - 4})`} pointerEvents="none"><circle r={10} fill="#111" stroke="#fff" strokeWidth={2} /><path d="M-4.5,0.5 L-1.5,3.5 L4.5,-3" fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" /></g>}
      {selected && <rect x={-6} y={-6} width={s.w + 12} height={s.h + 12} rx={14} fill="none" className="sel-ring" pointerEvents="none" />}
    </g>
  )
})
