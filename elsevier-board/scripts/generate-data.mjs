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
  weights: { outcomes: 0.5, delivery: 0.3, adoption: 0.2 },
  redBelow: 35,            // a lens score under this counts as "red"
  goodAtLeast: 60,         // and at or over this as "good"
  allRedCap: 14,           // red on all three lenses: overall is pushed to at most this (deepest red)
  allRedFactor: 0.5,
  oneRedRange: [40, 55],   // red on one lens, good on the other two: overall is held in this band (mid-scale)
  stripesBelow: 20,        // diagonal stripes on tiles scoring under this
  worstFactor: 4,          // cluster shade: weight = 1 + worstFactor * ((100 - score) / 100)^2
  outcomeScore: { perPercent: 2 }, // outcomes score = 50 + 2.5 x (% better than own target)
  disagree: { fragile: { deliveryBelow: 40, outcomesAtLeast: 60 }, busy: { deliveryAtLeast: 72, outcomesAtMost: 46 }, practice: { adoptionAtLeast: 70, outcomesBelow: 36 } },
}

const outcomes = [
  { id: 'o1', number: 1, name: 'Researchers find the right research faster', short: 'Find research faster', proxy: 'median time to relevant result (with search success rate alongside)', unit: 's', sub: 'to relevant result', lowerIsBetter: true, range: [34, 62] },
  { id: 'o2', number: 2, name: 'Institutions make better-informed research decisions', short: 'Better-informed decisions', proxy: 'institutions using SciVal benchmarking monthly', unit: '', sub: 'institutions / month', lowerIsBetter: false, range: [180, 420] },
  { id: 'o3', number: 3, name: 'Research managers see and report everything in one place', short: 'One place to report', proxy: 'institutions reporting from Pure monthly', unit: '', sub: 'institutions / month', lowerIsBetter: false, range: [150, 360] },
  { id: 'o4', number: 4, name: 'Research is shared openly and gets seen', short: 'Shared openly, seen', proxy: 'preprint and article views per submission', unit: '', sub: 'views / submission', lowerIsBetter: false, range: [40, 140] },
  { id: 'o5', number: 5, name: 'Data and content customers can trust', short: 'Data you can trust', proxy: 'data quality issues per release', unit: '', sub: 'issues / release', lowerIsBetter: true, range: [10, 28] },
]
const UNIT = { o1: 's', o2: 'inst.', o3: 'inst.', o4: 'views', o5: 'issues' }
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
    reason: (m) => `Red on all three: time to relevant result is ${m.absDelta}% behind target and still slipping, lead time is up ${m.leadUp}% over six weeks with ${m.slipped} releases slipped, and the new practices have barely started.`,
    action: 'Pair with the squad on slicing work smaller so something ships every week, then agree with Author Disambiguation which profile-merge fixes come first.',
    dep: [['content-author-disambiguation', 'Needs merge rules before profile fixes can ship', 'blocked'], ['data-platform', 'Waiting on a new identifier table', 'blocked']] }),
  sq('Scopus Affiliation Profiles squad', 'search'), sq('Scopus Document Details squad', 'search'),
  sq('Scopus Alerts and Export squad', 'search', 'o1', { o: -3, d: 86, a: [2, 2, 2], h: 78, drift: { o: -1, d: 4, a: 3 }, tag: 'busy',
    reason: (m) => `Delivery is strong (ships every ${m.freq} days, ${m.lead} days to users) but the outcome is flat: time to relevant result is ${m.absDelta}% behind target and has not moved in six weeks.`,
    action: 'Ask what the team is shipping that researchers can feel. Trade two small features for one change aimed at the outcome, and check it in the next six-week trend.' }),
  sq('Scopus AI Answers squad', 'search', 'o1', { a: [3, 2, 3], o: 18, d: 72 }), sq('Scopus AI Source Grounding squad', 'search', 'o1', { a: [2, 2, 3], d: 55, o: 6 }),
  sq('Scopus AI Evaluation squad', 'search', 'o1', { a: [3, 3, 3], o: 12 }),
  sq('Relevance Ranking squad', 'search', 'o1', { o: 21, d: 74 }), sq('Search Indexing squad', 'search'), sq('Search Quality Measurement squad', 'search'),
  sq('Scopus API and Integrations squad', 'search'), sq('Discovery Recommendations squad', 'search'),
  sq('Scopus Access and Entitlements squad', 'search', 'o1', { state: { adoption: 'nodata' } }),

  // Research Analytics (11): mixed-good, one fragile
  sq('SciVal Benchmarking squad', 'analytics', 'o2', { o: 14, d: 66, a: [2, 2, 2] }),
  sq('SciVal Overview and Reporting squad', 'analytics'), sq('SciVal Topics and Trends squad', 'analytics'), sq('SciVal Collaboration squad', 'analytics'),
  sq('SciVal Data Feeds squad', 'analytics', 'o2', { o: 15, d: 21, a: [1, 1, 1], h: 55, drift: { o: 3, d: -9, a: 1 }, tag: 'fragile',
    reason: (m) => `Fragile: institutions still use benchmarking (${m.absDelta}% ahead of target), but delivery is red: ${m.cfr}% of changes fail and ${m.slipped} releases slipped in six weeks.`,
    action: 'Unblock the dependency on the Data Platform squad for the feed schema, then pair on smaller releases so a failed change costs hours, not a sprint.',
    dep: [['data-platform', 'Feed schema change is queued behind other work', 'blocked']] }),
  sq('SciVal Metrics Engine squad', 'analytics'), sq('SciVal Exports and APIs squad', 'analytics'), sq('SciVal Research Performance squad', 'analytics'),
  sq('SciVal Institutional Setup squad', 'analytics'), sq('SciVal Usage Analytics squad', 'analytics'),

  // Research Management / Pure (10): visibly redder: several poor on all three
  sq('Pure Research Outputs squad', 'pure', 'o3', { o: -22, d: 24, a: [1, 0, 0], h: 27, drift: { o: -6, d: -7, a: 0 } }),
  sq('Pure Profiles squad', 'pure', 'o3', { o: -14, d: 33, a: [1, 1, 0], h: 33, drift: { o: -3, d: -5, a: 1 } }),
  sq('Pure Projects and Awards squad', 'pure', 'o3', { o: -19, d: 26, a: [0, 1, 0], h: 29, drift: { o: -5, d: -6, a: 0 } }),
  sq('Pure Reporting squad', 'pure', 'o3', { o: -16, d: 31, a: [1, 1, 0], h: 36, drift: { o: -4, d: -4, a: 2 } }),
  sq('Pure Integrations squad', 'pure', 'o3', { thru: 15, o: -6, d: 83, a: [1, 1, 1], h: 12, drift: { o: -1, d: 3, a: 0 }, tag: 'hygiene',
    reason: (m) => `Very high throughput (${m.thru} items a week, ships every ${m.freq} days) but work tracking is untidy: ${m.stale}% of tickets stale and only ${m.epicMap}% of epics mapped to an outcome, so the busy work cannot be tied to what customers see.`,
    action: 'Agree three Jira or Azure DevOps conventions (issue types, statuses, epic to outcome link) and tidy the stale backlog together in one working session.' }),
  sq('Pure Data Import squad', 'pure', 'o3', { o: -25, d: 19, a: [0, 1, 0], h: 22, drift: { o: -8, d: -9, a: 0 }, dep: [['data-platform', 'Import jobs wait on shared pipeline capacity', 'blocked']] }),
  sq('Pure Portal squad', 'pure', 'o3', { o: -2, d: 53, a: [1, 1, 1] }),
  sq('Pure Assessment Reporting squad', 'pure', 'o3', { o: -21, d: 28, a: [1, 0, 1], h: 30, drift: { o: -6, d: -5, a: 0 } }),
  sq('Pure Admin and Permissions squad', 'pure', 'o3', { o: 6, d: 61, a: [2, 1, 1] }),
  sq('Pure Cloud Migration squad', 'pure', 'o3', { o: -9, a: [1, 1, 0], state: { delivery: 'nodata' } }),

  // Reading and Library (10)
  sq('ScienceDirect Article Reader squad', 'reading'), sq('ScienceDirect Search and Browse squad', 'reading'), sq('ScienceDirect Access and Entitlements squad', 'reading'),
  sq('ScienceDirect Accessibility squad', 'reading'), sq('ScienceDirect Recommendations squad', 'reading'),
  sq('ScienceDirect Personalisation squad', 'reading', 'o1', { o: -8, d: 78, a: [2, 2, 3], h: 70, drift: { o: -2, d: 3, a: 2 }, tag: 'busy',
    reason: (m) => `Busy, not valuable: ships every ${m.freq} days with good practice, but time to relevant result is ${m.absDelta}% behind target and flat.`,
    action: 'Agree the outcome measure for each personalisation feature before it is built, and retire the two that have not moved it.' }),
  sq('Mendeley Reference Manager squad', 'reading'), sq('Mendeley Library Sync squad', 'reading'),
  sq('Mendeley Catalog squad', 'reading', 'o1', { state: { outcomes: 'nodata', delivery: 'nodata', adoption: 'nodata' }, tag: 'lowdata', note: 'Formed four weeks ago, so fewer than the six weeks of history the board needs. Better no colour than a wrong one.',
    reason: () => 'Hatched grey: this squad formed four weeks ago, so there is not enough history for a six-week trend yet.', action: 'Nothing yet. Agree the outcome measure and connect its work tracking this week, and it will colour in by itself.' }),
  sq('Mendeley Web Importer squad', 'reading'), sq('Mendeley Institutional squad', 'reading', 'o3'),

  // Content and Data Quality (9): adoption is early, mostly not started
  sq('Content Ingestion squad', 'content', 'o5', { a: [0, 0, 0] }), sq('Metadata Quality squad', 'content', 'o5', { a: [1, 1, 0] }), sq('Reference Matching squad', 'content', 'o5', { a: [0, 0, 0] }),
  sq('Content Enrichment squad', 'content', 'o5', { a: [0, 0, 0] }), sq('Subject Classification squad', 'content', 'o5', { a: [0, 0, 0] }),
  sq('Author Disambiguation squad', 'content', 'o5', { a: [0, 0, 0], d: 38, o: -2, drift: { o: -2, d: -3, a: 0 } }), sq('Data Quality Monitoring squad', 'content', 'o5', { a: [1, 1, 1] }),
  sq('Rights and Licensing Data squad', 'content', 'o5', { a: [0, 0, 0] }), sq('Content API squad', 'content', 'o5', { a: [0, 0, 0] }),

  // Open Research (8)
  sq('SSRN Submissions squad', 'open'), sq('SSRN Discovery squad', 'open'), sq('SSRN Author Dashboard squad', 'open'),
  sq('SSRN Moderation Tools squad', 'open', 'o4', { o: -11, d: 58, a: [3, 2, 3], h: 82, drift: { o: -2, d: 2, a: 2 }, tag: 'practice',
    reason: (m) => `Good practice, thin payoff: spec-driven work and AI tooling are well adopted, but views per submission are ${m.absDelta}% behind target.`,
    action: 'Keep the practice and point it at the outcome: choose the one moderation change most likely to get submissions seen sooner, and measure that.' }),
  sq('SSRN Integrations squad', 'open'), sq('Preprint Linking squad', 'open'), sq('Open Access Publishing Tools squad', 'open'), sq('Research Data Sharing squad', 'open'),

  // small clusters
  sq('Funding Institutional squad', 'funding'), sq('Overton Policy Citations squad', 'funding'), sq('Overton Data Pipeline squad', 'funding'),
  sq('PlumX Metrics squad', 'impact', 'o4'), sq('PlumX Embeds squad', 'impact', 'o4'), sq('Impact AI squad', 'impact', 'o2', { a: [2, 2, 3], o: 10 }),
  sq('Reaxys Search and Reactions squad', 'reaxys', 'o5'), sq('Reaxys Data Curation squad', 'reaxys', 'o5', { state: { outcomes: 'nodata' }, note: 'The outcome measure is not instrumented yet.' }),

  // solo
  sq('Platform Engineering squad', 'solo', 'o1', { d: 70, a: [2, 3, 2] }),
  sq('Data Platform squad', 'solo', 'o5', { o: -4, d: 41, a: [1, 2, 1], h: 55, drift: { o: -3, d: -5, a: 1 }, tag: 'hub',
    reason: (m) => `Amber, and many others wait on it: delivery is ${m.delivery} and the queue of requests from other squads is growing, so its colour spreads.`,
    action: 'Make the queue visible: list who is waiting on what, agree the top three, and tell those squads the order. Then protect the team from side requests.' }),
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

