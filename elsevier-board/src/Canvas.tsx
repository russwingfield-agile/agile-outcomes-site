import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { select } from 'd3-selection'
import 'd3-transition'
import { zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom'
import { easeCubicInOut } from 'd3-ease'
import type { Data, Lens, Selection, Squad, Box } from './types'
import { clusterStat, clusterLabel, scale, textOn, ariaSquad, explain, band } from './model'
import { Tile } from './Tile'
import { wrap } from './art'

export interface CanvasApi { fit(): void; zoomBy(f: number): void }
interface Props {
  data: Data; lens: Lens; outcomeFilter: string | null; selection: Selection; plan: Record<string, string>
  inset: { left: number; right: number; bottom: number }
  reduced: boolean; dark: boolean
  onSelect: (s: Selection) => void; onOutcome: (id: string | null) => void
}
const lodOf = (k: number): 0 | 1 | 2 => (k < 0.5 ? 0 : k < 1.5 ? 1 : 2)

export const Canvas = forwardRef<CanvasApi, Props>(function Canvas(p, ref) {
  const { data, lens, outcomeFilter, selection, plan, inset, reduced, dark } = p
  const wrapRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const gRef = useRef<SVGGElement>(null)
  const zRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null)
  const size = useRef({ w: 1200, h: 700 })
  const overview = useRef(true)
  const fitK = useRef(0.5)
  const [lod, setLod] = useState<0 | 1 | 2>(1)
  const [tip, setTip] = useState<{ id: string; x: number; y: number; below?: boolean } | null>(null)
  const W = data.meta.world.w, H = data.meta.world.h
  const byId = useMemo(() => Object.fromEntries(data.squads.map((s) => [s.id, s])), [data])
  const boxOf = useMemo(() => Object.fromEntries([...data.clusters, ...data.zones].map((b) => [b.id, b])), [data])
  const insetRef = useRef(inset); insetRef.current = inset
  const bottomPx = () => (insetRef.current.bottom <= 1 ? insetRef.current.bottom * size.current.h : insetRef.current.bottom)
  const reducedRef = useRef(reduced); reducedRef.current = reduced

  const goTo = useCallback((cx: number, cy: number, k: number, animate = true) => {
    const svg = select(svgRef.current!), z = zRef.current!
    const vw = size.current.w - insetRef.current.left - insetRef.current.right, vh = size.current.h - bottomPx()
    const t = zoomIdentity.translate(insetRef.current.left + vw / 2 - k * cx, vh / 2 - k * cy).scale(k)
    if (animate && !reducedRef.current) svg.transition().duration(750).ease(easeCubicInOut).call(z.transform, t)
    else svg.interrupt().call(z.transform, t)
  }, [])
  const focusRect = useCallback((x: number, y: number, w: number, h: number, kmax = 6, animate = true) => {
    const vw = size.current.w - insetRef.current.left - insetRef.current.right, vh = size.current.h - bottomPx()
    const k = Math.max(0.1, Math.min(vw / w, vh / h, kmax))
    goTo(x + w / 2, y + h / 2, k, animate)
  }, [goTo])
  const fit = useCallback((animate = true) => {
    overview.current = true
    const L = insetRef.current.left, vw = size.current.w - L - insetRef.current.right, vh = size.current.h - bottomPx()
    const k = Math.min(vw / (W + 16), vh / (H + 16))
    fitK.current = k
    zRef.current?.scaleExtent([Math.min(k, size.current.w / (W + 16)) * 0.8, 6])
    const t = zoomIdentity.translate(L + (vw - W * k) / 2, (vh - H * k) / 2).scale(k)
    const svg = select(svgRef.current!)
    if (animate && !reducedRef.current) svg.transition().duration(750).ease(easeCubicInOut).call(zRef.current!.transform, t)
    else svg.interrupt().call(zRef.current!.transform, t)
  }, [W, H])

  useImperativeHandle(ref, () => ({
    fit: () => fit(true),
    zoomBy: (f: number) => { overview.current = false; const svg = select(svgRef.current!); if (reducedRef.current) svg.call(zRef.current!.scaleBy, f); else svg.transition().duration(300).call(zRef.current!.scaleBy, f) },
  }), [fit])

  // d3-zoom, set up once
  useEffect(() => {
    const svg = select(svgRef.current!)
    const z = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.2, 6])
      .translateExtent([[-260, -200], [W + 260, H + 200]])
      .filter((e: Event) => {
        const ev = e as MouseEvent
        if (e.type === 'dblclick') return !(e.target as Element).closest('[data-zoomtarget]')
        return (!ev.ctrlKey || e.type === 'wheel') && !ev.button
      })
      .on('start', (e) => { if (e.sourceEvent) { overview.current = false; setTip(null) } })
      .on('zoom', (e) => {
        gRef.current!.setAttribute('transform', e.transform.toString())
        const l = lodOf(e.transform.k)
        setLod((o) => (o === l ? o : l))
      })
    svg.call(z); zRef.current = z
    const el = wrapRef.current!
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      size.current = { w: r.width, h: r.height }
      if (overview.current) fit(false)
    })
    ro.observe(el)
    return () => { ro.disconnect(); svg.on('.zoom', null) }
  }, [W, H, fit])

  // selection -> zoom
  const prevSel = useRef<string | null>('init')
  useEffect(() => {
    const key = selection ? selection.kind + ':' + selection.id : null
    if (prevSel.current === key) return
    const first = prevSel.current === 'init'
    prevSel.current = key
    if (!selection) { fit(!first); return }
    overview.current = false
    if (selection.kind === 'squad') {
      const s = byId[selection.id]; if (!s) return
      focusRect(s.x + s.w / 2 - 300, s.y + s.h / 2 - 170, 600, 340, 1.9)
    } else {
      const b = boxOf[selection.id]; if (b) focusRect(b.x - 30, b.y - 30, b.w + 60, b.h + 60, 2.2)
    }
  }, [selection, byId, boxOf, fit, focusRect])
  // panel opening/closing changes the visible area: re-centre the current target
  const lastInset = useRef(inset.left + ':' + inset.right + ':' + inset.bottom)
  useEffect(() => {
    const k = inset.left + ':' + inset.right + ':' + inset.bottom
    if (k === lastInset.current) return
    lastInset.current = k
    if (!selection) { if (overview.current) fit(true); return }
    if (selection.kind === 'squad') { const s = byId[selection.id]; if (s) focusRect(s.x + s.w / 2 - 300, s.y + s.h / 2 - 170, 600, 340, 1.9) }
    else { const b = boxOf[selection.id]; if (b) focusRect(b.x - 30, b.y - 30, b.w + 60, b.h + 60, 2.2) }
  }, [inset.left, inset.right, inset.bottom]) // eslint-disable-line

  // tooltip
  const showTip = useCallback((id: string | null, el: Element | null) => {
    if (!id || !el) { setTip(null); return }
    const a = el.getBoundingClientRect(), w = wrapRef.current!.getBoundingClientRect()
    setTip({ id, x: Math.max(180, Math.min(w.width - 180, a.left + a.width / 2 - w.left)), y: a.top - w.top < 190 ? a.bottom - w.top : a.top - w.top, below: a.top - w.top < 190 })
  }, [])

  // keyboard: arrows between neighbours, +/- zoom; keep focus in view
  const onKeyDown = (e: React.KeyboardEvent) => {
    const t = (e.target as Element).closest('[data-sq]') as SVGElement | null
    const hd = (e.target as Element).closest('[data-cl]')
    if (hd && (e.key === 'ArrowDown' || e.key === 'ArrowRight')) { e.preventDefault(); const f = data.squads.find((q) => q.clusterId === hd.getAttribute('data-cl')); if (f) document.getElementById('sq-' + f.id)?.focus(); return }
    if (t && e.key.startsWith('Arrow')) {
      e.preventDefault()
      const cur = byId[t.getAttribute('data-sq')!]
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]!
      let best: Squad | null = null, bs = Infinity
      for (const o of data.squads) {
        if (o.id === cur.id) continue
        const dx = o.x - cur.x, dy = o.y - cur.y
        const along = dx * dir[0] + dy * dir[1], across = Math.abs(dx * dir[1] - dy * dir[0])
        if (along <= 8 || across > along * 1.2 + 60) continue
        const sc = along + across * 2.2
        if (sc < bs) { bs = sc; best = o }
      }
      if (best) document.getElementById('sq-' + best.id)?.focus()
    } else if (e.key === '+' || e.key === '=') { e.preventDefault(); (ref as any)?.current?.zoomBy(1.4) }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); (ref as any)?.current?.zoomBy(1 / 1.4) }
  }
  const onFocusCapture = (e: React.FocusEvent) => {
    const el = e.target as Element
    if (!el.matches?.('[data-zoomtarget]') || !el.matches(':focus-visible')) return
    const a = el.getBoundingClientRect(), w = wrapRef.current!.getBoundingClientRect()
    const m = 40, leftEdge = w.left + insetRef.current.left, rightEdge = w.right - insetRef.current.right, bottomEdge = w.bottom - bottomPx()
    let dx = 0, dy = 0
    if (a.left < leftEdge + m) dx = leftEdge + m - a.left
    else if (a.right > rightEdge - m) dx = rightEdge - m - a.right
    if (a.top < w.top + m) dy = w.top + m - a.top
    else if (a.bottom > bottomEdge - m) dy = bottomEdge - m - a.bottom
    if (dx || dy) { overview.current = false; select(svgRef.current!).interrupt().call(zRef.current!.translateBy, dx / (gScale()), dy / gScale()) }
  }
  const gScale = () => { const m = gRef.current!.getAttribute('transform')?.match(/scale\(([\d.]+)\)/); return m ? parseFloat(m[1]) : 1 }

  const selSquad = selection?.kind === 'squad' ? byId[selection.id] : null
  const squadsIn = (id: string) => data.squads.filter((s) => s.clusterId === id)
  const onSelectSquad = useCallback((id: string) => p.onSelect({ kind: 'squad', id }), [p.onSelect]) // eslint-disable-line
  const noop = useCallback(() => {}, [])

  const ink = dark ? '#ecebe5' : '#25231f'
  const canvasBg = dark ? '#1b1d21' : '#faf8f3'
  const tip_s = tip ? byId[tip.id] : null

  return (
    <div ref={wrapRef} className="canvas-wrap" onKeyDown={onKeyDown} onFocusCapture={onFocusCapture}>
      <svg ref={svgRef} className="canvas" role="group" aria-label="Squad board. Tab moves through clusters and squads; arrow keys move between neighbouring squads; Enter opens a squad; Escape zooms out." onDoubleClick={() => {}}>
        <defs>
          <pattern id="p-grid" width="40" height="40" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.3" fill="var(--grid)" /></pattern>
        </defs>
        <g ref={gRef}>
          <rect x={-2000} y={-2000} width={W + 4000} height={H + 4000} fill="url(#p-grid)" onClick={() => selection && p.onSelect(null)} />
          {/* lower layer: blobs and boxes */}
          {data.clusters.map((c) => <ClusterBlob key={c.id} box={c} squads={squadsIn(c.id)} lens={lens} data={data} dark={dark} canvasBg={canvasBg} />)}
          {data.zones.map((z) => <ZoneShape key={z.id} box={z} ink={ink} />)}
          {/* clusters, zones and their tiles, in tab order: header then its squads */}
          {[...data.clusters, ...data.zones].map((b) => {
            const members = data.squads.filter((s) => (b.kind === 'cluster' ? s.clusterId === b.id : s.zone === b.id))
            return (
              <g key={b.id} role="group" aria-label={b.name + (b.kind === 'cluster' ? ' squads' : ' squads')}>
                {b.kind === 'cluster' && <ClusterHead box={b} squads={members} lens={lens} data={data} ink={ink} selected={selection?.kind === 'cluster' && selection.id === b.id} onSelect={() => p.onSelect({ kind: 'cluster', id: b.id })} />}
                {members.map((s) => {
                  const dim = !!outcomeFilter && s.outcomeId !== outcomeFilter
                  return <Tile key={s.id} s={s} lens={lens} lod={lod} dark={dark} dim={dim} reduced={reduced}
                    selected={selSquad?.id === s.id} aria={ariaSquad(s) + (s.id in plan ? ', in the baseline plan' : '')} planned={s.id in plan}
                    onSelect={onSelectSquad} onTip={(id, el, via) => (via === 'pointer' || id ? showTip(id, el) : showTip(null, null))} />
                })}
              </g>
            )
          })}
          <OutcomeKey data={data} dark={dark} active={outcomeFilter} onPick={p.onOutcome} />
        </g>
      </svg>
      {tip && tip_s && <Tooltip below={!!tip.below} s={tip_s} x={tip.x} y={tip.y} lens={lens} />}
    </div>
  )
})

