import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { select } from 'd3-selection'
import 'd3-transition'
import { zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom'
import { easeCubicInOut } from 'd3-ease'
import type { Data, Lens, Selection, Squad, Box } from './types'
import { clusterStat, scale, textOn, scoreOf, trendOf, flagsOf, ariaSquad, explain, band, trendWord } from './model'
import { Tile } from './Tile'
import { Glyph, threadPath, wobbleLine, wrap } from './art'

export interface CanvasApi { fit(): void; zoomBy(f: number): void }
interface Props {
  data: Data; lens: Lens; disagree: boolean; outcomeFilter: string | null; selection: Selection
  showInitiatives: boolean; activeInitiative: string | null; inset: { left: number; right: number; bottom: number }
  reduced: boolean; dark: boolean
  onSelect: (s: Selection) => void; onOutcome: (id: string | null) => void
}
const INITIATIVE_INK = ['#1f1f1f', '#7a4b00', '#5b2a86', '#0b5d4f']
const lodOf = (k: number): 0 | 1 | 2 => (k < 0.5 ? 0 : k < 1.5 ? 1 : 2)

export const Canvas = forwardRef<CanvasApi, Props>(function Canvas(p, ref) {
  const { data, lens, disagree, outcomeFilter, selection, showInitiatives, activeInitiative, inset, reduced, dark } = p
  const wrapRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const gRef = useRef<SVGGElement>(null)
  const zRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null)
  const size = useRef({ w: 1200, h: 700 })
  const overview = useRef(true)
  const fitK = useRef(0.5)
  const [lod, setLod] = useState<0 | 1 | 2>(1)
  const [tip, setTip] = useState<{ id: string; x: number; y: number; below?: boolean } | null>(null)
  const cfg = data.config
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
  const related = useMemo(() => {
    if (!selSquad) return null
    const set = new Set<string>([selSquad.id])
    selSquad.dependsOn.forEach((d) => set.add(d.squadId))
    data.squads.forEach((s) => s.dependsOn.forEach((d) => d.squadId === selSquad.id && set.add(s.id)))
    return set
  }, [selSquad, data])

  const outcomeNum = useMemo(() => Object.fromEntries(data.outcomes.map((o) => [o.id, String(o.number)])), [data])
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
          <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 Z" fill={ink} /></marker>
        </defs>
        <g ref={gRef}>
          <rect x={-2000} y={-2000} width={W + 4000} height={H + 4000} fill="url(#p-grid)" onClick={() => selection && p.onSelect(null)} />
          {/* lower layer: blobs and boxes */}
          {data.clusters.map((c) => <ClusterBlob key={c.id} box={c} squads={squadsIn(c.id)} lens={lens} data={data} dark={dark} canvasBg={canvasBg} />)}
          {data.zones.map((z) => <ZoneShape key={z.id} box={z} ink={ink} />)}
          {/* initiative threads: under the tiles */}
          {showInitiatives && data.initiatives.map((ini, n) => {
            const pts = ini.squads.map((id) => byId[id]).filter(Boolean).map((s) => [s.x + s.w / 2, s.y + s.h / 2] as [number, number])
            const dim = activeInitiative && activeInitiative !== ini.id
            const col = INITIATIVE_INK[n % 4]
            return <g key={ini.id} opacity={dim ? 0.15 : 1} pointerEvents="none">
              <path d={threadPath(pts, ini.id)} fill="none" stroke={dark ? '#000' : '#fff'} strokeWidth={8} strokeLinecap="round" opacity={0.85} vectorEffect="non-scaling-stroke" />
              <path d={threadPath(pts, ini.id)} fill="none" stroke={dark ? '#f2eee0' : col} strokeWidth={4} strokeDasharray={ini.dash === '1 0' ? undefined : ini.dash} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </g>
          })}
          {/* clusters, zones and their tiles, in tab order: header then its squads */}
          {[...data.clusters, ...data.zones].map((b) => {
            const members = data.squads.filter((s) => (b.kind === 'cluster' ? s.clusterId === b.id : s.zone === b.id))
            return (
              <g key={b.id} role="group" aria-label={b.name + (b.kind === 'cluster' ? ' squads' : ' squads')}>
                {b.kind === 'cluster' && <ClusterHead box={b} squads={members} lens={lens} data={data} ink={ink} selected={selection?.kind === 'cluster' && selection.id === b.id} onSelect={() => p.onSelect({ kind: 'cluster', id: b.id })} />}
                {members.map((s) => {
                  const flagged = disagree && flagsOf(s, cfg).length > 0
                  const dim = (disagree && !flagged) || (!!outcomeFilter && s.outcomeId !== outcomeFilter) || (!!related && !related.has(s.id))
                  return <Tile key={s.id} s={s} lens={lens} cfg={cfg} lod={lod} dark={dark} dim={dim} flagged={flagged} reduced={reduced}
                    selected={selSquad?.id === s.id} aria={ariaSquad(s, cfg)} badge={s.outcomeId ? outcomeNum[s.outcomeId] : undefined}
                    onSelect={onSelectSquad} onZoom={onSelectSquad} onTip={(id, el, via) => (via === 'pointer' || id ? showTip(id, el) : showTip(null, null))} />
                })}
              </g>
            )
          })}
          <OutcomeKey data={data} lens={lens} dark={dark} active={outcomeFilter} onPick={p.onOutcome} />
          {/* initiative badges */}
          {showInitiatives && data.initiatives.map((ini, n) => ini.squads.map((id, i) => {
            const s = byId[id]; if (!s) return null
            const dim = activeInitiative && activeInitiative !== ini.id
            return <g key={ini.id + id} transform={`translate(${s.x - 2 + n * 0},${s.y + s.h - 6 - n * 0})`} opacity={dim ? 0.2 : 1} pointerEvents="none">
              <circle cx={n * 20 + 4} cy={0} r={9} fill={dark ? '#111' : '#fff'} stroke={dark ? '#f2eee0' : INITIATIVE_INK[n % 4]} strokeWidth={2.4} />
              <text x={n * 20 + 4} y={0} textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={800} fill={dark ? '#f2eee0' : INITIATIVE_INK[n % 4]}>{String.fromCharCode(65 + n)}</text>
            </g>
          }))}
          {/* dependency arrows for the selected squad */}
          {selSquad && <Deps s={selSquad} byId={byId} data={data} ink={ink} />}
        </g>
      </svg>
      {tip && tip_s && <Tooltip below={!!tip.below} s={tip_s} x={tip.x} y={tip.y} lens={lens} data={data} disagree={disagree} />}
    </div>
  )
})