function overall(o, d, a, w = config.weights) {
  const parts = [['outcomes', o], ['delivery', d], ['adoption', a]].filter(([, v]) => v !== null && v !== undefined)
  if (!parts.length || o === null || o === undefined) return null
  const tw = parts.reduce((s, [k]) => s + w[k], 0)
  let v = parts.reduce((s, [k, x]) => s + w[k] * x, 0) / tw
  let rule = null
  if (parts.length === 3) {
    const reds = parts.filter(([, x]) => x < config.redBelow).length
    const goods = parts.filter(([, x]) => x >= config.goodAtLeast).length
    if (reds === 3) { v = Math.min(v * config.allRedFactor, config.allRedCap); rule = 'allred' }
    else if (reds === 1 && goods === 2) { v = clamp(v, config.oneRedRange[0], config.oneRedRange[1]); rule = 'onered' }
  }
  return { v: R(v), rule }
}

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

  // outcomes
  const states = { outcomes: 'measured', delivery: 'measured', adoption: 'measured' }
  if (outcomeId === null) states.outcomes = 'nooutcome'
  Object.assign(states, st.state ?? {})
  const delta = st.o ?? R(p.o[0] + normal() * p.o[1])
  const sO = clamp(R(50 + config.outcomeScore.perPercent * delta))
  const oDef = outcomeId ? OUT[outcomeId] : null
  const target = oDef ? R(oDef.range[0] + rnd() * (oDef.range[1] - oDef.range[0])) : null
  const actual = oDef ? R(oDef.lowerIsBetter ? target * (1 - delta / 100) : target * (1 + delta / 100)) : null

  // delivery
  const dBase = st.d ?? clamp(R(p.d[0] + normal() * p.d[1]), 8, 96)
  const parts = ['frequency', 'leadTime', 'stability', 'predictability', 'quality'].map(() => clamp(R(dBase + normal() * 6)))
  const [pf, pl, ps, pp, pq] = parts
  const inv = (s) => (100 - s) / 100
  const freq = Math.max(1, R(1.5 * Math.pow(21 / 1.5, inv(pf))))
  const lead = Math.max(2, R(3 * Math.pow(45 / 3, inv(pl))))
  const cfr = R(2 + 30 * Math.pow(inv(ps), 1.2))
  const pred = R(95 - 55 * inv(pp))
  const escaped = +(0.3 + 5.7 * inv(pq)).toFixed(1), rework = R(5 + 30 * inv(pq)), ttf = +(1 + 11 * inv(pq)).toFixed(1)
  const sD = R(mean(parts))
  const throughput = st.thru ?? R(4 + rnd() * 11), wip = R(throughput * (1.1 + 1.6 * inv(sD) + rnd() * 0.5))
  const drift = st.drift ?? { o: R(normal() * 5), d: R(normal() * 6), a: R(normal() * 4) }
  const leadUp = clamp(R(-drift.d * 2.6), -40, 60)
  const slipped = Math.max(0, R((100 - pred) / 14))

  // adoption
  const steps = st.a ?? [0, 1, 2].map(() => clamp(R(p.a + normal() * 0.8), 0, 3))
  const [sdd, emu, ai] = steps
  const hyg = clamp(R(st.h ?? p.h[0] + normal() * p.h[1]))
  const hygParts = {
    consistentTypes: clamp(R(hyg + normal() * 7)), linksToOutcomes: clamp(R(hyg + normal() * 9)),
    stalePct: clamp(R(100 - hyg + normal() * 7)), epicToOutcomePct: clamp(R(hyg + normal() * 9)),
  }
  const stepSum = sdd + emu + ai
  if (stepSum === 0 && states.adoption === 'measured') states.adoption = 'notstarted'
  const sA = R(0.7 * (stepSum / 9) * 100 + 0.3 * hyg)
  const avgStep = (sdd + emu + ai + (hyg / 100) * 3) / 4
  const stepIdx = stepSum === 0 ? 0 : Math.max(1, Math.min(3, R(avgStep)))
  const stepLabel = ['Not started', 'Trying', 'Practising', 'Embedded'][stepIdx]

  const sc = {
    outcomes: states.outcomes === 'measured' ? sO : null,
    delivery: states.delivery === 'measured' ? sD : null,
    adoption: states.adoption === 'measured' ? sA : null,
  }
  const tr = {
    outcomes: sc.outcomes === null ? [] : series(sc.outcomes, drift.o * 2.5 / 2.5 + 0),
    delivery: sc.delivery === null ? [] : series(sc.delivery, drift.d),
    adoption: sc.adoption === null ? [] : series(sc.adoption, drift.a),
  }
  // overall: per-week blend with the same rule, then the score is the six-week mean of that
  let ov = overall(sc.outcomes, sc.delivery, sc.adoption)
  const ovSeries = sc.outcomes === null ? [] : tr.outcomes.map((o, i) => overall(o, sc.delivery === null ? null : tr.delivery[i], sc.adoption === null ? null : tr.adoption[i]).v)
  states.overall = outcomeId === null ? 'nooutcome' : states.outcomes === 'nodata' ? 'nodata' : (states.outcomes === 'measured' ? 'measured' : states.outcomes)
  const scores = { outcomes: sc.outcomes, delivery: sc.delivery, adoption: sc.adoption, overall: states.overall === 'measured' && ov ? ov.v : null }

  const mov = trendOf(tr.outcomes)
  const m = {
    absDelta: Math.abs(delta), delta, freq, lead, cfr, slipped, leadUp: Math.abs(leadUp), thru: throughput, stale: hygParts.stalePct, epicMap: hygParts.epicToOutcomePct,
    delivery: sD < 45 ? 'amber' : 'steady',
  }

  // headline measures
  const sign = delta >= 0 ? '+' : '−'
  const headline = {
    overall: oDef ? { short: `${actual} ${UNIT[oDef.id]}`, sub: oDef.sub, long: `${oDef.proxy}: ${actual}${oDef.unit ? ' ' + oDef.unit : ''} against a target of ${target}` } : { short: '', sub: '', long: '' },
    outcomes: oDef ? { short: `${sign}${Math.abs(delta)}%`, sub: 'vs own target', long: `${oDef.proxy}, ${Math.abs(delta)}% ${delta >= 0 ? 'better than' : 'behind'} its own target` } : { short: '', sub: '', long: '' },
    delivery: { short: `${freq}d · ${lead}d`, sub: 'ships · idea to users', long: `ships every ${freq} day${freq === 1 ? '' : 's'}, ${lead} days from idea to users` },
    adoption: { short: stepLabel, sub: 'SDD · EMU · AI', long: `${stepLabel}: SDD ${['not started', 'trying', 'practising', 'embedded'][sdd]}, GitHub EMU ${['not started', 'trying', 'practising', 'embedded'][emu]}, AI fluency ${['not started', 'trying', 'practising', 'embedded'][ai]}` },
  }

  // default reason + action
  let reason, action
  const weakest = [['outcomes', sc.outcomes], ['delivery', sc.delivery], ['adoption', sc.adoption]].filter(([, v]) => v !== null).sort((a, b) => a[1] - b[1])[0]
  if (st.reason) { reason = st.reason(m); action = st.action }
  else if (states.overall === 'nooutcome') { reason = 'Plain outline: no clear outcome is mapped to this squad yet, so it cannot be blended into the overall score.'; action = 'Ask the squad which outcome its work serves. If none, that is useful to know. If one, map it and it joins the board.' }
  else if (sc.outcomes !== null && sc.outcomes < 40) {
    reason = `Outcome proxy is ${Math.abs(delta)}% behind its own target${mov === 'down' ? ' and falling' : ''}${sc.delivery !== null && sc.delivery < 45 ? `; lead time is up ${Math.abs(leadUp)}% over six weeks with ${slipped} releases slipped` : ''}.`
    action = sc.delivery !== null && sc.delivery < 45 ? 'Pair with the squad on slicing work smaller, then look at what is queued behind other teams.' : 'Look at what the squad is working on against the outcome, and check the proxy is the right one.'
  } else if (sc.outcomes !== null && sc.outcomes >= 62) {
    reason = `Outcome proxy is ${Math.abs(delta)}% ahead of its own target${mov === 'up' ? ' and still improving' : ''}${sc.delivery !== null && sc.delivery >= 62 ? `, and the squad ships every ${freq} days` : ''}.`
    action = 'Nothing to fix. Ask what the squad would pass on to its neighbours, and how it keeps work tracking tidy.'
  } else {
    reason = `Mixed: outcome proxy ${Math.abs(delta)}% ${delta >= 0 ? 'ahead of' : 'behind'} target, delivery ${sc.delivery === null ? 'not measured' : sc.delivery >= 60 ? 'steady' : 'uneven'}${weakest ? `, ${weakest[0]} is the weakest lens` : ''}.`
    action = weakest && weakest[0] === 'adoption' ? 'Agree the next small practice step with the squad (one of spec-driven work, GitHub EMU, AI fluency) and revisit in six weeks.' : weakest && weakest[0] === 'delivery' ? 'Look at where work waits. The smallest change that shortens lead time is usually slicing work smaller.' : 'Check the outcome measure is the right one and how the squad sees it.'
  }
  if (states.overall === 'nodata' && !st.reason) { reason = st.note ?? 'Hatched grey: not enough data for a six-week trend, so no colour.'; action = 'Connect the missing data source, then it colours in.' }
  if (states.delivery === 'nodata' && st.note === undefined && states.overall !== 'nodata') { /* delivery nodata noted in explain */ }

  squads.push({
    id, name, short, clusterId, zone, outcomeId, x, y, w: TW, h: TH,
    state: states, scores, trends: { ...tr, overall: ovSeries },
    headline,
    outcomeMeasure: oDef ? { label: oDef.proxy, unit: oDef.unit, actual, target, deltaPct: delta, lowerIsBetter: oDef.lowerIsBetter, movement: mov } : null,
    flow: { releaseEveryDays: freq, leadTimeDays: lead, leadTimeChangePct: leadUp, changeFailureRate: cfr, throughputPerWeek: throughput, wip },
    deliveryParts: { frequency: pf, leadTime: pl, stability: ps, predictability: pp, quality: pq },
    predictability: { plannedVsDeliveredPct: pred, slippedReleases: slipped },
    quality: { escapedDefectsPerRelease: escaped, reworkPct: rework, timeToFixDays: ttf },
    workTrackingHygiene: { score: hyg, ...hygParts },
    adoption: { sdd, emu, aiFluency: ai, step: stepIdx, stepLabel },
    reason, suggestedAction: action,
    dependsOn: [], initiatives: [], tags: st.tag ? [st.tag] : [], note: st.note ?? null,
    _dep: st.dep ?? null, _rule: ov?.rule ?? null,
  })
}

