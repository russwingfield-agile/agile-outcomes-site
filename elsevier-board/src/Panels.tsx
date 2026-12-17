import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import type { Data, Squad, Box, Lens } from './types'
import { LENSES } from './types'
import { Sparkline } from './art'
import { scale, textOn, band, scoreOf, stateOf, trendOf, trendWord, explain, explainCluster, clusterStat, clusterLabel, LENS_NAME, LENS_QUESTION, LENS_SOURCE, STATE_NAME, outcomeById } from './model'

function Chip({ score, state, label }: { score: number | null; state: string; label?: string }) {
  if (state !== 'measured' || score === null) return <span className={'chip grey ' + state}>{STATE_NAME[state as keyof typeof STATE_NAME]}</span>
  const c = scale(score)
  return <span className="chip" style={{ background: c, color: textOn(c) }}>{label ?? band(score).plain}</span>
}

export function SquadPanel({ s, data, lens, onClose, reduced, narrow, planNote, onPlan }: { s: Squad; data: Data; lens: Lens; onClose: () => void; reduced: boolean; narrow: boolean; planNote: string | undefined; onPlan: (note: string | null) => void }) {
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => { head.current?.focus() }, [s.id])
  const cluster = data.clusters.find((c) => c.id === s.clusterId) ?? data.zones.find((z) => z.id === s.zone)
  const outcome = outcomeById(data, s.outcomeId)
  const f = s.flow
  return (
    <motion.aside className="panel squad-panel" role="complementary" aria-label={`${s.name} detail`}
      initial={reduced ? false : narrow ? { y: 60, opacity: 0 } : { x: 40, opacity: 0 }} animate={{ x: 0, y: 0, opacity: 1 }} exit={reduced ? undefined : { opacity: 0 }} transition={{ duration: reduced ? 0 : 0.3 }}>
      <div className="panel-top">
        <div>
          <p className="eyebrow">{cluster ? cluster.name : 'Solo squad'}{outcome ? ` · Outcome ${outcome.number}` : ' · No outcome linked yet'}</p>
          <h2 ref={head} tabIndex={-1}>{s.name}</h2>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close squad view (Esc)">✕</button>
      </div>

      <section aria-labelledby="why">
        <h3 id="why"><span className="num">1</span> What the board shows</h3>
        <p className="big">{s.reason}</p>
        <p className="muted">Compare this squad to its own trend, not to other squads.</p>
      </section>

      <section aria-labelledby="two">
        <h3 id="two"><span className="num">2</span> The four numbers</h3>
        <div className="lens-grid">
          {LENSES.map((l) => {
            const st = stateOf(s, l), sc = scoreOf(s, l), tr = trendOf(s.trends[l])
            return (
              <div key={l} className={'lens-card' + (l === lens ? ' on' : '')}>
                <span className="lc-name">{LENS_NAME[l]}</span>
                <span className="lc-head">{st === 'measured' ? s.headline[l].short : STATE_NAME[st]}</span>
                <span className="lc-sub">{st === 'measured' ? s.headline[l].sub : ''}</span>
                <Chip score={sc} state={st} />
                <Sparkline values={st === 'measured' ? s.trends[l] : []} color="currentColor" label={`${LENS_NAME[l]} six-week trend`} w={110} h={30} />
                <span className="lc-tr">{st === 'measured' ? trendWord(tr) + ', six weeks' : ''}</span>
              </div>
            )
          })}
        </div>
        <details open={lens === 'adoption' || lens === 'tech'}>
          <summary>Where each number comes from</summary>
          {LENSES.map((l) => <p key={l}><b>{LENS_NAME[l]}</b> ({LENS_QUESTION[l]}) {LENS_SOURCE[l]}</p>)}
          <p className="muted">{explain(s, lens)}</p>
        </details>
      </section>

      <section aria-labelledby="det">
        <h3 id="det">Delivery detail</h3>
        <dl>
          <dt>Started to live</dt><dd>{f.leadTimeDays} days ({f.leadTimeChangePct >= 0 ? 'up' : 'down'} {Math.abs(f.leadTimeChangePct)}% in six weeks)</dd>
          <dt>Ships every</dt><dd>{f.releaseEveryDays} days</dd>
          <dt>Planned work finished</dt><dd>{f.plannedFinishedPct}%</dd>
          <dt>Throughput</dt><dd>{f.throughputPerWeek} items a week</dd>
        </dl>
      </section>

      <section aria-labelledby="th">
        <h3 id="th">Tech health detail</h3>
        <dl>
          <dt>Open security alerts</dt><dd>{s.tech.alerts} high or critical</dd>
          <dt>Builds passing</dt><dd>{s.tech.ciPassPct}%</dd>
          <dt>Open pull requests</dt><dd>{s.tech.prAgeDays} days old (median)</dd>
          <dt>Bugs open over 30 days</dt><dd>{s.tech.oldBugs}</dd>
        </dl>
      </section>

      <section aria-labelledby="ad">
        <h3 id="ad">Adoption detail</h3>
        <dl>
          <dt>Spec-driven development</dt><dd>{['Not started', 'Trying', 'Practising', 'Embedded'][s.adoption.sdd]}</dd>
          <dt>GitHub EMU</dt><dd>{['Not started', 'Trying', 'Practising', 'Embedded'][s.adoption.emu]}</dd>
          <dt>AI tooling</dt><dd>{['Not started', 'Trying', 'Practising', 'Embedded'][s.adoption.aiFluency]}</dd>
          <dt>Jira tidiness</dt><dd>{s.adoption.jiraTidiness} out of 100</dd>
        </dl>
      </section>

      <section aria-labelledby="do">
        <h3 id="do"><span className="num">3</span> What I would do about it</h3>
        <p className="big">{s.suggestedAction}</p>
        <p className="muted">A nudge, not an instruction: the squad and its lead decide.</p>
      </section>

      <section aria-labelledby="pl">
        <h3 id="pl">Baseline plan</h3>
        {planNote === undefined ? (
          <button className="tog" onClick={() => onPlan('')}>Add this squad to the baseline plan</button>
        ) : (
          <>
            <label className="plan-label" htmlFor="plan-note">Note for the plan (what we agree to baseline, and who with)</label>
            <textarea id="plan-note" className="plan-note" rows={3} value={planNote} onChange={(e) => onPlan(e.target.value)} />
            <button className="tog" onClick={() => onPlan(null)}>Remove from the plan</button>
          </>
        )}
      </section>
    </motion.aside>
  )
}

