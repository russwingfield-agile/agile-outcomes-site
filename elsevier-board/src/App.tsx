import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, useReducedMotion } from 'framer-motion'
import type { Data, Lens, Selection } from './types'
import { LENSES } from './types'
import { hydrate, LENS_NAME, LENS_QUESTION, LENS_LEGEND, SCALE_STOPS } from './model'
import { Canvas, type CanvasApi } from './Canvas'
import { SquadPanel, ClusterPanel, AboutCard } from './Panels'
import { TableView } from './TableView'
import { PLAN_KEY, readPlan, buildPlanFile, parsePlanFile, downloadJson } from './plan'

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
  const [plan, setPlan] = useState<Record<string, string>>(() => readPlan())
  const fileRef = useRef<HTMLInputElement>(null)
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
  useEffect(() => { try { localStorage.setItem(PLAN_KEY, JSON.stringify(plan)) } catch { /* private mode: the file still saves */ } }, [plan])
  const onPlan = useCallback((id: string, note: string | null) => setPlan((p) => { const n = { ...p }; if (note === null) delete n[id]; else n[id] = note; return n }), [])
  const savePlan = () => {
    if (!data) return
    downloadJson(buildPlanFile(data, plan), `baseline-plan-${new Date().toISOString().slice(0, 10)}.json`)
    say(`Saved the baseline plan: ${Object.keys(plan).length} squads, with the baseline numbers.`)
  }
  const openPlan = async (f: File | undefined) => {
    if (!f || !data) return
    try {
      const r = parsePlanFile(JSON.parse(await f.text()), data)
      setData(r.data); setPlan(r.plan)
      say(`Opened the baseline plan saved ${r.savedAt}: ${Object.keys(r.plan).length} squads. The baseline numbers are restored.`)
    } catch (e) { say('Could not open that file: ' + (e instanceof Error ? e.message : 'not a baseline plan')) }
    if (fileRef.current) fileRef.current.value = ''
  }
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
      if (e.key >= '1' && e.key <= '4') changeLens(LENSES[+e.key - 1])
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
        <div className="lens-switch" role="group" aria-label="Lens (keys 1 to 4)">
          {LENSES.map((l, i) => (
            <button key={l} className={'lens-btn' + (lens === l ? ' on' : '')} aria-pressed={lens === l} onClick={() => changeLens(l)}>
              <kbd>{i + 1}</kbd> {LENS_NAME[l]}
            </button>
          ))}
        </div>
        <div className="plan-ctl" role="group" aria-label="Baseline plan">
          <button className="tog" onClick={savePlan}>Save plan{Object.keys(plan).length ? ` (${Object.keys(plan).length})` : ''}</button>
          <button className="tog" onClick={() => fileRef.current?.click()}>Open plan</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden aria-label="Open a saved baseline plan file" onChange={(e) => openPlan(e.target.files?.[0])} />
        </div>

      </header>

      <main id="main" className="stage" style={{ ['--panel-w' as string]: panelW ? panelW + 'px' : '0px', ['--zoom-shift' as string]: inset.right + 'px' }} aria-label={view === 'table' ? 'Table of squads' : 'Squad board'}>
        {view === 'canvas' ? (
          <>
            <Canvas ref={api} data={data} lens={lens} outcomeFilter={outcomeFilter} selection={selection} plan={plan}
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
          {sq && <SquadPanel key={sq.id} s={sq} data={data} lens={lens} planNote={plan[sq.id]} onPlan={(n) => onPlan(sq.id, n)} reduced={reduced} narrow={narrow} onClose={() => { setSelection(null); setTimeout(() => document.getElementById('sq-' + sq.id)?.focus({ preventScroll: true }), 50) }} />}
          {cl && <ClusterPanel key={cl.id} b={cl} data={data} lens={lens} reduced={reduced} narrow={narrow} onClose={() => { setSelection(null); setTimeout(() => document.getElementById('cl-' + cl.id)?.focus({ preventScroll: true }), 50) }} onPick={(id) => open({ kind: 'squad', id })} />}
        </AnimatePresence>
      </main>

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