// dependencies: stories first, then a handful of sensible neighbours
const byId = Object.fromEntries(squads.map((s) => [s.id, s]))
const depNotes = ['Shares a release train', 'Consumes its API', 'Waits on its schema changes', 'Joint roadmap item next quarter']
for (const s of squads) {
  if (s._dep) { s.dependsOn = s._dep.map(([id, note, kind]) => ({ squadId: id, note, kind })) }
  else {
    const pool = squads.filter((o) => o.id !== s.id && (o.clusterId === s.clusterId && s.clusterId) )
    const k = s.zone === 'cluster' ? (rnd() < 0.55 ? 1 : rnd() < 0.5 ? 2 : 0) : 1
    const picks = new Set()
    for (let i = 0; i < k && pool.length; i++) picks.add(pool[Math.floor(rnd() * pool.length)])
    if (s.zone === 'cluster' && rnd() < 0.4) picks.add(byId['data-platform'])
    s.dependsOn = [...picks].filter(Boolean).map((o) => ({ squadId: o.id, note: depNotes[Math.floor(rnd() * depNotes.length)], kind: 'depends' }))
  }
  // validate ids
  s.dependsOn = s.dependsOn.filter((d) => byId[d.squadId] && d.squadId !== s.id)
}
// Data Platform is the hub several others wait on
for (const id of ['content-ingestion', 'metadata-quality', 'scopus-ai-source-grounding', 'scival-institutional-setup', 'pure-integrations']) {
  const s = byId[id]; if (s && !s.dependsOn.some((d) => d.squadId === 'data-platform')) s.dependsOn.push({ squadId: 'data-platform', note: 'Needs shared pipeline capacity', kind: 'depends' })
}

