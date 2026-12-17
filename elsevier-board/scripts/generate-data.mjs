// Seeded generator for public/data.json. Everything in it is illustrative.
// Run: node scripts/generate-data.mjs   (npm run gen)
// Same seed, same file. Edit the weights in config below (or in the JSON itself:
// the board recomputes "overall" from them when it loads).
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SEED = 20261213
function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const rnd = mulberry32(SEED)
const normal = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) }
const clamp = (x, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x))
const R = Math.round
const slug = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// ---------------------------------------------------------------- config
const config = {
  windowWeeks: 6,
  outcomeScore: { perPercent: 2 }, // internal: seeds the 0-100 share of work on the outcome
}

const outcomes = [
  { id: 'o1', number: 1, name: 'Researchers find the right research faster', short: 'Find research faster', proxy: 'share of finished Jira work linked to this outcome', unit: '%', sub: 'of finished work', lowerIsBetter: true, range: [34, 62] },
  { id: 'o2', number: 2, name: 'Institutions make better-informed research decisions', short: 'Better-informed decisions', proxy: 'share of finished Jira work linked to this outcome', unit: '%', sub: 'of finished work', lowerIsBetter: false, range: [180, 420] },
  { id: 'o3', number: 3, name: 'Research managers see and report everything in one place', short: 'One place to report', proxy: 'share of finished Jira work linked to this outcome', unit: '%', sub: 'of finished work', lowerIsBetter: false, range: [150, 360] },
  { id: 'o4', number: 4, name: 'Research is shared openly and gets seen', short: 'Shared openly, seen', proxy: 'share of finished Jira work linked to this outcome', unit: '%', sub: 'of finished work', lowerIsBetter: false, range: [40, 140] },
  { id: 'o5', number: 5, name: 'Data and content customers can trust', short: 'Data you can trust', proxy: 'share of finished Jira work linked to this outcome', unit: '%', sub: 'of finished work', lowerIsBetter: true, range: [10, 28] },
]
const OUT = Object.fromEntries(outcomes.map((o) => [o.id, o]))

// ---------------------------------------------------------------- layout
const TW = 150, TH = 86, PX = 158, PY = 94, PAD = 18, HEAD = 54, FOOT = 18
const boxW = (cols) => cols * PX - 8 + PAD * 2
const boxH = (rows) => rows * PY - 8 + HEAD + FOOT
const GAP = 28, M = 24
const BAND = 108
const rowA = M + BAND + GAP, rowB = rowA + boxH(3) + GAP, rowC = rowB + boxH(3) + GAP
const colB2 = M + boxW(4) + GAP
const clusterDefs = [
  { id: 'search', name: 'Search and Discovery', blurb: 'Scopus search, author and affiliation profiles, and Scopus AI. The big one.', products: ['Scopus', 'Scopus AI'], cols: 6, rows: 3, x: M, y: rowA, outcome: 'o1' },
  { id: 'analytics', name: 'Research Analytics', blurb: 'SciVal and the analytics behind institutional benchmarking.', products: ['SciVal'], cols: 4, rows: 3, x: M + boxW(6) + GAP, y: rowA, outcome: 'o2' },
  { id: 'pure', name: 'Research Management', blurb: 'Pure: research information management for institutions.', products: ['Pure'], cols: 4, rows: 3, x: M, y: rowB, outcome: 'o3' },
  { id: 'reading', name: 'Reading and Library', blurb: 'ScienceDirect and Mendeley: where researchers read and organise.', products: ['ScienceDirect', 'Mendeley'], cols: 4, rows: 3, x: colB2, y: rowB, outcome: 'o1' },
  { id: 'content', name: 'Content and Data Quality', blurb: 'The pipelines and metadata everything else stands on.', products: ['Content platform', 'Metadata'], cols: 3, rows: 3, x: colB2 + boxW(4) + GAP, y: rowB, outcome: 'o5' },
  { id: 'open', name: 'Open Research', blurb: 'SSRN, preprints and open publishing tools.', products: ['SSRN', 'Mendeley Data'], cols: 4, rows: 2, x: M, y: rowC, outcome: 'o4' },
  { id: 'funding', name: 'Funding and Policy', blurb: 'Funding Institutional and Overton: funders and policy makers.', products: ['Funding Institutional', 'Overton'], cols: 2, rows: 2, x: colB2, y: rowC, outcome: 'o2' },
  { id: 'impact', name: 'Impact and Metrics', blurb: 'PlumX and Impact AI.', products: ['PlumX', 'Impact AI'], cols: 2, rows: 2, x: colB2 + boxW(2) + GAP, y: rowC, outcome: 'o4' },
  { id: 'reaxys', name: 'Chemistry', blurb: 'Reaxys.', products: ['Reaxys'], cols: 2, rows: 1, x: colB2 + 2 * (boxW(2) + GAP), y: rowC, outcome: 'o5' },
]
const zoneDefs = [
  { id: 'corner', name: 'No clear outcome yet', blurb: 'Squads with no outcome mapped. That is a finding in itself, not a fault.', cols: 2, rows: 2, x: M + boxW(6) + GAP + boxW(4) + GAP, y: rowA },
  { id: 'solo', name: 'Solo squads', blurb: 'Platform and shared services, outside any cluster.', cols: 2, rows: 2, x: colB2 + 3 * (boxW(2) + GAP), y: rowC },
]
const WORLD_W = colB2 + 3 * (boxW(2) + GAP) + boxW(2) + M
const WORLD_H = rowC + boxH(2) + M
const OUTCOME_KEY = { x: M, y: M, w: WORLD_W - 2 * M, h: BAND }