// ---------------------------------------------------------------- pieces
function clusterLook(box: Box, squads: Squad[], lens: Lens, data: Data, dark: boolean, canvasBg: string) {
  const st = clusterStat(squads, lens)
  const shade = st.score === null ? (dark ? '#3a3d43' : '#dedcd5') : scale(st.score)
  return { st, shade, tint: mix(shade, canvasBg, dark ? 0.82 : 0.86), chipInk: st.score === null ? (dark ? '#ecebe5' : '#25231f') : textOn(shade) }
}
// lower layer: the blob, the shade edge, the score chip and the deepest-red count
function ClusterBlob({ box, squads, lens, data, dark, canvasBg }: { box: Box; squads: Squad[]; lens: Lens; data: Data; dark: boolean; canvasBg: string }) {
  const { st, shade, tint, chipInk } = clusterLook(box, squads, lens, data, dark, canvasBg)
  const label = clusterLabel(squads, lens) ?? '', long = lens === 'adoption' || lens === 'tech', small = box.w < 400, cw = long ? Math.round(label.length * (small ? 7 : 8.2) + (small ? 18 : 22)) : 70
  return (
    <g pointerEvents="none">
      <path d={box.blob} fill={tint} stroke={dark ? '#ecebe5' : '#47443c'} strokeWidth={8.5} strokeLinejoin="round" />
      <path d={box.blob} fill="none" stroke={shade} strokeWidth={6.5} strokeLinejoin="round" style={{ transition: 'stroke 0.45s' }} />
      {st.score !== null && (
        <g transform={`translate(${box.x + box.w - (small ? 10 : 18) - cw},${box.y + 12})`}>
          <rect width={cw} height={36} rx={9} fill={shade} stroke={dark ? '#ecebe5' : '#47443c'} strokeWidth={2} />
          <text x={cw / 2} y={25} textAnchor="middle" fontSize={long ? (small ? 13 : 15) : 22} fontWeight={800} fill={chipInk}>{label}</text>
        </g>
      )}
    </g>
  )
}
// upper layer: the focusable header
function ClusterHead({ box, squads, lens, data, ink, selected, onSelect }: { box: Box; squads: Squad[]; lens: Lens; data: Data; ink: string; selected: boolean; onSelect: () => void }) {
  const st = clusterStat(squads, lens)
  const label = `${box.name} cluster, ${squads.length} squads, ${st.measured} of ${squads.length} measured${st.score !== null ? `, average ${band(st.score).plain}` : ''}. Enter to zoom in.`
  const hw = Math.min(box.w - 120, 560)
  return (
    <g id={'cl-' + box.id} data-zoomtarget="cluster" data-cl={box.id} tabIndex={0} role="button" aria-label={label} className={'cluster-head' + (selected ? ' selected' : '')}
      onClick={onSelect} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect() } }}>
      <rect x={box.x + 8} y={box.y + 6} width={hw} height={46} rx={10} fill="transparent" />
      <text x={box.x + 26} y={box.y + 31} fontSize={22} fontWeight={800} fill={ink}>{box.name}</text>
      <text x={box.x + 26} y={box.y + 49} fontSize={14} fill={ink} opacity={0.88}>{squads.length} squads</text>
      <rect className="focus-ring-outer" x={box.x + 10} y={box.y + 8} width={hw} height={44} rx={10} fill="none" />
      <rect className="focus-ring-inner" x={box.x + 12} y={box.y + 10} width={hw - 4} height={40} rx={8} fill="none" />
    </g>
  )
}
function mix(a: string, b: string, t: number) {
  const h = (x: string) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16))
  const A = h(a), B = h(b); return '#' + A.map((v, i) => Math.round(v * (1 - t) + B[i] * t).toString(16).padStart(2, '0')).join('')
}