const initiatives = [
  { id: 'i1', name: 'AI fluency rollout', owner: 'TechX lead (guess)', risk: 'medium', dependency: 'GitHub EMU wave 1, so tooling is the same everywhere', why: 'Moves the Adoption lens. Starts where squads are already trying.', nudge: 'Start with the three squads already practising; let them show the rest.', squads: ['developer-experience', 'scopus-ai-answers', 'scopus-ai-evaluation', 'scival-topics-and-trends', 'content-enrichment', 'pure-reporting', 'impact-ai'], dash: '2 9' },
  { id: 'i2', name: 'Trusted answers in Scopus AI', owner: 'Engineering lead, Search and Discovery (guess)', risk: 'high', dependency: 'Data Platform and Content squads for clean source records', why: 'Serves outcome 1 and outcome 5 together: answers researchers can trust.', nudge: 'Name one shared measure across the five squads, not five different ones.', squads: ['scopus-ai-source-grounding', 'scopus-ai-answers', 'reference-matching', 'data-platform', 'metadata-quality', 'author-disambiguation', 'scopus-author-profiles'], dash: '14 7' },
  { id: 'i3', name: 'One feed from Pure to SciVal', owner: 'Engineering lead, Research Management (guess)', risk: 'high', dependency: 'Data Platform capacity for the shared pipeline', why: 'Links outcome 3 and outcome 2: what managers report is what institutions benchmark.', nudge: 'Make the queue on the Data Platform squad visible to both leads.', squads: ['pure-integrations', 'pure-data-import', 'data-platform', 'scival-data-feeds', 'scival-institutional-setup'], dash: '1 0' },
  { id: 'i4', name: 'GitHub EMU migration, wave 1', owner: 'Developer Experience (guess)', risk: 'low', dependency: 'Identity and Access for the single sign-on setup', why: 'Prerequisite for the practices on the Adoption lens.', nudge: 'Do a wave of squads that volunteer; do not mandate a date.', squads: ['developer-experience', 'identity-and-access', 'platform-engineering', 'release-engineering', 'ssrn-integrations', 'content-api'], dash: '5 5 1 5' },
]
for (const i of initiatives) { i.squads = i.squads.filter((id) => byId[id]); for (const id of i.squads) byId[id].initiatives.push(i.id) }