// ---------------------------------------------------------------- blobs (hand-made rounded shapes, deterministic)
function blobPath(x, y, w, h, seedOffset) {
  const r = rnd // consume rng deterministically
  const pts = []
  const n = Math.max(10, Math.round((w + h) / 70))
  const per = 2 * (w + h)
  const rad = 56
  const at = (d) => {
    d = ((d % per) + per) % per
    if (d < w) return [x + d, y]
    d -= w; if (d < h) return [x + w, y + d]
    d -= h; if (d < w) return [x + w - d, y + h]
    d -= w; return [x, y + h - d]
  }
  for (let i = 0; i < n; i++) {
    const d = (per / n) * i + seedOffset
    let [px, py] = at(d)
    const j = 3 + r() * 6
    const cx = x + w / 2, cy = y + h / 2
    const dx = px - cx, dy = py - cy, L = Math.hypot(dx, dy) || 1
    const sign = r() < 0.5 ? -1 : 1
    pts.push([px + (dx / L) * j * sign * 0.6, py + (dy / L) * j * sign * 0.6])
  }
  // pull the four corners in a little so the shape reads as a blob, not a rectangle
  const cxm = x + w / 2, cym = y + h / 2
  const rounded = pts.map(([px, py]) => {
    const ex = Math.abs(px - cxm) / (w / 2), ey = Math.abs(py - cym) / (h / 2)
    const corner = Math.min(ex, ey) > 0.9 ? 1 : 0
    return corner ? [px + (cxm - px) * (rad / Math.max(w, h)) * 0.45, py + (cym - py) * (rad / Math.max(w, h)) * 0.45] : [px, py]
  })
  let d = ''
  const m = rounded.length
  for (let i = 0; i < m; i++) {
    const p0 = rounded[(i - 1 + m) % m], p1 = rounded[i], p2 = rounded[(i + 1) % m], p3 = rounded[(i + 2) % m]
    if (i === 0) d += `M${p1[0].toFixed(1)},${p1[1].toFixed(1)}`
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`
  }
  return d + 'Z'
}

function roundRect(x, y, w, h, r) { return `M${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x + r}Q${x},${y + h} ${x},${y + h - r}V${y + r}Q${x},${y} ${x + r},${y}Z` }

// ---------------------------------------------------------------- squads
// Profiles give each cluster a deliberate shape. `st` entries are the seeded stories.
const profile = {
  search:    { o: [9, 9],  d: [68, 11], a: 2.2, h: [72, 10] },
  analytics: { o: [4, 11], d: [58, 13], a: 1.7, h: [60, 13] },
  pure:      { o: [-3, 8], d: [50, 12], a: 1.0, h: [48, 14] },
  reading:   { o: [0, 11], d: [56, 14], a: 1.5, h: [58, 14] },
  content:   { o: [5, 9],  d: [58, 11], a: 0.0, h: [56, 12] },
  open:      { o: [8, 9],  d: [62, 11], a: 1.9, h: [64, 11] },
  funding:   { o: [3, 7],  d: [56, 9],  a: 1.4, h: [58, 10] },
  impact:    { o: [5, 8],  d: [58, 10], a: 1.5, h: [60, 10] },
  reaxys:    { o: [6, 6],  d: [60, 8],  a: 1.3, h: [62, 8] },
  solo:      { o: [4, 8],  d: [62, 10], a: 1.8, h: [66, 10] },
  corner:    { o: [0, 0],  d: [60, 10], a: 1.6, h: [60, 10] },
}

// [name, zone/cluster, outcome, story]. story fields: o delta%, d delivery, a [sdd,emu,ai], h hygiene, drift {o,d,a}, state overrides, tags, text
const sq = (name, c, o = undefined, st = {}) => ({ name, c, o, st })
const rows = [
  // Search and Discovery (16): big, mostly strong, one deep red
  sq('Scopus Search squad', 'search'), sq('Scopus Query Builder squad', 'search'), sq('Scopus Results and Filters squad', 'search'),
  sq('Scopus Author Profiles squad', 'search', 'o1', { o: -18, d: 17, a: [1, 0, 1], h: 24, drift: { o: -10, d: -16, a: -4 }, tag: 'deepred',
    reason: (m) => `Only ${m.linked}% of finished work is linked to the outcome, it is still falling, and cycle time is up ${m.leadUp}% over six weeks.`,
    action: 'Pair with the squad on slicing work smaller so something ships every week, and link the work to the outcome.' }),
  sq('Scopus Affiliation Profiles squad', 'search'), sq('Scopus Document Details squad', 'search'),
  sq('Scopus Alerts and Export squad', 'search', 'o1', { o: -3, d: 86, a: [2, 2, 2], h: 78, drift: { o: -1, d: 4, a: 3 }, tag: 'busy',
    reason: (m) => `Delivery is strong (ships every ${m.freq} days, ${m.lead} days from started to live) but only ${m.linked}% of finished work is linked to the outcome, and that has not moved in six weeks.`,
    action: 'Ask which outcome each epic serves. Link or retire the work that has no outcome, and watch the six-week trend.' }),
  sq('Scopus AI Answers squad', 'search', 'o1', { a: [3, 2, 3], o: 18, d: 72 }), sq('Scopus AI Source Grounding squad', 'search', 'o1', { a: [2, 2, 3], d: 55, o: 6 }),
  sq('Scopus AI Evaluation squad', 'search', 'o1', { a: [3, 3, 3], o: 12 }),
  sq('Relevance Ranking squad', 'search', 'o1', { o: 21, d: 74 }), sq('Search Indexing squad', 'search'), sq('Search Quality Measurement squad', 'search'),
  sq('Scopus API and Integrations squad', 'search'), sq('Discovery Recommendations squad', 'search'),
  sq('Scopus Access and Entitlements squad', 'search', 'o1', { state: { adoption: 'nodata' } }),

  // Research Analytics (11): mixed-good, one fragile
  sq('SciVal Benchmarking squad', 'analytics', 'o2', { o: 14, d: 66, a: [2, 2, 2] }),
  sq('SciVal Overview and Reporting squad', 'analytics'), sq('SciVal Topics and Trends squad', 'analytics'), sq('SciVal Collaboration squad', 'analytics'),
  sq('SciVal Data Feeds squad', 'analytics', 'o2', { o: 15, d: 21, a: [1, 1, 1], h: 55, drift: { o: 3, d: -9, a: 1 }, tag: 'fragile',
    reason: (m) => `Most of its work is on the outcome (${m.linked}%), but delivery is red: ${m.lead} days from started to live and ${m.pred}% of planned work finished.`,
    action: 'Look at where work waits (the Jira board and open pull requests), then slice releases smaller.' }),
  sq('SciVal Metrics Engine squad', 'analytics'), sq('SciVal Exports and APIs squad', 'analytics'), sq('SciVal Research Performance squad', 'analytics'),
  sq('SciVal Institutional Setup squad', 'analytics'), sq('SciVal Usage Analytics squad', 'analytics'),

  // Research Management / Pure (10): visibly redder: several poor on all three
  sq('Pure Research Outputs squad', 'pure', 'o3', { o: -22, d: 24, a: [1, 0, 0], h: 27, drift: { o: -6, d: -7, a: 0 } }),
  sq('Pure Profiles squad', 'pure', 'o3', { o: -14, d: 33, a: [1, 1, 0], h: 33, drift: { o: -3, d: -5, a: 1 } }),
  sq('Pure Projects and Awards squad', 'pure', 'o3', { o: -19, d: 26, a: [0, 1, 0], h: 29, drift: { o: -5, d: -6, a: 0 } }),
  sq('Pure Reporting squad', 'pure', 'o3', { o: -16, d: 31, a: [1, 1, 0], h: 36, drift: { o: -4, d: -4, a: 2 } }),
  sq('Pure Integrations squad', 'pure', 'o3', { thru: 15, o: -6, d: 83, a: [1, 1, 1], h: 12, drift: { o: -1, d: 3, a: 0 }, tag: 'hygiene',
    reason: (m) => `Very high throughput (${m.thru} items a week, ships every ${m.freq} days) but only ${m.linked}% of finished work is linked to an outcome, so the busy work cannot be tied to what customers see.`,
    action: 'Agree one convention in Jira or Azure DevOps: every epic links to an outcome. Tidy the stale backlog together in one working session.' }),
  sq('Pure Data Import squad', 'pure', 'o3', { o: -25, d: 19, a: [0, 1, 0], h: 22, drift: { o: -8, d: -9, a: 0 } }),
  sq('Pure Portal squad', 'pure', 'o3', { o: -2, d: 53, a: [1, 1, 1] }),
  sq('Pure Assessment Reporting squad', 'pure', 'o3', { o: -21, d: 28, a: [1, 0, 1], h: 30, drift: { o: -6, d: -5, a: 0 } }),
  sq('Pure Admin and Permissions squad', 'pure', 'o3', { o: 6, d: 61, a: [2, 1, 1] }),
  sq('Pure Cloud Migration squad', 'pure', 'o3', { o: -9, a: [1, 1, 0], state: { delivery: 'nodata' } }),

  // Reading and Library (10)
  sq('ScienceDirect Article Reader squad', 'reading'), sq('ScienceDirect Search and Browse squad', 'reading'), sq('ScienceDirect Access and Entitlements squad', 'reading'),
  sq('ScienceDirect Accessibility squad', 'reading'), sq('ScienceDirect Recommendations squad', 'reading'),
  sq('ScienceDirect Personalisation squad', 'reading', 'o1', { o: -8, d: 78, a: [2, 2, 3], h: 70, drift: { o: -2, d: 3, a: 2 }, tag: 'busy',
    reason: (m) => `Ships every ${m.freq} days, but only ${m.linked}% of finished work is linked to the outcome.`,
    action: 'Link each personalisation epic to an outcome before it starts, and retire the ones nobody can link.' }),
  sq('Mendeley Reference Manager squad', 'reading'), sq('Mendeley Library Sync squad', 'reading'),
  sq('Mendeley Catalog squad', 'reading', 'o1', { state: { outcomes: 'nodata', delivery: 'nodata', adoption: 'nodata' }, tag: 'lowdata', note: 'Formed four weeks ago, so fewer than the six weeks of history the board needs. Better no colour than a wrong one.',
    reason: () => 'This squad formed four weeks ago, so there is not enough history for a six-week trend yet.', action: 'Nothing yet. Connect its Jira project and GitHub repos this week, and it will colour in by itself.' }),
  sq('Mendeley Web Importer squad', 'reading'), sq('Mendeley Institutional squad', 'reading', 'o3'),

  // Content and Data Quality (9): adoption is early, mostly not started
  sq('Content Ingestion squad', 'content', 'o5', { a: [0, 0, 0] }), sq('Metadata Quality squad', 'content', 'o5', { a: [1, 1, 0] }), sq('Reference Matching squad', 'content', 'o5', { a: [0, 0, 0] }),
  sq('Content Enrichment squad', 'content', 'o5', { a: [0, 0, 0] }), sq('Subject Classification squad', 'content', 'o5', { a: [0, 0, 0] }),
  sq('Author Disambiguation squad', 'content', 'o5', { a: [0, 0, 0], d: 38, o: -2, drift: { o: -2, d: -3, a: 0 } }), sq('Data Quality Monitoring squad', 'content', 'o5', { a: [1, 1, 1] }),
  sq('Rights and Licensing Data squad', 'content', 'o5', { a: [0, 0, 0] }), sq('Content API squad', 'content', 'o5', { a: [0, 0, 0] }),

  // Open Research (8)
  sq('SSRN Submissions squad', 'open'), sq('SSRN Discovery squad', 'open'), sq('SSRN Author Dashboard squad', 'open'),
  sq('SSRN Moderation Tools squad', 'open', 'o4', { o: -11, d: 58, a: [3, 2, 3], h: 82, drift: { o: -2, d: 2, a: 2 }, tag: 'practice',
    reason: (m) => `Steady delivery (${m.lead} days from started to live), but only ${m.linked}% of finished work is linked to the outcome.`,
    action: 'Keep shipping steadily, and point the next epics at the outcome: choose the one moderation change most likely to get submissions seen sooner.' }),
  sq('SSRN Integrations squad', 'open'), sq('Preprint Linking squad', 'open'), sq('Open Access Publishing Tools squad', 'open'), sq('Research Data Sharing squad', 'open'),

  // small clusters
  sq('Funding Institutional squad', 'funding'), sq('Overton Policy Citations squad', 'funding'), sq('Overton Data Pipeline squad', 'funding'),
  sq('PlumX Metrics squad', 'impact', 'o4'), sq('PlumX Embeds squad', 'impact', 'o4'), sq('Impact AI squad', 'impact', 'o2', { a: [2, 2, 3], o: 10 }),
  sq('Reaxys Search and Reactions squad', 'reaxys', 'o5'), sq('Reaxys Data Curation squad', 'reaxys', 'o5', { state: { outcomes: 'nodata' }, note: 'The outcome measure is not instrumented yet.' }),

  // solo
  sq('Platform Engineering squad', 'solo', 'o1', { d: 70, a: [2, 3, 2] }),
  sq('Data Platform squad', 'solo', 'o5', { o: -4, d: 41, a: [1, 2, 1], h: 55, drift: { o: -3, d: -5, a: 1 }, tag: 'hub',
    reason: (m) => `Mid-range delivery (${m.lead} days from started to live), and many other squads wait on its requests.`,
    action: 'Make the queue visible on the Jira board, agree the top three requests, and tell the waiting squads the order.' }),
  sq('Identity and Access squad', 'solo', 'o3', { d: 66, a: [1, 3, 1] }), sq('Observability and SRE squad', 'solo', 'o5', { d: 68, a: [2, 2, 3] }),
  // corner: no outcome mapped
  sq('Developer Experience squad', 'corner', null, { d: 72, a: [2, 3, 3], h: 74 }), sq('Design System squad', 'corner', null, { d: 64, a: [1, 2, 1] }),
  sq('Experimentation Platform squad', 'corner', null, { d: 50, a: [1, 1, 0] }), sq('Release Engineering squad', 'corner', null, { d: 59, a: [1, 3, 1] }),
]

// ---------------------------------------------------------------- build
const clusters = clusterDefs.map((c) => ({
  id: c.id, name: c.name, blurb: c.blurb, products: c.products, kind: 'cluster',
  x: c.x, y: c.y, w: boxW(c.cols), h: boxH(c.rows), cols: c.cols, rows: c.rows,
  blob: roundRect(c.x - 8, c.y - 8, boxW(c.cols) + 16, boxH(c.rows) + 16, 26),
}))
const zones = zoneDefs.map((z) => ({ id: z.id, name: z.name, blurb: z.blurb, kind: z.id, x: z.x, y: z.y, w: boxW(z.cols), h: boxH(z.rows), cols: z.cols, rows: z.rows }))
const boxes = Object.fromEntries([...clusters, ...zones].map((b) => [b.id, b]))

const series = (target, drift, sd = 2.2) => {
  const raw = Array.from({ length: 6 }, (_, i) => target + drift * ((i - 2.5) / 5) + normal() * sd)
  const m = raw.reduce((a, b) => a + b, 0) / 6
  const adj = raw.map((v) => clamp(R(v + (target - m))))
  let diff = target * 6 - adj.reduce((a, b) => a + b, 0)
  for (let i = 0; diff !== 0 && i < 60; i++) { const k = i % 6; const step = Math.sign(diff); const nv = clamp(adj[k] + step); if (nv !== adj[k]) { adj[k] = nv; diff -= step } }
  return adj
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
const trendOf = (s) => { const d = mean(s.slice(3)) - mean(s.slice(0, 3)); return d >= 3 ? 'up' : d <= -3 ? 'down' : 'flat' }

const squads = []
const perBox = {}
for (const r of rows) {
  const box = boxes[r.c]
  const idx = (perBox[r.c] = (perBox[r.c] ?? 0))
  perBox[r.c]++
  const col = idx % box.cols, row = Math.floor(idx / box.cols)
  const x = box.x + PAD + col * PX, y = box.y + HEAD + row * PY
  const isCluster = clusters.some((c) => c.id === r.c)
  const zone = isCluster ? 'cluster' : r.c
  const clusterId = isCluster ? r.c : null
  const cdef = clusterDefs.find((c) => c.id === r.c)
  const outcomeId = r.o === null ? null : (r.o ?? cdef?.outcome ?? null)
  const p = profile[r.c]
  const st = r.st
  const name = r.name
  const short = name.replace(/ squad$/, '')
  const id = slug(short)

  // outcomes lens: share of the squad's finished Jira work that links to its outcome (0-100)
  const states = { outcomes: 'measured', delivery: 'measured', adoption: 'measured' }
  if (outcomeId === null) states.outcomes = 'nooutcome'
  Object.assign(states, st.state ?? {})
  const delta = st.o ?? R(p.o[0] + normal() * p.o[1])
  const sO = clamp(R(50 + config.outcomeScore.perPercent * delta), 4, 96)

  // delivery lens: three plain parts, from Jira and GitHub
  const dBase = st.d ?? clamp(R(p.d[0] + normal() * p.d[1]), 8, 96)
  const [pf, pl, pp] = [0, 1, 2].map(() => clamp(R(dBase + normal() * 6)))
  const inv = (s) => (100 - s) / 100
  const freq = Math.max(1, R(1.5 * Math.pow(21 / 1.5, inv(pf))))          // GitHub: days between production deploys
  const lead = Math.max(2, R(3 * Math.pow(45 / 3, inv(pl))))              // Jira + GitHub: ticket started to live
  const pred = R(95 - 55 * inv(pp))                                        // Jira: planned work finished
  const sD = R((pf + pl + pp) / 3)
  const throughput = st.thru ?? R(4 + rnd() * 11)
  const drift = st.drift ?? { o: R(normal() * 5), d: R(normal() * 6), a: R(normal() * 4) }
  const leadUp = clamp(R(-drift.d * 2.6), -40, 60)

  // adoption lens: three practices (0 not started .. 3 embedded) plus Jira tidiness
  const steps = st.a ?? [0, 1, 2].map(() => clamp(R(p.a + normal() * 0.8), 0, 3))
  const [sdd, emu, ai] = steps
  const hyg = clamp(R(st.h ?? p.h[0] + normal() * p.h[1]))
  const stepSum = sdd + emu + ai
  if (stepSum === 0 && states.adoption === 'measured') states.adoption = 'notstarted'
  const sA = R(0.7 * (stepSum / 9) * 100 + 0.3 * hyg)
  const avgStep = (sdd + emu + ai + (hyg / 100) * 3) / 4
  const stepIdx = stepSum === 0 ? 0 : Math.max(1, Math.min(3, R(avgStep)))
  const stepLabel = ['Not started', 'Trying', 'Practising', 'Embedded'][stepIdx]
  const W4 = ['not started', 'trying', 'practising', 'embedded']

  const sc = { adoption: states.adoption === 'measured' ? sA : null, outcomes: states.outcomes === 'measured' ? sO : null, delivery: states.delivery === 'measured' ? sD : null }
  const tr = {
    outcomes: sc.outcomes === null ? [] : series(sc.outcomes, drift.o),
    delivery: sc.delivery === null ? [] : series(sc.delivery, drift.d),
    adoption: sc.adoption === null ? [] : series(sc.adoption, drift.a),
  }
  const m = { hyg, linked: sO, freq, lead, pred, leadUp: Math.abs(leadUp), thru: throughput, delivery: sD < 45 ? 'amber' : 'steady' }

  const headline = {
    outcomes: outcomeId ? { short: `${sO}%`, sub: 'work on outcome', long: `${sO}% of finished work is linked to its outcome` } : { short: '', sub: '', long: '' },
    delivery: { short: `${lead} d`, sub: 'started to live', long: `${lead} days from started to live, ships every ${freq} day${freq === 1 ? '' : 's'}, ${pred}% of planned work finished` },
    adoption: { short: stepLabel, sub: 'SDD · EMU · AI', long: `${stepLabel}: spec-driven development ${W4[sdd]}, GitHub EMU ${W4[emu]}, AI tooling ${W4[ai]}, Jira tidiness ${hyg} out of 100` },
  }

  // reason + action
  let reason, action
  if (st.reason) { reason = st.reason(m); action = st.action }
  else if (states.outcomes === 'nooutcome') { reason = 'No outcome is linked to this squad yet, so it cannot be scored on outcomes.'; action = 'Ask the squad which outcome its work serves. If none, that is useful to know. If one, link its epics and it joins the board.' }
  else if (sc.outcomes !== null && sc.outcomes < 40) {
    reason = `Only ${sO}% of finished work is linked to the outcome${sc.delivery !== null && sc.delivery < 45 ? `, and cycle time is ${lead} days` : ''}.`
    action = sc.delivery !== null && sc.delivery < 45 ? 'Pair with the squad on slicing work smaller, then look at what is queued behind other teams.' : 'Look at what the squad is working on against the outcome, and link or retire the rest.'
  } else if (sc.outcomes !== null && sc.outcomes >= 62) {
    reason = `${sO}% of finished work is linked to the outcome${sc.delivery !== null && sc.delivery >= 62 ? `, and the squad ships every ${freq} days` : ''}.`
    action = 'Nothing to fix. Ask what the squad would pass on to its neighbours.'
  } else {
    reason = `Mixed: ${sO}% of finished work is linked to the outcome, and delivery is ${sc.delivery === null ? 'not measured' : sc.delivery >= 60 ? 'steady' : 'uneven'}.`
    action = 'Look at where work waits. The smallest change that shortens cycle time is usually slicing work smaller.'
  }
  if (states.outcomes === 'nodata' && !st.reason) { reason = st.note ?? 'Not enough data for a six-week trend, so no colour.'; action = 'Connect the missing data source, then it colours in.' }

  squads.push({
    id, name, short, clusterId, zone, outcomeId, x, y, w: TW, h: TH,
    state: states, scores: sc, trends: tr,
    headline,
    flow: { releaseEveryDays: freq, leadTimeDays: lead, leadTimeChangePct: leadUp, throughputPerWeek: throughput, plannedFinishedPct: pred },
    adoption: { sdd, emu, aiFluency: ai, step: stepIdx, stepLabel, jiraTidiness: hyg },
    reason, suggestedAction: action,
    tags: st.tag ? [st.tag] : [], note: st.note ?? null,
  })
}

// tech health lens: a second pass on its own seeded stream, so adding it never moves the other lenses' numbers.
// Four plain measures, all from GitHub and Jira: open high/critical security alerts (Dependabot), CI pass rate (GitHub Actions),
// median age of open pull requests, and bugs open for over 30 days (Jira). Score = average of the four part scores.
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }
for (const s of squads) {
  const r = mulberry32(SEED + hashStr(s.id))
  const nrm = () => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) }
  const base = s.scores.delivery ?? 58
  const tBase = clamp(R(base * 0.6 + 24 + nrm() * 12), 6, 96)
  const [pa, pc, pr, pb] = [0, 1, 2, 3].map(() => clamp(R(tBase + nrm() * 8)))
  const inv = (x) => (100 - x) / 100
  const alerts = R(0.5 + 15 * Math.pow(inv(pa), 1.4))
  const ciPassPct = R(99 - 38 * inv(pc))
  const prAgeDays = Math.max(1, R(1 + 11 * inv(pr)))
  const oldBugs = R(22 * inv(pb) * inv(pb) + inv(pb) * 4)
  const score = R((pa + pc + pr + pb) / 4)
  const nodata = s.state.delivery === 'nodata'
  s.state.tech = nodata ? 'nodata' : 'measured'
  s.scores.tech = nodata ? null : score
  const drift = R(nrm() * 5)
  const raw = Array.from({ length: 6 }, (_, i) => score + drift * ((i - 2.5) / 5) + nrm() * 2.2)
  const m = raw.reduce((a, b) => a + b, 0) / 6
  const adj = raw.map((v) => clamp(R(v + (score - m))))
  let diff = score * 6 - adj.reduce((a, b) => a + b, 0)
  for (let i = 0; diff !== 0 && i < 60; i++) { const k = i % 6; const step = Math.sign(diff); const nv = clamp(adj[k] + step); if (nv !== adj[k]) { adj[k] = nv; diff -= step } }
  s.trends.tech = nodata ? [] : adj
  s.headline.tech = { short: `${alerts} ${alerts === 1 ? 'alert' : 'alerts'}`, sub: 'open security alerts', long: `${alerts} open high or critical security alerts, ${ciPassPct}% of builds pass, open pull requests are ${prAgeDays} days old, ${oldBugs} bugs open over 30 days` }
  s.tech = { alerts, ciPassPct, prAgeDays, oldBugs }
}

const byId = Object.fromEntries(squads.map((s) => [s.id, s]))

const data = {
  meta: { title: 'A&G STMJ Technology squad board', note: 'Everything here is illustrative: squad grouping, squad names, products per squad and every number are guesses, to be corrected with the people who know.', seed: SEED, generated: 'seeded; same seed gives the same file', world: { w: WORLD_W, h: WORLD_H }, outcomeKey: OUTCOME_KEY, tile: { w: TW, h: TH } },
  config,
  outcomes: outcomes.map(({ range, ...o }) => o),
  clusters, zones, squads,
}
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../public/data.json')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify(data))
// summary
console.log(`squads: ${squads.length}, clusters: ${clusters.length}, world ${WORLD_W}x${WORLD_H}`)
for (const c of clusters) { const l = squads.filter((s) => s.clusterId === c.id); const v = (k) => l.filter((s) => s.scores[k] !== null).map((s) => s.scores[k]); console.log(c.id.padEnd(10), String(l.length).padStart(2), 'outcomes', R(mean(v('outcomes'))), 'delivery', R(mean(v('delivery')))) }
console.log('wrote', out, (JSON.stringify(data).length / 1024).toFixed(0) + ' KB')
