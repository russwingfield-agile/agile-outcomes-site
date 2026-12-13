import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import type { Data, Lens, Squad, Box } from './types'
import { LENSES } from './types'
import { Sparkline, Glyph } from './art'
import { scale, textOn, band, scoreOf, stateOf, trendOf, trendWord, flagsOf, explain, plainReason, explainCluster, clusterStat, LENS_NAME, LENS_QUESTION, STATE_NAME, outcomeById, BANDS, SCALE_STOPS } from './model'

const risk = { low: 'Low', medium: 'Medium', high: 'High' }
function Chip({ score, state, label }: { score: number | null; state: string; label?: string }) {
  if (state !== 'measured' || score === null) return <span className={'chip grey ' + state}>{STATE_NAME[state as keyof typeof STATE_NAME]}</span>
  const c = scale(score)
  return <span className="chip" style={{ background: c, color: textOn(c) }}>{label ?? band(score).name} · {score}</span>
}

export function SquadPanel({ s, data, lens, onClose, onPick, onLens, reduced, narrow }: { s: Squad; data: Data; lens: Lens; onClose: () => void; onPick: (id: string) => void; onLens: (l: Lens) => void; reduced: boolean; narrow: boolean }) {
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => { head.current?.focus() }, [s.id])
  const cluster = data.clusters.find((c) => c.id === s.clusterId) ?? data.zones.find((z) => z.id === s.zone)
  const outcome = outcomeById(data, s.outcomeId)
  const flags = flagsOf(s, data.config)
  const ov = scoreOf(s, 'overall')
  const byId = Object.fromEntries(data.squads.map((x) => [x.id, x]))
  const needs = s.dependsOn.map((d) => ({ ...d, sq: byId[d.squadId] })).filter((d) => d.sq)
  const needed = data.squads.filter((o) => o.dependsOn.some((d) => d.squadId === s.id))
  const inits = data.initiatives.filter((i) => i.squads.includes(s.id))
  const reason = plainReason(s, lens, data)
  const oSquads = outcome ? data.squads.filter((o) => o.outcomeId === outcome.id) : []
  const oStat = clusterStat(oSquads, 'outcomes', data.config)
  const oSeries = [0, 1, 2, 3, 4, 5].map((k) => { const v = oSquads.filter((q) => q.trends.outcomes.length).map((q) => q.trends.outcomes[k]); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0 })
  const om = s.outcomeMeasure
  const fmt = (n: number) => (outcome?.id === 'o1' ? `${n} s` : String(n))
  return (
    <motion.aside className="panel squad-panel" role="complementary" aria-label={`${s.name} detail`}
      initial={reduced ? false : narrow ? { y: 60, opacity: 0 } : { x: 40, opacity: 0 }} animate={{ x: 0, y: 0, opacity: 1 }} exit={reduced ? undefined : { opacity: 0 }} transition={{ duration: reduced ? 0 : 0.3 }}>
      <div className="panel-top">
        <div>
          <p className="eyebrow">{cluster ? cluster.name : 'Solo squad'}{outcome ? ` · Outcome ${outcome.number}` : ' · No clear outcome yet'}</p>
          <h2 ref={head} tabIndex={-1}>{s.name}</h2>
          <div className="chips">
            <Chip score={ov} state={s.state.overall} label={'overall ' + band(ov ?? 0).name} />
            {lens !== 'overall' && <Chip score={scoreOf(s, lens)} state={s.state[lens]} label={LENS_NAME[lens].toLowerCase() + ' ' + band(scoreOf(s, lens) ?? 0).name} />}
            {flags.map((f) => <span key={f.kind} className="chip sticky-chip">{f.title}</span>)}
          </div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close squad view (Esc)">✕</button>
      </div>

      <section aria-labelledby="why">
        <h3 id="why"><span className="num">1</span> Why is it this colour</h3>
        <p className="big">{reason}</p>
        {lens !== 'overall' && <p className="muted">Showing the {LENS_NAME[lens]} lens. <button className="link" onClick={() => onLens('overall')}>Show the overall reason</button></p>}
        <details><summary>How the colour was worked out</summary><p>{explain(s, lens, data)}</p><p className="muted">Scores are the mean of six weekly values, so a bank-holiday sprint does not flicker the colour. Compare a squad to its own trend, not to other squads.</p></details>
      </section>

      <section aria-labelledby="what">
        <h3 id="what"><span className="num">2</span> What outcome does this affect</h3>
        {outcome && om ? (
          <>
            <p className="big">Outcome {outcome.number}: {outcome.name}</p>
            <div className="kv">
              <div><span className="k">Proxy</span><span>{om.label}</span></div>
              <div><span className="k">This squad</span><span><b>{fmt(om.actual)}</b> against its own target of {fmt(om.target)}: {Math.abs(om.deltaPct)}% {om.deltaPct >= 0 ? 'better' : 'behind'}, {trendWord(om.movement)}</span></div>
              <div><span className="k">Outcome overall</span><span>{oSquads.length} squads contribute. Shade {oStat.score ?? 'n/a'}, {trendWord(trendOf(oSeries))} over six weeks.</span></div>
            </div>
            <div className="spark-row"><Sparkline values={s.trends.outcomes} color="currentColor" label="This squad's outcome score" w={150} /><span className="muted">this squad, six weeks</span></div>
            <p className="muted">Illustrative proxy: the real measure is agreed with you in week one.</p>
          </>
        ) : <p className="big">No clear outcome is mapped to this squad yet. That is a finding in itself: ask which outcome its work serves.</p>}
      </section>

      <section aria-labelledby="do">
        <h3 id="do"><span className="num">3</span> What I would do about it</h3>
        <p className="big">{s.suggestedAction}</p>
        <p className="muted">A nudge, not an instruction: the squad and its lead decide.</p>
      </section>

      {flags.length > 0 && (
        <section className="flag-box" aria-label="Where the lenses disagree">
          {flags.map((f) => <p key={f.kind}><b>{f.title}.</b> {f.lenses}. {f.meaning}</p>)}
        </section>
      )}

      <section aria-labelledby="four">
        <h3 id="four">Four lenses, side by side</h3>
        <div className="lens-grid">
          {LENSES.map((l) => {
            const st = stateOf(s, l), sc = scoreOf(s, l), tr = trendOf(s.trends[l])
            return (
              <button key={l} className={'lens-card' + (l === lens ? ' on' : '')} onClick={() => onLens(l)} aria-pressed={l === lens}>
                <span className="lc-name">{LENS_NAME[l]}</span>
                <span className="lc-head">{st === 'measured' ? s.headline[l].short : STATE_NAME[st]}</span>
                <span className="lc-sub">{st === 'measured' ? s.headline[l].sub : ''}</span>
                <Chip score={sc} state={st} label={band(sc ?? 0).plain} />
                <Sparkline values={st === 'measured' ? s.trends[l] : []} color="currentColor" label={`${LENS_NAME[l]} trend`} w={110} h={30} />
                <span className="lc-tr">{st === 'measured' ? trendWord(tr) : ''}</span>
              </button>
            )
          })}
        </div>
      </section>

      <details open={lens === 'delivery'}>
        <summary><h3 className="inline">Delivery detail</h3></summary>
        <div className="detail-grid">
          <DeliveryMap s={s} all={data.squads} />
          <dl>
            <dt>Ships every</dt><dd>{s.flow.releaseEveryDays} days</dd>
            <dt>Idea to users</dt><dd>{s.flow.leadTimeDays} days ({s.flow.leadTimeChangePct >= 0 ? 'up' : 'down'} {Math.abs(s.flow.leadTimeChangePct)}% in six weeks)</dd>
            <dt>Change failure rate</dt><dd>{s.flow.changeFailureRate}%</dd>
            <dt>Throughput</dt><dd>{s.flow.throughputPerWeek} items a week</dd>
            <dt>Work in progress</dt><dd>{s.flow.wip} items</dd>
            <dt>Planned vs delivered</dt><dd>{s.predictability.plannedVsDeliveredPct}% ({s.predictability.slippedReleases} releases slipped)</dd>
            <dt>Escaped defects</dt><dd>{s.quality.escapedDefectsPerRelease} per release</dd>
            <dt>Rework</dt><dd>{s.quality.reworkPct}%, fixed in {s.quality.timeToFixDays} days</dd>
            <dt>Did the outcome move?</dt><dd>{om ? `${Math.abs(om.deltaPct)}% ${om.deltaPct >= 0 ? 'better' : 'behind'} target, ${trendWord(om.movement)}` : 'No outcome to compare'}</dd>
          </dl>
        </div>
      </details>
      <details open={lens === 'adoption'}>
        <summary><h3 className="inline">Adoption detail</h3> <span className="muted">how I would track it</span></summary>
        <dl>
          <dt>SDD (spec-driven development)</dt><dd>{['Not started', 'Trying', 'Practising', 'Embedded'][s.adoption.sdd]}</dd>
          <dt>GitHub EMU</dt><dd>{['Not started', 'Trying', 'Practising', 'Embedded'][s.adoption.emu]}</dd>
          <dt>AI fluency</dt><dd>{['Not started', 'Trying', 'Practising', 'Embedded'][s.adoption.aiFluency]}</dd>
          <dt>Work tracking hygiene</dt><dd>{s.workTrackingHygiene.score} out of 100: consistent issue types {s.workTrackingHygiene.consistentTypes}%, linked to outcomes {s.workTrackingHygiene.linksToOutcomes}%, stale tickets {s.workTrackingHygiene.stalePct}%, epics mapped to an outcome {s.workTrackingHygiene.epicToOutcomePct}%</dd>
        </dl>
        <p className="muted">Clear specs, small increments, fast feedback. Agile, with a new name.</p>
      </details>

      <section aria-labelledby="deps">
        <h3 id="deps">Dependencies</h3>
        {needs.length + needed.length === 0 ? <p className="muted">None recorded.</p> : (
          <ul className="deps">
            {needs.map((d) => <li key={'n' + d.squadId}><button className="link" onClick={() => onPick(d.squadId)}>{d.sq.short}</button> <span className="tag">{d.kind === 'blocked' ? 'waiting on' : 'depends on'}</span> {d.note}</li>)}
            {needed.map((o) => <li key={'d' + o.id}><button className="link" onClick={() => onPick(o.id)}>{o.short}</button> <span className="tag">waits on this squad</span></li>)}
          </ul>
        )}
      </section>

      <section aria-labelledby="inits">
        <h3 id="inits">Initiatives touching it</h3>
        {inits.length === 0 ? <p className="muted">None of the four illustrative initiatives touch this squad.</p> : (
          <ul className="deps">{inits.map((i) => <li key={i.id}><b>{i.name}</b>: owner {i.owner}; risk {risk[i.risk].toLowerCase()}; depends on {i.dependency}.</li>)}</ul>
        )}
      </section>
    </motion.aside>
  )
}