function OutcomeKey({ data, dark, active, onPick }: { data: Data; dark: boolean; active: string | null; onPick: (id: string | null) => void }) {
  const r = data.meta.outcomeKey
  const ink = dark ? '#ecebe5' : '#1f2328'
  const gap = 12, n = data.outcomes.length, cw = (r.w - gap * (n - 1)) / n
  return (
    <g role="group" aria-label="The five outcomes. Choose one to highlight its squads.">
      {data.outcomes.map((o, i) => {
        const sq = data.squads.filter((s) => s.outcomeId === o.id)
        const st = clusterStat(sq, 'outcomes')
        const x = r.x + i * (cw + gap), y = r.y
        const col = st.score === null ? '#dedcd5' : scale(st.score)
        const on = active === o.id
        const card = dark ? '#262a30' : '#ffffff'
        return (
          <g key={o.id} id={'oc-' + o.id} tabIndex={0} role="button" aria-pressed={on} data-zoomtarget="outcome" className={'okey' + (on ? ' on' : '')}
            aria-label={`Outcome ${o.number}: ${o.name}. ${sq.length} squads, on average ${st.score ?? 'no'}% of finished work linked to it. ${on ? 'Selected; press to clear.' : 'Press to highlight its squads.'}`}
            onClick={() => onPick(on ? null : o.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(on ? null : o.id) } }}>
            <rect className="okey-bg" x={x} y={y} width={cw} height={r.h} rx={12} fill={card} stroke={on ? ink : dark ? '#4a4e56' : '#d6d2c6'} strokeWidth={on ? 3 : 1.2} />
            <text x={x + 18} y={y + 31} fontSize={13} fontWeight={800} fill={ink} opacity={0.65} letterSpacing={0.8}>OUTCOME {o.number}</text>
            {wrap(o.name, Math.floor((cw - 120) / 9.4), 2).map((l, li) => <text key={li} x={x + 18} y={y + 55 + li * 20} fontSize={17} fontWeight={750} fill={ink}>{l}</text>)}
            <text x={x + 18} y={r.h + y - 14} fontSize={13} fill={ink} opacity={0.75}>{sq.length} squads · avg share of finished work on it</text>
            <g transform={`translate(${x + cw - 92},${y + 14})`}>
              <rect width={76} height={46} rx={10} fill={col} stroke={dark ? '#ecebe5' : '#1f2328'} strokeWidth={1.4} />
              <text x={38} y={32} textAnchor="middle" fontSize={24} fontWeight={800} fill={st.score === null ? ink : textOn(col)}>{st.score ?? '–'}<tspan fontSize={14} dx={1}>{st.score === null ? '' : '%'}</tspan></text>
            </g>
            <rect className="focus-ring-outer" x={x - 4} y={y - 4} width={cw + 8} height={r.h + 8} rx={15} fill="none" />
            <rect className="focus-ring-inner" x={x - 1} y={y - 1} width={cw + 2} height={r.h + 2} rx={13} fill="none" />
          </g>
        )
      })}
    </g>
  )
}

