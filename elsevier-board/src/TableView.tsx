import { useMemo, useState } from 'react'
import type { Data, Lens } from './types'
import { LENSES } from './types'
import { band, scale, textOn, scoreOf, stateOf, trendOf, trendWord, flagsOf, LENS_NAME, STATE_NAME, outcomeById } from './model'

type Key = 'name' | 'cluster' | 'outcome' | Lens | 'flags'
export function TableView({ data, onOpen }: { data: Data; onOpen: (id: string) => void }) {
  const [q, setQ] = useState(''), [cl, setCl] = useState(''), [oc, setOc] = useState(''), [st, setSt] = useState('')
  const [attn, setAttn] = useState(false), [dis, setDis] = useState(false)
  const [sort, setSort] = useState<{ k: Key; dir: 1 | -1 }>({ k: 'cluster', dir: 1 })
  const clusterName = (s: (typeof data.squads)[number]) => data.clusters.find((c) => c.id === s.clusterId)?.name ?? data.zones.find((z) => z.id === s.zone)?.name ?? ''
  const rows = useMemo(() => {
    let r = data.squads.filter((s) => {
      if (q && !s.name.toLowerCase().includes(q.toLowerCase())) return false
      if (cl && clusterName(s) !== cl) return false
      if (oc && (s.outcomeId ?? 'none') !== oc) return false
      if (st && !LENSES.some((l) => stateOf(s, l) === st)) return false
      if (attn && !LENSES.some((l) => { const v = scoreOf(s, l); return v !== null && v < 35 })) return false
      if (dis && flagsOf(s, data.config).length === 0) return false
      return true
    })
    const val = (s: (typeof r)[number]): string | number => {
      switch (sort.k) {
        case 'name': return s.name
        case 'cluster': return clusterName(s) + ' ' + s.name
        case 'outcome': return s.outcomeId ?? 'z'
        case 'flags': return flagsOf(s, data.config).length
        default: return scoreOf(s, sort.k as Lens) ?? -1
      }
    }
    r = [...r].sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir })
    return r
  }, [data, q, cl, oc, st, attn, dis, sort])
  const th = (k: Key, label: string) => (
    <th scope="col" aria-sort={sort.k === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button className="th-btn" onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : 1 }))}>{label}<span aria-hidden="true">{sort.k === k ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</span></button>
    </th>
  )
  return (
    <div className="table-view">
      <div className="table-controls" role="search" aria-label="Filter squads">
        <label>Find a squad <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Scopus" /></label>
        <label>Cluster <select value={cl} onChange={(e) => setCl(e.target.value)}><option value="">All</option>{[...data.clusters, ...data.zones].map((c) => <option key={c.id}>{c.name}</option>)}</select></label>
        <label>Outcome <select value={oc} onChange={(e) => setOc(e.target.value)}><option value="">All</option>{data.outcomes.map((o) => <option key={o.id} value={o.id}>{o.number}. {o.short}</option>)}<option value="none">No clear outcome yet</option></select></label>
        <label>Grey states <select value={st} onChange={(e) => setSt(e.target.value)}><option value="">Any</option><option value="nodata">Too little data</option><option value="notstarted">Not started</option><option value="nooutcome">No clear outcome</option></select></label>
        <label className="check"><input type="checkbox" checked={attn} onChange={(e) => setAttn(e.target.checked)} /> Any lens needs attention</label>
        <label className="check"><input type="checkbox" checked={dis} onChange={(e) => setDis(e.target.checked)} /> Lenses disagree</label>
        <p className="muted" role="status">{rows.length} of {data.squads.length} squads. Sorting is for finding a squad, not ranking: compare a squad to its own trend.</p>
      </div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Squad table, scrollable">
        <table>
          <caption className="sr-only">All squads, with the four lenses. Illustrative data.</caption>
          <thead><tr>{th('name', 'Squad')}{th('cluster', 'Cluster')}{th('outcome', 'Outcome')}{LENSES.map((l) => th(l, LENS_NAME[l]))}{th('flags', 'Lenses disagree')}</tr></thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id}>
                <th scope="row"><button className="link" onClick={() => onOpen(s.id)}>{s.short}</button></th>
                <td>{clusterName(s)}</td>
                <td>{outcomeById(data, s.outcomeId)?.number ?? '–'}</td>
                {LENSES.map((l) => {
                  const state = stateOf(s, l), sc = scoreOf(s, l)
                  if (state !== 'measured' || sc === null) return <td key={l}><span className={'chip grey ' + state}>{STATE_NAME[state]}</span></td>
                  const c = scale(sc), tr = trendOf(s.trends[l])
                  return <td key={l}><span className="chip" style={{ background: c, color: textOn(c) }}>{band(sc).name}</span> <b>{s.headline[l].short}</b> <span className="muted">{l === 'adoption' ? '' : trendWord(tr)}</span></td>
                })}
                <td>{flagsOf(s, data.config).map((f) => f.title).join(', ') || '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