function DeliveryMap({ s, all }: { s: Squad; all: Squad[] }) {
  const W = 190, H = 140, pad = 26
  const px = (sq: Squad) => pad + (1 - Math.log(Math.max(1.5, sq.flow.releaseEveryDays) / 1.5) / Math.log(14)) * (W - pad - 8)
  const py = (sq: Squad) => 8 + (Math.log(Math.max(3, sq.flow.leadTimeDays) / 3) / Math.log(15)) * (H - pad - 8)
  return (
    <svg width={W} height={H} role="img" aria-label={`Frequency by speed map: this squad ships every ${s.flow.releaseEveryDays} days with ${s.flow.leadTimeDays} days from idea to users; change failure rate ${s.flow.changeFailureRate} percent.`}>
      <rect x={pad} y={8} width={W - pad - 8} height={H - pad - 8} fill="none" stroke="currentColor" opacity={0.5} />
      {all.filter((o) => o.id !== s.id && o.state.delivery === 'measured').map((o) => <circle key={o.id} cx={px(o)} cy={py(o)} r={2.2} fill="currentColor" opacity={0.28} />)}
      <circle cx={px(s)} cy={py(s)} r={6} fill="currentColor" stroke="var(--bg)" strokeWidth={2} />
      <path d={`M${px(s) + 7},${py(s) - 11} l7,0 l0,7 z`} fill={s.flow.changeFailureRate >= 15 ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.4} />
      <text x={pad + (W - pad - 8) / 2} y={H - 8} fontSize={10.5} textAnchor="middle" fill="currentColor">ships more often →</text>
      <text transform={`translate(10,${8 + (H - pad - 8) / 2}) rotate(-90)`} fontSize={10.5} textAnchor="middle" fill="currentColor">faster to users →</text>
      <text x={W - 10} y={20} fontSize={10.5} textAnchor="end" fill="currentColor">▲ = breaks often</text>
    </svg>
  )
}

