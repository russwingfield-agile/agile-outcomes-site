import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, useReducedMotion } from 'framer-motion'
import type { Data, Lens, Selection } from './types'
import { LENSES } from './types'
import { hydrate, LENS_NAME, LENS_QUESTION, LENS_SOURCE, LENS_LEGEND, SCALE_STOPS } from './model'
import { Canvas, type CanvasApi } from './Canvas'
import { SquadPanel, ClusterPanel, AboutCard } from './Panels'
import { TableView } from './TableView'

const SIMS: Record<string, string> = {
  protanopia: '0.152286 1.052583 -0.204868 0 0  0.114503 0.786281 0.099216 0 0  -0.003882 -0.048116 1.051998 0 0  0 0 0 1 0',
  deuteranopia: '0.367322 0.860646 -0.227968 0 0  0.280085 0.672501 0.047413 0 0  -0.011820 0.042940 0.968881 0 0  0 0 0 1 0',
  tritanopia: '1.255528 -0.076749 -0.178779 0 0  -0.078411 0.930809 0.147602 0 0  0.004733 0.691367 0.303900 0 0  0 0 0 1 0',
  greyscale: '0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0 0 0 1 0',
}
function useMedia(q: string) {
  const [m, setM] = useState(() => matchMedia(q).matches)
  useEffect(() => { const x = matchMedia(q), f = () => setM(x.matches); x.addEventListener('change', f); return () => x.removeEventListener('change', f) }, [q])
  return m
}