for (const s of squads) { delete s._dep; delete s._rule }

const data = {
  meta: { title: 'A&G STMJ Technology squad board', note: 'Everything here is illustrative: squad grouping, squad names, products per squad and every number are guesses, to be corrected with the people who know.', seed: SEED, generated: 'seeded; same seed gives the same file', world: { w: WORLD_W, h: WORLD_H }, outcomeKey: OUTCOME_KEY, tile: { w: TW, h: TH } },
  config,
  outcomes: outcomes.map(({ range, ...o }) => o),
  clusters, zones, squads, initiatives,
}
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../public/data.json')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify(data))
// summary
const flag = (s) => {
  const { outcomes: o, delivery: d, adoption: a } = s.scores
  const c = config.disagree, f = []
  if (d !== null && o !== null && d < c.fragile.deliveryBelow && o >= c.fragile.outcomesAtLeast) f.push('fragile')
  if (d !== null && o !== null && d >= c.busy.deliveryAtLeast && o <= c.busy.outcomesAtMost) f.push('busy')
  if (a !== null && o !== null && a >= c.practice.adoptionAtLeast && o < c.practice.outcomesBelow) f.push('practice')
  return f
}
const flagged = squads.filter((s) => flag(s).length)
console.log(`squads: ${squads.length}, clusters: ${clusters.length}, world ${WORLD_W}x${WORLD_H}`)
console.log('disagree:', flagged.map((s) => `${s.short} [${flag(s).join(',')}]`).join('; '))
for (const c of clusters) { const l = squads.filter((s) => s.clusterId === c.id); console.log(c.id.padEnd(10), String(l.length).padStart(2), 'mean overall', R(mean(l.filter((s) => s.scores.overall !== null).map((s) => s.scores.overall))), 'deep', l.filter((s) => s.scores.overall !== null && s.scores.overall < 20).length) }
console.log('wrote', out, (JSON.stringify(data).length / 1024).toFixed(0) + ' KB')