// ---------------------------------------------------------------- pieces
function clusterLook(box: Box, squads: Squad[], lens: Lens, data: Data, dark: boolean, canvasBg: string) {
  const st = clusterStat(squads, lens, data.config)
  const shade = st.score === null ? (dark ? '#3a3d43' : '#dedcd5') : scale(st.score)
  return { st, shade, tint: mix(shade, canvasBg, dark ? 0.82 : 0.86), chipInk: st.score === null ? (dark ? '#ecebe5' : '#25231f') : textOn(shade) }
}
// lower layer: the blob, the shade edge, the score chip and the deepest-red count
function ClusterBlob({ box, squads, lens, data, dark, canvasBg }: { box: Box; squads: Squad[]; lens: Lens; data: Data; dark: boolean; canvasBg: string }) {
  const { st, shade, tint, chipInk } = clusterLook(box, squads, lens, data, dark, canvasBg)
  return (
    <g pointerEvents="none">
      <path d={box.blob} fill={tint} stroke={dark ? '#ecebe5' : '#47443c'} strokeWidth={12} strokeLinejoin="round" />
      <path d={box.blob} fill="none" stroke={shade} strokeWidth={7} strokeLinejoin="round" style={{ transition: 'stroke 0.45s' }} />
      {st.score !== null && (
        <g transform={`translate(${box.x + box.w - 76},${box.y + 12})`}>
          <rect width={58} height={36} rx={9} fill={shade} stroke={dark ? '#ecebe5' : '#47443c'} strokeWidth={2} />
          {st.score < data.config.stripesBelow + 8 && <rect width={58} height={36} rx={9} fill="url(#p-stripes)" />}
          <text x={29} y={25} textAnchor="middle" fontSize={22} fontWeight={800} fill={chipInk}>{st.score}</text>
        </g>
      )}
      {st.deepest > 0 && (
        <g transform={`translate(${box.x + box.w - 218},${box.y - 14})`}>
          <rect width={134} height={26} rx={13} fill="#8f1024" stroke="#fff" strokeWidth={2} />
          <rect width={134} height={26} rx={13} fill="url(#p-stripes)" />
          <text x={67} y={18} textAnchor="middle" fontSize={13.5} fontWeight={800} fill="#fff">{st.deepest} deepest red{st.deepest > 1 ? 's' : ''}</text>
        </g>
      )}
    </g>
  )
}
// upper layer: the focusable header
function ClusterHead({ box, squads, lens, data, ink, selected, onSelect }: { box: Box; squads: Squad[]; lens: Lens; data: Data; ink: string; selected: boolean; onSelect: () => void }) {
  const st = clusterStat(squads, lens, data.config)
  const label = `${box.name} cluster, ${squads.length} squads, ${st.measured} of ${squads.length} measured${st.score !== null ? `, shade ${band(st.score).name}` : ''}${st.deepest ? `, ${st.deepest} at the deepest red` : ''}. Enter to zoom in.`
  const hw = Math.min(box.w - 120, 560)
  return (
    <g id={'cl-' + box.id} data-zoomtarget="cluster" data-cl={box.id} tabIndex={0} role="button" aria-label={label} className={'cluster-head' + (selected ? ' selected' : '')}
      onClick={onSelect} onDoubleClick={onSelect} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect() } }}>
      <rect x={box.x + 8} y={box.y + 6} width={hw} height={46} rx={10} fill="transparent" />
      <text x={box.x + 26} y={box.y + 31} fontSize={22} fontWeight={800} fill={ink}>{box.name}</text>
      <text x={box.x + 26} y={box.y + 49} fontSize={14} fill={ink} opacity={0.88}>{st.measured} of {squads.length} measured{st.greys ? ` · ${st.greys} grey` : ''}</text>
      <rect className="focus-ring-outer" x={box.x + 10} y={box.y + 8} width={hw} height={44} rx={10} fill="none" />
      <rect className="focus-ring-inner" x={box.x + 12} y={box.y + 10} width={hw - 4} height={40} rx={8} fill="none" />
    </g>
  )
}
function mix(a: string, b: string, t: number) {
  const h = (x: string) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16))
  const A = h(a), B = h(b); return '#' + A.map((v, i) => Math.round(v * (1 - t) + B[i] * t).toString(16).padStart(2, '0')).join('')
}