export function App() {
  const [data, setData] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [lens, setLens] = useState<Lens>('outcomes')
  const [selection, setSelection] = useState<Selection>(null)
  const [outcomeFilter, setOutcomeFilter] = useState<string | null>(null)
  const [view, setView] = useState<'canvas' | 'table'>('canvas')
  const [about, setAbout] = useState(false)
  const [announce, setAnnounce] = useState('')
  const [vw, setVw] = useState(window.innerWidth)
  const api = useRef<CanvasApi>(null)
  const osReduced = useReducedMotion() ?? false
  const dark = useMedia('(prefers-color-scheme: dark)')
  const sim = new URLSearchParams(location.search).get('sim') ?? ''
  const reduced = osReduced

  useEffect(() => {
    fetch(import.meta.env.BASE_URL + 'data.json').then((r) => r.json()).then((d: Data) => setData(hydrate(d))).catch((e) => setErr(String(e)))
    const f = () => setVw(window.innerWidth); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f)
  }, [])
  useEffect(() => { document.documentElement.classList.toggle('dark', dark) }, [dark])

  const narrow = vw < 1100
  const panelOpen = !!selection
  const panelW = narrow ? 0 : Math.min(560, Math.round(vw * 0.36))
  const inset = { left: 0, right: panelOpen && view === 'canvas' ? panelW : 0, bottom: panelOpen && narrow && view === 'canvas' ? 0.55 : 0 }

  const say = useCallback((t: string) => setAnnounce((p) => (p === t ? t + '​' : t)), [])
  const changeLens = useCallback((l: Lens) => {
    setLens(l)
    if (!data) return
        say(`${LENS_NAME[l]}. ${LENS_QUESTION[l]}`)
  }, [data, say])
  const open = useCallback((sel: Selection) => { setSelection(sel); if (sel && sel.kind === 'squad') say('Opened ' + data?.squads.find((s) => s.id === sel.id)?.name) }, [data, say])
  const closeAll = useCallback(() => {
    if (!data) return
    if (about) { setAbout(false); return }
    if (selection?.kind === 'squad') {
      const s = data.squads.find((x) => x.id === selection.id)!
      setSelection(s.clusterId ? { kind: 'cluster', id: s.clusterId } : null)
      setTimeout(() => (document.getElementById('sq-' + s.id) as HTMLElement | null)?.focus({ preventScroll: true }), 50)
      return
    }
    if (selection) { const id = selection.id; setSelection(null); setTimeout(() => document.getElementById('cl-' + id)?.focus({ preventScroll: true }), 50); return }
    if (outcomeFilter) { setOutcomeFilter(null); return }
    api.current?.fit()
  }, [data, about, selection, outcomeFilter])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input,select,textarea,[contenteditable]')) { if (e.key === 'Escape') (t as HTMLElement).blur(); return }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') { e.preventDefault(); closeAll(); return }
      if (e.key >= '1' && e.key <= '3') changeLens(LENSES[+e.key - 1])
      else if (e.key === 't' || e.key === 'T') setView((v) => (v === 'canvas' ? 'table' : 'canvas'))
    }
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey)
  }, [closeAll, changeLens])

  const sq = selection?.kind === 'squad' ? data?.squads.find((s) => s.id === selection.id) : null
  const cl = selection?.kind === 'cluster' ? data?.clusters.find((c) => c.id === selection.id) : null

  if (err) return <p role="alert" className="loading">Could not load the data: {err}</p>
  if (!data) return <p className="loading" role="status">Loading the board…</p>

  return (
    <div className={'app' + (view === 'table' ? ' is-table' : '')} data-sim={sim || undefined} style={sim && SIMS[sim] ? { filter: 'url(#sim)' } : undefined}>
      {sim && SIMS[sim] && <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><filter id="sim" colorInterpolationFilters="linearRGB"><feColorMatrix type="matrix" values={SIMS[sim]} /></filter></svg>}
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false"><defs>
        <pattern id="p-dots" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="1.7" fill="var(--dots)" /></pattern>
        <pattern id="p-hatch" width="9" height="9" patternUnits="userSpaceOnUse"><path d="M0,0 L9,9 M9,0 L0,9" stroke="var(--hatch)" strokeWidth="1.5" /></pattern>
      </defs></svg>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); setView('table'); setTimeout(() => document.querySelector<HTMLElement>('.table-view input')?.focus(), 30) }}>Skip to the table view of all squads</a>
      <header className="top">
        <div className="title">
          <p className="eyebrow">Elsevier · Academic &amp; Government · STMJ Technology</p>
          <h1>Squad board <span className="badge" role="note">Illustrative data</span></h1>
        </div>
        <div className="lens-switch" role="group" aria-label="Lens (keys 1 to 3)">
          {LENSES.map((l, i) => (
            <button key={l} className={'lens-btn' + (lens === l ? ' on' : '')} aria-pressed={lens === l} onClick={() => changeLens(l)}>
              <kbd>{i + 1}</kbd> {LENS_NAME[l]}
            </button>
          ))}
        </div>

      <div className="sub">
        {LENS_SOURCE[lens]} Everything here is illustrative: names, groupings and numbers are guesses, to be corrected with you.
      </div>
      </header>

      <main id="main" className="stage" style={{ ['--panel-w' as string]: panelW ? panelW + 'px' : '0px', ['--zoom-shift' as string]: inset.right + 'px' }} aria-label={view === 'table' ? 'Table of squads' : 'Squad board'}>
        {view === 'canvas' ? (
          <>
            <Canvas ref={api} data={data} lens={lens} outcomeFilter={outcomeFilter} selection={selection}
              inset={inset} reduced={reduced} dark={dark} onSelect={open} onOutcome={setOutcomeFilter} />
            <div className="zoom-ctl" role="group" aria-label="Zoom">
              <button onClick={() => api.current?.zoomBy(1.5)} aria-label="Zoom in">+</button>
              <button onClick={() => api.current?.zoomBy(1 / 1.5)} aria-label="Zoom out">−</button>
              <button onClick={() => { setSelection(null); api.current?.fit() }} aria-label="Fit whole board (Esc)">Fit</button>
            </div>
          </>
        ) : (
          <TableView data={data} onOpen={(id) => open({ kind: 'squad', id })} />
        )}
        <AnimatePresence mode="wait">
          {sq && <SquadPanel key={sq.id} s={sq} data={data} lens={lens} reduced={reduced} narrow={narrow} onClose={() => { setSelection(null); setTimeout(() => document.getElementById('sq-' + sq.id)?.focus({ preventScroll: true }), 50) }} />}
          {cl && <ClusterPanel key={cl.id} b={cl} data={data} lens={lens} reduced={reduced} narrow={narrow} onClose={() => { setSelection(null); setTimeout(() => document.getElementById('cl-' + cl.id)?.focus({ preventScroll: true }), 50) }} onPick={(id) => open({ kind: 'squad', id })} />}
        </AnimatePresence>
      </main>

      <section className="legend-bar" aria-label="Legend">
        <div className="legend">
          <div className="lg-title">{LENS_LEGEND[lens]}</div>
          <div className="lg-bar" role="img" aria-label="Colour scale from strong (deep blue) on the left, through pale neutral, to needs attention (deep red) on the right. Scores 100, 75, 50, 25 and 0." style={{ background: `linear-gradient(90deg, ${[...SCALE_STOPS].reverse().map(([s, c]) => `${c} ${100 - s}%`).join(',')})` }}>
          </div>
          <div className="lg-ticks" aria-hidden="true"><span>100</span><span>75</span><span>50</span><span>25</span><span>0</span></div>
          <div className="lg-ends"><b>Strong</b><b>Needs attention</b></div>
        </div>
        <div className="lg-mid"><div className="lg-keys">
          <Key kind="hatch">Too little data</Key>
          {lens === 'adoption' && <Key kind="dots">Not started</Key>}
          <Key kind="outline">No outcome linked yet</Key>
          <span className="lg-glyphs"><span aria-hidden="true">▲</span> improving <span aria-hidden="true">▼</span> getting worse <em>(six-week trend)</em></span>
        </div>
        <div className="lg-note">
          {lens === 'outcomes' ? <>Headline: share of the squad’s finished work linked to its outcome. Colour: the same number, 0 to 100.</> : lens === 'delivery' ? <>Headline: days from started to live. Colour: average of lead time, deploy frequency and planned work finished.</> : <>Headline: practice step (spec-driven development, GitHub EMU, AI tooling, Jira tidiness). How I would track it, not something I have run.</>}
        </div>
        </div>
        <div className="lg-about">
          <button className="tog" aria-expanded={about} onClick={() => setAbout((v) => !v)}>Where this comes from</button>
          {about && <AboutCard onClose={() => setAbout(false)} />}
        </div>
      </section>
      <footer className="foot">
        <span className="brand">Agile Outcomes</span>
        <p className="permanent"><span className="sticky">Compare a squad to its own trend, not to other squads. No league tables.</span></p>
        <span className="hints">1–3 lenses · T table · Esc zoom out</span>
      </footer>
      <div className="sr-only" aria-live="polite" role="status">{announce}</div>
    </div>
  )
}

function Key({ kind, children }: { kind: 'hatch' | 'dots' | 'outline'; children: React.ReactNode }) {
  return (
    <span className="key">
      <svg width="30" height="20" aria-hidden="true">
        {kind === 'dots' && <><rect width="30" height="20" rx="4" fill="var(--grey-notstarted)" /><rect width="30" height="20" rx="4" fill="url(#p-dots)" /></>}
        {kind === 'hatch' && <><rect width="30" height="20" rx="4" fill="var(--grey-nodata)" /><rect width="30" height="20" rx="4" fill="url(#p-hatch)" /></>}
        {kind === 'outline' && <rect width="30" height="20" rx="4" fill="var(--bg)" />}
        <rect x="1" y="1" width="28" height="18" rx="4" fill="none" stroke="var(--edge)" strokeWidth="2" />
      </svg>
      {children}
    </span>
  )
}