function ZoneShape({ box, ink }: { box: Box; ink: string }) {
  if (box.id === 'corner') return (
    <g>
      <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={22} fill="#fff6d6" stroke="#8a6d00" strokeWidth={1.6} />
      <rect x={box.x} y={box.y + 14} width={5} height={36} rx={2.5} fill="#8a6d00" />
      <text x={box.x + 22} y={box.y + 31} fontSize={21} fontWeight={800} fill="#2b2400">{box.name}</text>
      <text x={box.x + 22} y={box.y + 49} fontSize={14} fill="#2b2400">Not a fault: a gap to fill</text>
    </g>
  )
  return (
    <g>
      <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={26} fill="none" stroke={ink} strokeWidth={2.2} strokeDasharray="10 8" opacity={0.85} />
      <text x={box.x + 20} y={box.y + 30} fontSize={21} fontWeight={800} fill={ink}>{box.name}</text>
      <text x={box.x + 20} y={box.y + 47} fontSize={13.5} fill={ink} opacity={0.88}>Platform and shared services</text>
    </g>
  )
}

function Tooltip({ s, x, y, lens, below }: { below: boolean; s: Squad; x: number; y: number; lens: Lens }) {
  const h = s.headline[lens]
  return (
    <div className={"tooltip" + (below ? " below" : "")} aria-hidden="true" style={{ left: x, top: y }}>
      <strong>{s.name}</strong>
      {s.state[lens] === 'measured' && h.long && <div className="tt-head">{h.long}</div>}
      <div>{explain(s, lens)}</div>
      <div className="tt-hint">Click to open this squad</div>
    </div>
  )
}