export function ClusterPanel({ b, data, lens, onClose, onPick, reduced, narrow }: { b: Box; data: Data; lens: Lens; onClose: () => void; onPick: (id: string) => void; reduced: boolean; narrow: boolean }) {
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => { head.current?.focus() }, [b.id])
  const squads = data.squads.filter((s) => s.clusterId === b.id)
  const st = clusterStat(squads, lens)
  return (
    <motion.aside className="panel" role="complementary" aria-label={`${b.name} cluster detail`} initial={reduced ? false : narrow ? { y: 60, opacity: 0 } : { x: 40, opacity: 0 }} animate={{ x: 0, y: 0, opacity: 1 }} transition={{ duration: reduced ? 0 : 0.3 }}>
      <div className="panel-top">
        <div><p className="eyebrow">Cluster · {LENS_NAME[lens]}</p><h2 ref={head} tabIndex={-1}>{b.name}</h2>
          <div className="chips"><Chip score={st.score} state={st.score === null ? 'nodata' : 'measured'} label={`average ${clusterLabel(squads, lens)}`} /><span className="chip grey">{st.measured} of {squads.length} measured</span></div></div>
        <button className="icon-btn" onClick={onClose} aria-label="Close cluster view (Esc)">✕</button>
      </div>
      <section><h3>What the colour means</h3><p className="big">{explainCluster(b, squads, lens)}</p></section>
      <section><h3>What it is</h3><p>{b.blurb} <span className="muted">Products: {b.products?.join(', ')}. Grouping and names are my guesses.</span></p></section>
      <section>
        <h3>Squads here <span className="muted">in board order, not ranked</span></h3>
        <ul className="deps">{squads.map((s) => {
          const sc = scoreOf(s, lens), stt = stateOf(s, lens)
          return <li key={s.id}><button className="link" onClick={() => onPick(s.id)}>{s.short}</button> {stt === 'measured' ? <span className="muted">{s.headline[lens].short}, {band(sc!).plain}</span> : <span className="muted">{STATE_NAME[stt]}</span>}</li>
        })}</ul>
      </section>
    </motion.aside>
  )
}

export function AboutCard({ onClose }: { onClose: () => void }) {
  return (
    <div className="about-card" role="region" aria-label="Where this comes from">
      <div className="panel-top"><h2>Where this comes from</h2><button className="icon-btn" onClick={onClose} aria-label="Close">✕</button></div>
      <ul>
        <li>A Jira delivery-metrics demo (this site's <a href="../demo/">delivery dashboard</a>)</li>
        <li>Agentic AI platform delivery across multiple squads in the UK, India and the US</li>
        <li>Scaling at BGL</li>
        <li>Head of Agile Practice at Reed, across 11 teams</li>
      </ul>
      <p className="muted">Russ Wingfield, Agile Outcomes. This board is that experience, brought to your world: illustrative, and ready to be corrected.</p>
    </div>
  )
}