export function ClusterPanel({ b, data, lens, onClose, onPick, reduced, narrow }: { b: Box; data: Data; lens: Lens; onClose: () => void; onPick: (id: string) => void; reduced: boolean; narrow: boolean }) {
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => { head.current?.focus() }, [b.id])
  const squads = data.squads.filter((s) => s.clusterId === b.id)
  const st = clusterStat(squads, lens, data.config)
  return (
    <motion.aside className="panel" role="complementary" aria-label={`${b.name} cluster detail`} initial={reduced ? false : narrow ? { y: 60, opacity: 0 } : { x: 40, opacity: 0 }} animate={{ x: 0, y: 0, opacity: 1 }} transition={{ duration: reduced ? 0 : 0.3 }}>
      <div className="panel-top">
        <div><p className="eyebrow">Cluster · {LENS_NAME[lens]} lens</p><h2 ref={head} tabIndex={-1}>{b.name}</h2>
          <div className="chips"><Chip score={st.score} state={st.score === null ? 'nodata' : 'measured'} label="shade" /><span className="chip grey">{st.measured} of {squads.length} measured</span>{st.deepest > 0 && <span className="chip deep">{st.deepest} deepest red</span>}</div></div>
        <button className="icon-btn" onClick={onClose} aria-label="Close cluster view (Esc)">✕</button>
      </div>
      <section><h3>Why is it this colour</h3><p className="big">{explainCluster(b, squads, lens, data)}</p></section>
      <section><h3>What it is</h3><p>{b.blurb} <span className="muted">Products: {b.products?.join(', ')}. Grouping and names are my guesses.</span></p></section>
      <section>
        <h3>Squads here <span className="muted">in board order, not ranked</span></h3>
        <ul className="deps">{squads.map((s) => {
          const sc = scoreOf(s, lens), stt = stateOf(s, lens)
          return <li key={s.id}><button className="link" onClick={() => onPick(s.id)}>{s.short}</button> {stt === 'measured' ? <span className="muted">{s.headline[lens].short}, {band(sc!).name}</span> : <span className="muted">{STATE_NAME[stt]}</span>}</li>
        })}</ul>
      </section>
    </motion.aside>
  )
}