function ZoneShape({ box, ink }: { box: Box; ink: string }) {
  if (box.id === 'corner') return (
    <g>
      <g transform={`rotate(-0.6 ${box.x + box.w / 2} ${box.y + box.h / 2})`}>
        <rect x={box.x + 4} y={box.y + 6} width={box.w} height={box.h} rx={6} fill="#000" opacity={0.12} />
        <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={6} fill="#fff0a6" stroke="#6b5a00" strokeWidth={1.8} />
        <text x={box.x + 18} y={box.y + 30} fontSize={21} fontWeight={800} fill="#2b2400">{box.name}</text>
        <text x={box.x + 18} y={box.y + 47} fontSize={13.5} fill="#2b2400">A finding, not a fault</text>
      </g>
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

function OutcomeKey({ data, lens, dark, active, onPick }: { data: Data; lens: Lens; dark: boolean; active: string | null; onPick: (id: string | null) => void }) {
  const r = data.meta.outcomeKey
  const ink = dark ? '#ecebe5' : '#25231f'
  const NH = 54, G = 3, top = 34
  return (
    <g role="group" aria-label="The five outcomes (illustrative proxies). Choose one to highlight its squads.">
      <text x={r.x + 4} y={r.y + 22} fontSize={20} fontWeight={800} fill={ink}>The five outcomes</text>
      {data.outcomes.map((o, i) => {
        const sq = data.squads.filter((s) => s.outcomeId === o.id)
        const st = clusterStat(sq, 'outcomes', data.config)
        const series = [0, 1, 2, 3, 4, 5].map((k) => { const v = sq.filter((s) => s.trends.outcomes.length).map((s) => s.trends.outcomes[k]); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0 })
        const tr = trendOf(series)
        const y = r.y + top + i * (NH + G)
        const col = st.score === null ? '#dedcd5' : scale(st.score)
        const on = active === o.id
        return (
          <g key={o.id} id={'oc-' + o.id} tabIndex={0} role="button" aria-pressed={on} data-zoomtarget="outcome" className={'okey' + (on ? ' on' : '')}
            aria-label={`Outcome ${o.number}: ${o.name}. Proxy: ${o.proxy}. ${sq.length} squads, outcomes ${st.score === null ? 'not measured' : band(st.score).name}, ${trendWord(tr)}. ${on ? 'Selected; press to clear.' : 'Press to highlight its squads.'}`}
            onClick={() => onPick(on ? null : o.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(on ? null : o.id) } }}
            transform={`rotate(${i % 2 ? 0.5 : -0.5} ${r.x + r.w / 2} ${y + NH / 2})`}>
            <rect x={r.x + 2} y={y + 3} width={r.w - 4} height={NH} rx={4} fill="#000" opacity={0.1} />
            <rect className="okey-bg" x={r.x} y={y} width={r.w - 4} height={NH} rx={4} fill="#fff0a6" stroke="#6b5a00" strokeWidth={on ? 3.2 : 1.6} />
            <circle cx={r.x + 17} cy={y + 17} r={11} fill="#2b2400" /><text x={r.x + 17} y={y + 17} textAnchor="middle" dominantBaseline="central" fontSize={13.5} fontWeight={800} fill="#fff0a6">{o.number}</text>
            {wrap(o.short, 17, 2).map((l, li) => <text key={li} x={r.x + 34} y={y + 18 + li * 14} fontSize={13.5} fontWeight={800} fill="#2b2400">{l}</text>)}
            <text x={r.x + 12} y={y + 48} fontSize={10.5} fill="#2b2400">{proxyShort(o.id)}</text>
            <g transform={`translate(${r.x + r.w - 76},${y + 8})`}>
              <rect width={52} height={34} rx={8} fill={col} stroke="#2b2400" strokeWidth={1.8} />
              {st.score !== null && st.score < data.config.stripesBelow + 8 && <rect width={52} height={34} rx={8} fill="url(#p-stripes)" />}
              <text x={22} y={23} textAnchor="middle" fontSize={19} fontWeight={800} fill={st.score === null ? '#2b2400' : textOn(col)}>{st.score ?? '–'}</text>
              <g transform="translate(42,17) scale(0.8)"><Glyph kind={tr ?? 'none'} color={st.score === null ? '#2b2400' : textOn(col)} /></g>
            </g>
            <rect className="focus-ring-outer" x={r.x - 4} y={y - 4} width={r.w + 4} height={NH + 8} rx={7} fill="none" />
            <rect className="focus-ring-inner" x={r.x - 1} y={y - 1} width={r.w - 2} height={NH + 2} rx={5} fill="none" />
          </g>
        )
      })}
      <text x={r.x + 4} y={r.y + r.h - 22} fontSize={11.5} fontWeight={700} fill={ink}>Illustrative proxies: the real measures</text>
      <text x={r.x + 4} y={r.y + r.h - 8} fontSize={11.5} fontWeight={700} fill={ink}>are agreed with you in week one.</text>
    </g>
  )
}
const proxyShort = (id: string) => ({ o1: 'time to relevant result', o2: 'SciVal benchmarking users', o3: 'Pure reporting institutions', o4: 'views per submission', o5: 'data quality issues/release' } as Record<string, string>)[id] ?? ''

function Deps({ s, byId, data, ink }: { s: Squad; byId: Record<string, Squad>; data: Data; ink: string }) {
  const c = (q: Squad): [number, number] => [q.x + q.w / 2, q.y + q.h / 2]
  const edge = (a: Squad, b: Squad): [number, number, number, number] => {
    const [ax, ay] = c(a), [bx, by] = c(b), dx = bx - ax, dy = by - ay
    const k = (q: Squad, sx: number, sy: number) => Math.min((q.w / 2 + 6) / Math.abs(sx || 1e-9), (q.h / 2 + 6) / Math.abs(sy || 1e-9))
    const ka = k(a, dx, dy), kb = k(b, dx, dy)
    return [ax + dx * ka, ay + dy * ka, bx - dx * kb, by - dy * kb]
  }
  const out = s.dependsOn.map((d) => ({ from: s, to: byId[d.squadId], kind: d.kind, note: d.note }))
  const inc = data.squads.flatMap((o) => o.dependsOn.filter((d) => d.squadId === s.id).map((d) => ({ from: o, to: s, kind: d.kind, note: d.note })))
  return (
    <g pointerEvents="none" fill="none">
      {[...out, ...inc].map((e, i) => {
        if (!e.to) return null
        const [x1, y1, x2, y2] = edge(e.from, e.to)
        const d = wobbleLine(x1, y1, x2, y2, s.id + i, 12)
        return <g key={i}>
          <path d={d} stroke="#fff" strokeWidth={8} opacity={0.75} vectorEffect="non-scaling-stroke" />
          <path d={d} stroke={ink} strokeWidth={3} strokeDasharray={e.kind === 'blocked' ? '9 6' : undefined} markerEnd="url(#arrow)" vectorEffect="non-scaling-stroke" />
        </g>
      })}
    </g>
  )
}

function Tooltip({ s, x, y, lens, data, disagree, below }: { below: boolean; s: Squad; x: number; y: number; lens: Lens; data: Data; disagree: boolean }) {
  const flags = flagsOf(s, data.config)
  const h = s.headline[lens]
  return (
    <div className={"tooltip" + (below ? " below" : "")} aria-hidden="true" style={{ left: x, top: y }}>
      <strong>{s.name}</strong>
      {s.state[lens] === 'measured' && h.long && <div className="tt-head">{h.long}</div>}
      <div>{explain(s, lens, data)}</div>
      {(disagree || flags.length > 0) && flags.map((f) => <div key={f.kind} className="tt-flag"><b>{f.title}:</b> {f.lenses}. {f.meaning}</div>)}
      <div className="tt-hint">Click to open this squad</div>
    </div>
  )
}