export function RulesPanel({ data, onClose }: { data: Data; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const c = data.config, w = c.weights
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('button')?.focus()
    return () => prev?.focus()
  }, [])
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab') return
    const f = ref.current!.querySelectorAll<HTMLElement>('button,[href],summary,[tabindex="0"]')
    const first = f[0], last = f[f.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }
  return (
    <div className="modal-back" onClick={onClose}>
      <div ref={ref} className="modal" role="dialog" aria-modal="true" aria-labelledby="rules-h" onClick={(e) => e.stopPropagation()} onKeyDown={trap}>
        <div className="panel-top"><h2 id="rules-h">How the colours work</h2><button className="icon-btn" onClick={onClose} aria-label="Close (Esc)">✕</button></div>
        <p className="muted">Everything on this board is illustrative. The rules are real and are in the data file, where the weights can be edited.</p>
        <h3>The scale</h3>
        <div className="grad-demo" style={{ background: `linear-gradient(90deg, ${[...SCALE_STOPS].reverse().map(([s, col]) => `${col} ${100 - s}%`).join(',')})` }} role="img" aria-label="Colour scale from deep blue (strong) through pale neutral to deep red (needs attention)" />
        <div className="grad-labels"><span>100 strong</span><span>50 mixed</span><span>0 needs attention</span></div>
        <ul>{BANDS.map((b) => <li key={b.name}><b>{b.name}</b>, {b.min} and over: {b.plain}</li>)}</ul>
        <p>Every squad has a 0 to 100 score on each lens, <b>averaged over six weeks</b>. The tile shows a headline in real units; the score only sets the shade and is shown in the squad view.</p>
        <h3>Overall</h3>
        <p><b>Overall = {w.outcomes} × outcomes + {w.delivery} × delivery + {w.adoption} × adoption.</b> Outcomes lead; delivery and adoption are modifiers. If a lens is not measured (adoption not started, say), it is left out and the others are rebalanced.</p>
        <ul>
          <li><b>Floor rule, red on all three</b> (each under {c.redBelow}): overall is halved and capped at {c.allRedCap}, so it lands at the deepest red on the board.</li>
          <li><b>Floor rule, red on one with two good</b> (good is {c.goodAtLeast} or more): overall is held between {c.oneRedRange[0]} and {c.oneRedRange[1]}, so it lands mid-scale.</li>
          <li>Under {c.stripesBelow}: diagonal stripes, so the deepest reds do not rely on colour alone.</li>
        </ul>
        <h3>Each lens</h3>
        <ul>
          <li><b>Outcomes:</b> 50 + {c.outcomeScore.perPercent} × the percent a squad is better than its own target for its outcome proxy.</li>
          <li><b>Delivery:</b> the average of release frequency, lead time, stability (change failure rate), predictability (planned vs delivered) and quality (escaped defects, rework, time to fix).</li>
          <li><b>Adoption:</b> 70% from three practices (SDD, GitHub EMU, AI fluency; each Not started, Trying, Practising or Embedded) and 30% from work-tracking hygiene. How I would track it, not something I have run.</li>
        </ul>
        <h3>Grey is not a score</h3>
        <ul>
          <li><b>Hatched grey:</b> no or too little data. Better no colour than a wrong one.</li>
          <li><b>Pale dots:</b> not started. Rollout is early, so this is not red.</li>
          <li><b>Plain outline:</b> no clear outcome yet. That is a finding in itself.</li>
        </ul>
        <h3>Clusters</h3>
        <p>A cluster's shade is a weighted average of its measured squads where weaker squads count more: weight = 1 + {c.worstFactor} × ((100 − score) / 100)². A few deep reds redden a cluster; one mild amber does not. Greys are left out of the average, and the cluster says how many are measured and how many are at the deepest red.</p>
        <h3>Where lenses disagree</h3>
        <ul>
          <li><b>Fragile:</b> delivery under {c.disagree.fragile.deliveryBelow}, outcomes {c.disagree.fragile.outcomesAtLeast} or more.</li>
          <li><b>Busy, not valuable:</b> delivery {c.disagree.busy.deliveryAtLeast} or more, outcomes {c.disagree.busy.outcomesAtMost} or under.</li>
          <li><b>Practice, thin payoff:</b> adoption {c.disagree.practice.adoptionAtLeast} or more, outcomes under {c.disagree.practice.outcomesBelow}.</li>
        </ul>
        <p className="muted">Outcome measures are illustrative proxies: the real measures are agreed with you in week one. Compare a squad to its own trend, not to other squads. No league tables.</p>
      </div>
    </div>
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
