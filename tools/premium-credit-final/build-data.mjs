// Generates public/premium-credit-final/data.js. Everything is invented and deterministic (seeded PRNG).
// Run: node tools/premium-credit-final/build-data.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { schedule, SIZE_THREADS, playReleases, krSeries, settle, progressOf } from '../../public/premium-credit-final/lib/engine.js';

const OUT = fileURLToPath(new URL('../../public/premium-credit-final/data.js', import.meta.url));

// seeded PRNG (mulberry32): the page never uses randomness at run time
let seed = 20270105;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const between = (a, b) => a + (b - a) * rnd();
const r1 = (x) => Math.round(x * 10) / 10;

// ---- sprints: twelve, Tuesday to Monday, from Tuesday 5 January 2027 ------------------------------------------------
const day = (d) => new Date(Date.UTC(2027, 0, 5) + d * 86400000).toISOString().slice(0, 10);
const sprintNotes = { 1: 'First week back after the new year: some leave', 5: 'A week of planned leave in two squads', 12: 'Easter weekend: Good Friday 26 March and Easter Monday 29 March' };
const sprints = Array.from({ length: 12 }, (_, i) => ({
  n: i + 1, start: day(i * 7), end: day(i * 7 + 6), month: Math.floor(i / 4),
  availability: i === 0 ? 0.9 : i === 11 ? 0.6 : 1,
  note: sprintNotes[i + 1] || '',
}));

// ---- squads: five persistent journey squads on one cadence --------------------------------------------------------------
const squads = [
  { id: 'broker', name: 'Broker onboarding and transition', short: 'Broker onboarding', throughput: 26, dips: { 5: 0.9 }, dipNotes: { 5: 'Planned leave' } },
  { id: 'quote', name: 'Quote to finance (real-time decision)', short: 'Quote to finance', throughput: 36, dips: {}, dipNotes: {} },
  { id: 'midterm', name: 'Mid-term changes and renewals', short: 'Mid-term changes', throughput: 22, dips: { 9: 0.85 }, dipNotes: { 9: 'Squad training week' } },
  { id: 'collections', name: 'Collections and customer support', short: 'Collections and support', throughput: 18, dips: { 4: 0.8 }, dipNotes: { 4: 'Month-end support peak' } },
  { id: 'partners', name: 'Partner integrations (software houses and brokers)', short: 'Partner integrations', throughput: 30, dips: { 7: 0.75 }, dipNotes: { 7: 'Partner go-live support' } },
];

// shared dependencies: they are not squads, they have their own plan
const shared = [
  { id: 'P1', lane: 'platform', title: 'Identity step-up service', size: 'M', start: 2, end: 5 },
  { id: 'P2', lane: 'platform', title: 'Payment events stream', size: 'M', start: 1, end: 3 },
  { id: 'P3', lane: 'platform', title: 'Release pipeline gates', size: 'M', start: 6, end: 8 },
  { id: 'P4', lane: 'platform', title: 'Customer messaging upgrade', size: 'L', start: 9, end: 12 },
  { id: 'D1', lane: 'data', title: 'Decision data feed', size: 'M', start: 1, end: 3 },
  { id: 'D2', lane: 'data', title: 'Review checks for AI-assisted code', size: 'M', start: 4, end: 6 },
  { id: 'D3', lane: 'data', title: 'Delivery data model in Azure DevOps', size: 'L', start: 6, end: 9 },
  { id: 'D4', lane: 'data', title: 'Trusted capacity and health view', size: 'M', start: 10, end: 12 },
];

// ---- key results -----------------------------------------------------------------------------------------------------
// q4: last quarter (start, target, result, reason if under). start/target of Q1 come from the carry-forward.
// reshapeTarget: the new target if reshaped at the start of Q1. reshape2: the same idea for Q2 at close-out.
// step: rounding step for predicted changes. lag: sprints between release and the measurement arriving.
const objectives = [
  { id: 'o1', title: 'Make real-time finance decisions the norm at quote and renewal' },
  { id: 'o2', title: 'Welcome and retain brokers quickly and simply' },
  { id: 'o3', title: 'Serve customers fairly and simply through the policy year' },
];
const kr = (o) => o;
const keyResults = [
  kr({ id: 'kr-rt', code: '1.1', objective: 'o1', name: 'Eligible quotes decided in real time', unit: '%', dir: 1, lag: 1, step: 0.1, state: 'core',
    q4: { start: 58, target: 74, result: 66, reason: 'A dependency on a platform change slipped by a sprint' }, reshapeTarget: 70, reshape2: 80, continues2: true, coverage: 1.06,
    why1: 'Real-time decision at renewal waited three sprints for the partner data feed, then moved less than predicted' }),
  kr({ id: 'kr-value', code: '1.2', objective: 'o1', name: 'Annualised value in place (run rate)', unit: '£k', dir: 1, lag: 2, step: 10, state: 'core',
    q4: { start: 1200, target: 2000, result: 2300, reason: '' }, reshapeTarget: 3400, reshape2: 4300, continues2: true, coverage: 1.04,
    why1: '' }),
  kr({ id: 'kr-onboard', code: '2.1', objective: 'o2', name: 'Days to onboard a broker', unit: 'days', dir: -1, lag: 1, step: 0.1, state: 'core',
    q4: { start: 21, target: 12, result: 15, reason: 'Credit checks queued behind a manual step' }, reshapeTarget: 13, reshape2: 9, continues2: true, coverage: 1.05,
    why1: 'The checklist automation was released but a manual step remained, so it moved nothing' }),
  kr({ id: 'kr-live', code: '2.2', objective: 'o2', name: 'Brokers live on the new journey', unit: 'brokers', dir: 1, lag: 2, step: 1, state: 'core',
    q4: { start: 40, target: 90, result: 104, reason: '' }, reshapeTarget: 170, reshape2: 230, continues2: true, coverage: 1.04,
    why1: 'Transition wave two went live late in the quarter, so most of its effect is still being measured' }),
  kr({ id: 'kr-integ', code: '2.3', objective: 'o2', name: 'Software-house integrations live', unit: 'count', dir: 1, lag: 1, step: 1, state: 'retiring',
    q4: { start: 2, target: 4, result: 5, reason: '' }, reshapeTarget: 8, reshape2: 8, continues2: false, coverage: 1, why1: '' }),
  kr({ id: 'kr-nophone', code: '3.1', objective: 'o3', name: 'Mid-term changes completed without a phone call', unit: '%', dir: 1, lag: 2, step: 0.1, state: 'core',
    q4: { start: 40, target: 62, result: 52, reason: 'Self-service waited on an identity step from Core platform' }, reshapeTarget: 58, reshape2: 72, continues2: true, coverage: 1.02,
    why1: 'The self-service journey waited on the identity step until sprint 6, leaving too little time to measure' }),
  kr({ id: 'kr-arrears', code: '3.2', objective: 'o3', name: 'Arrears resolved at first contact', unit: '%', dir: 1, lag: 2, step: 0.1, state: 'core',
    q4: { start: 48, target: 55, result: 58, reason: '' }, reshapeTarget: 66, reshape2: 70, continues2: true, coverage: 1.0,
    why1: '' }),
  // new, proposed to replace the retiring integrations key result
  kr({ id: 'kr-viaint', code: '2.3', objective: 'o2', name: 'Quotes arriving through partner integrations', unit: '%', dir: 1, lag: 2, step: 0.1, state: 'new',
    q4: null, q1: { start: 31, target: 45 }, reshape2: 52, continues2: true, coverage: 1.0,
    why1: 'Two of the four integrations were live for only half of the measuring window' }),
  // candidates to add from a short seeded list (no work planned for them yet)
  kr({ id: 'kr-speed', code: '1.3', objective: 'o1', name: 'Median time to a finance decision', unit: 'seconds', dir: -1, lag: 1, step: 0.1, state: 'candidate',
    q4: null, q1: { start: 6.5, target: 3 }, reshape2: 2.5, continues2: true, coverage: 1, why1: '' }),
  kr({ id: 'kr-onecontact', code: '3.3', objective: 'o3', name: 'Customer queries resolved in one contact', unit: '%', dir: 1, lag: 2, step: 0.1, state: 'candidate',
    q4: null, q1: { start: 71, target: 80 }, reshape2: 85, continues2: true, coverage: 1, why1: '' }),
];
// measurement noise baked into the data, small beside any real effect
for (const k of keyResults) {
  const startV = k.q4 ? k.q4.result : k.q1.start, tgt = k.reshapeTarget ?? k.q1.target;
  const span = Math.abs((k.state === 'new' || k.state === 'candidate' ? k.q1.target : tgt) - startV);
  k.noise = Array.from({ length: 12 }, () => +between(-0.025, 0.025).toFixed(4) * span);
  k.noise = k.noise.map((v) => Math.round(v / k.step) * k.step);
}

// ---- work items (priority order within each squad) ---------------------------------------------------------------------
// w = weight of this item inside its key result. The predicted change is the key result's gap times its coverage times w / total w.
// real = what really happens after release (1 = as predicted, 0 = does not move). ai = AI-assisted.
const I = (id, squad, title, size, k, w, o = {}) => ({ id, squad, title, size, kr: k, w, ai: !!o.ai, dependsOn: o.dep || null, tag: o.tag || (k ? 'okr' : 'mandatory'), real: o.real ?? null, note: o.note || '', short: o.short || title });
const raw = [
  I('W01', 'broker', 'Broker onboarding checklist automation', 'S', 'kr-onboard', 1, { real: 0, short: 'Onboarding checklist automation' }),
  I('W07', 'broker', 'Annual broker due-diligence refresh', 'XS', null, 0, { tag: 'mandatory', short: 'Due-diligence refresh' }),
  I('W04', 'broker', 'Credit check without a manual hand-off', 'S', 'kr-onboard', 2, { dep: 'D1', short: 'Credit check, no hand-off' }),
  I('W02', 'broker', 'Document upload with automated checks', 'S', 'kr-onboard', 2, { ai: true, short: 'Document upload checks' }),
  I('W03', 'broker', 'Welcome pack and first-quote guide', 'XS', 'kr-live', 1, { real: 1, short: 'Welcome pack and guide' }),
  I('W05', 'broker', 'Transition wave two: existing brokers to the new journey', 'M', 'kr-live', 5, { real: 1, short: 'Transition wave two' }),
  I('W06', 'broker', 'Onboarding status page for brokers', 'XS', 'kr-live', 2, { ai: true, real: 1, short: 'Onboarding status page' }),
  I('W08', 'broker', 'Regression pack for the broker journey', 'XS', null, 0, { tag: 'tech', ai: true, short: 'Broker journey regression pack' }),
  I('W09', 'broker', 'Retire the legacy broker upload', 'S', null, 0, { tag: 'tech', short: 'Retire legacy upload' }),

  I('Q01', 'quote', 'Real-time decision at renewal', 'L', 'kr-rt', 5, { dep: 'X01', real: 0.65, short: 'Real-time decision at renewal' }),
  I('Q02', 'quote', 'Decision audit log for regulatory reporting', 'S', null, 0, { tag: 'mandatory', short: 'Decision audit log' }),
  I('Q04', 'quote', 'Finance offer shown at quote', 'S', 'kr-value', 4, { real: 2.3, short: 'Finance offer at quote' }),
  I('Q03', 'quote', 'Affordability checks in real time', 'S', 'kr-rt', 3, { ai: true, short: 'Real-time affordability checks' }),
  I('Q08', 'quote', 'Contract tests for the decision service', 'XS', null, 0, { tag: 'tech', ai: true, short: 'Decision contract tests' }),
  I('Q07', 'quote', 'Automated test pack for the decision service', 'S', null, 0, { tag: 'tech', ai: true, short: 'Decision service test pack' }),
  I('Q05', 'quote', 'Decline reasons shown to brokers', 'XS', 'kr-rt', 1, { short: 'Decline reasons for brokers' }),
  I('Q06', 'quote', 'Instalment plan comparison', 'XS', 'kr-value', 3, { short: 'Instalment plan comparison' }),
  I('Q09', 'quote', 'Retire the old rating batch job', 'XS', null, 0, { tag: 'tech', short: 'Retire rating batch job' }),


  I('M01', 'midterm', 'Mid-term change self-service', 'M', 'kr-nophone', 4, { dep: 'P1', real: 0.7, short: 'Mid-term change self-service' }),
  I('M02', 'midterm', 'Vulnerable customer flag across changes', 'S', null, 0, { tag: 'mandatory', short: 'Vulnerable customer flag' }),
  I('M03', 'midterm', 'Address and vehicle change journey', 'XS', 'kr-nophone', 2, { ai: true, short: 'Address and vehicle changes' }),
  I('M04', 'midterm', 'Renewal invitation with an instant price', 'XS', 'kr-value', 2, { short: 'Renewal invitation, instant price' }),
  I('M05', 'midterm', 'Cancellation and refund explained clearly', 'XS', 'kr-nophone', 2, { short: 'Clear cancellation and refund' }),
  I('M06', 'midterm', 'Change confirmation messages', 'XS', 'kr-nophone', 1, { ai: true, short: 'Change confirmations' }),
  I('M07', 'midterm', 'Clean up the legacy change queue', 'S', null, 0, { tag: 'tech', short: 'Clean up change queue' }),

  I('C01', 'collections', 'Payment difficulty referral (fair treatment)', 'S', null, 0, { tag: 'mandatory', short: 'Payment difficulty referral' }),
  I('C03', 'collections', 'Promise-to-pay self-service', 'M', 'kr-arrears', 4, { dep: 'P2', real: 1, short: 'Promise-to-pay self-service' }),
  I('C02', 'collections', 'Arrears early-warning nudges', 'XS', 'kr-arrears', 3, { ai: true, real: 1.05, short: 'Arrears early-warning nudges' }),
  I('C04', 'collections', 'Case summary for support agents (AI draft, human review)', 'XS', 'kr-arrears', 1, { ai: true, real: 1, short: 'Agent case summary' }),
  I('C05', 'collections', 'Chaser wording and channel preferences', 'XS', 'kr-nophone', 1, { short: 'Chaser wording and channels' }),
  I('C06', 'collections', 'Merge duplicate support tickets', 'XS', null, 0, { tag: 'tech', short: 'Merge duplicate tickets' }),

  I('X01', 'partners', 'Renewal data feed from software houses', 'M', 'kr-viaint', 2, { real: 1, short: 'Renewal data feed' }),
  I('X02', 'partners', 'Quote API version two for software houses', 'M', 'kr-viaint', 4, { ai: true, real: 0.95, short: 'Quote API version two' }),
  I('X03', 'partners', 'Single sign-on for the broker portal', 'S', 'kr-live', 2, { real: 1.05, short: 'Broker portal sign-on' }),
  I('X07', 'partners', 'Integration health monitoring', 'XS', null, 0, { tag: 'tech', short: 'Integration health monitoring' }),
  I('X04', 'partners', 'Partner API security fixes', 'S', null, 0, { tag: 'mandatory', short: 'Partner API security fixes' }),
  I('X05', 'partners', 'Sandbox and onboarding kit for partners', 'XS', 'kr-viaint', 2, { real: 1, short: 'Partner sandbox and kit' }),
  I('X06', 'partners', 'Webhook notifications for policy events', 'XS', 'kr-viaint', 1, { ai: true, real: 1, short: 'Policy event webhooks' }),
  I('X08', 'partners', 'Retire the version one quote endpoint', 'XS', null, 0, { tag: 'tech', short: 'Retire v1 quote endpoint' }),
];

const q1Of = (k) => (k.q4 ? { start: k.q4.result, target: k.reshapeTarget } : k.q1);
// predicted changes: normalise so that the planned work covers the gap
const landed4 = (k) => (k.dir > 0 ? k.q4.result >= k.q4.target : k.q4.result <= k.q4.target);
const defaultTarget = (k) => (k.q4 ? (landed4(k) ? k.reshapeTarget : k.q4.target) : k.q1.target);
const workItems = raw.map((it) => ({ ...it }));
for (const k of keyResults) {
  const startV = k.q4 ? k.q4.result : k.q1.start;
  const tgt = defaultTarget(k);
  const gap = tgt - startV;
  const its = workItems.filter((i) => i.kr === k.id);
  const sumW = its.reduce((a, i) => a + i.w, 0);
  for (const i of its) i.change = Math.round((gap * k.coverage * i.w / sumW) / k.step) * k.step;
  k.q1 = { start: startV, target: tgt };
}
for (const it of workItems) {
  if (it.change === undefined) it.change = null;
  if (it.real === null) it.real = it.kr ? +between(0.82, 1.08).toFixed(2) : null;
  it.change = it.change === null ? null : +it.change.toFixed(3);
}
const items2 = workItems.map((it) => ({ ...it, realisation: it.real, real: undefined }));
for (const it of items2) delete it.real;
// key results with a rounded predicted change of exactly zero should not happen
// the previous twelve sprints of delivered threads per squad: own generator so it never shifts the rest of the seeded data
{ let h = 777; const hr = () => { h |= 0; h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (const sq of squads) { const base = sq.throughput / 4.33; sq.history = Array.from({ length: 12 }, (_, i) => r1(base * (0.9 + hr() * 0.22) * (i === 10 ? 0.8 : 1) * (i === 11 ? 0.65 : 1))); } }
const data = { objectives, sprints, squads, shared, keyResults, workItems: items2 };

// ---- schedule with the real engine, then record planned and done sprints -----------------------------------------------
const sched = schedule({ workItems: data.workItems, shared, squads, sprints });
for (const it of data.workItems) {
  const r = sched.items[it.id];
  it.plannedSprint = r.startSprint;
  it.doneSprint = r.finishSprint;
}

// ---- planned releases: a few pre-marked, one pinned to a regulatory date -----------------------------------------------
data.plannedReleases = {
  'collections:4': { pinned: true, label: 'Pinned: regulatory date', short: 'Pinned: regulatory date', reason: 'The payment difficulty referral must be live by Monday 1 February' },
  'quote:4': { label: 'Planned: monthly finance release', short: 'Planned release', reason: 'Agreed with finance operations' },
  'partners:6': { label: 'Planned: partner release window', short: 'Planned release', reason: 'Partners publish their own change windows' },
  'broker:8': { label: 'Planned: broker communications', short: 'Planned release', reason: 'Broker newsletter goes out on Tuesday 2 March' },
  'quote:8': { label: 'Planned: monthly finance release', short: 'Planned release', reason: 'Agreed with finance operations' },
};

// squads that cannot release every week: work waits for their window unless someone decides to release it
data.releaseWindows = {
  broker: { sprints: [2, 4, 6, 8, 10, 11], reason: 'Broker releases go out fortnightly, after the broker support team has been briefed' },
  quote: { sprints: [4, 8, 11], reason: 'Finance operations only accept a release once a month' },
  partners: { sprints: [3, 6, 9, 11], reason: 'Partners publish their own change windows' },
};

// ---- outcomes per finished item (for the AI-assisted comparison) --------------------------------------------------------
for (const it of data.workItems) {
  const r = sched.items[it.id];
  const dur = r.finishPos === null ? null : (r.finishPos - r.startPos) * 7;
  if (dur === null) { it.outcome = null; continue; }
  const cycle = Math.max(1.5, dur * (it.ai ? between(0.74, 0.92) : between(0.9, 1.12)) + between(0.5, 2.5));
  const rework = Math.max(0, (it.ai ? 13 : 11) + between(-6, 7));
  it.outcome = { cycleDays: r1(cycle), reworkPct: Math.round(rework), escaped: 0 };
}

// escaped defects are pinned so the small-sample picture is mixed: AI-assisted work is faster, reworked slightly more, and escapes about as often
for (const id of ['X02', 'M03', 'Q03']) { const it = data.workItems.find((i) => i.id === id); if (it && it.outcome) it.outcome.escaped = 1; }
for (const id of ['W05', 'Q04', 'C05', 'M01']) { const it = data.workItems.find((i) => i.id === id); if (it && it.outcome) it.outcome.escaped = 1; }

// ---- last quarter ------------------------------------------------------------------------------------------------------
data.lastQuarter = keyResults.filter((k) => k.q4).map((k) => ({
  kr: k.id, start: k.q4.start, target: k.q4.target, result: k.q4.result, reason: k.q4.reason,
  state: settle({ start: k.q4.start, target: k.q4.target }, k.q4.result),
}));

// ---- events: who is in the room, what they look at, what is decided ------------------------------------------------------
data.events = [
  { id: 'quarterly', kind: 'quarterly', title: 'Quarterly planning and collaboration', when: 'Tuesday 5 January, first day of the quarter',
    who: ['Head of Agile Delivery', 'Product leads', 'Engineering leads', 'Experience leads', 'Technology partner leads', 'Risk and compliance', 'Core platform and Data and AI leads'],
    looks: ['Last quarter review and what carried forward', 'Next quarter key results', 'Capacity by squad, with leave and Easter', 'Dependencies on shared teams'],
    decides: ['Which key results the quarter is built around', 'Which work goes first, and what waits', 'Dates the shared teams commit to'] },
  { id: 'share', kind: 'share', title: 'Squads share progress', when: 'Every Tuesday, after the sprint review',
    who: ['One person from each squad', 'Agile Delivery Manager', 'Product and Engineering leads who want to listen'],
    looks: ['What went live and what moved', 'Experiments that worked or did not', 'Where one squad needs another'],
    decides: ['What to borrow from another squad', 'Who needs help this sprint'] },
  { id: 'review', kind: 'review', title: 'Sprint review', when: 'Tuesday morning',
    who: ['The squad', 'Product lead', 'Stakeholders from the journey', 'Technology partner colleagues embedded in the squad'],
    looks: ['Work that is done', 'Measured movement on key results so far', 'Anything that did not finish and why'],
    decides: ['What to release at the end of the sprint', 'What to change in the plan'] },
  { id: 'retro', kind: 'retro', title: 'Retrospective', when: 'Tuesday, after the review',
    who: ['The squad', 'Agile Delivery Manager (when invited)'],
    looks: ['The squad\u2019s own flow trend', 'The experiment in flight', 'Blockers and how long they lasted'],
    decides: ['One change to try this sprint', 'Whether to keep or drop the last experiment'] },
  { id: 'planning', kind: 'planning', title: 'Sprint planning', when: 'Tuesday, after the retrospective',
    who: ['The squad', 'Product lead'],
    looks: ['Capacity for the sprint, including leave', 'The next work in priority order', 'Dependencies and when they land'],
    decides: ['What the squad takes on', 'What is raised at the dependency check'] },
  { id: 'dependency', kind: 'dependency', title: 'Dependency check', when: 'Thursday, 20 minutes',
    who: ['Agile Delivery Manager', 'One lead per squad', 'Core platform lead', 'Data and AI enablement lead'],
    looks: ['Dependency board from the work items', 'Anything blocked, and for how long', 'Dates shared teams are working to'],
    decides: ['Who owns each blocker', 'Which date the shared team commits to', 'What needs escalating'] },
  { id: 'release', kind: 'release', title: 'Release decision', when: 'Monday, end of the sprint',
    who: ['The squad', 'Release owner', 'Risk and compliance, when the change is regulatory'],
    looks: ['What is complete and tested', 'Risk of the change', 'Any fixed date, such as a regulatory deadline'],
    decides: ['Release or hold', 'What to watch after release'] },
];

// ---- experiments (month two) -------------------------------------------------------------------------------------------
data.experiments = [
  { id: 'e1', title: 'Sprints that run Tuesday to Monday', hypothesis: 'Closing the sprint on a calm Monday, not a hurried Friday, means fewer rushed releases and fewer fixes straight after.',
    measure: 'Releases needing a fix within two days', unit: '%', before: 12, after: 5, lowerIsBetter: true, sprints: [5, 8], n: 'across all five squads', verdict: 'kept',
    note: 'Fewer late-afternoon releases. Kept as the rhythm.' },
  { id: 'e2', title: 'Smaller slices of work', hypothesis: 'Slicing work to ten threads or fewer shortens the time from start to done and exposes dependencies earlier.',
    measure: 'Median cycle time', unit: 'days', before: 11.2, after: 8.4, lowerIsBetter: true, sprints: [5, 8], n: 'three squads tried it', verdict: 'kept',
    note: 'Two squads now slice to ten threads or fewer by default.' },
  { id: 'e3', title: 'AI-assisted test drafting, with human review', hypothesis: 'Drafting test cases with an assistant and reviewing them by hand shortens testing without letting rework creep up.',
    measure: 'Days an item spends in the Test status', unit: 'days', before: 3.4, after: 2.2, lowerIsBetter: true, sprints: [6, 8], n: 'two squads, 9 items', verdict: 'kept',
    note: 'Rework stayed flat at 11%. Small sample: keep measuring.' },
  { id: 'e4', title: 'Cut the weekly status meeting, read the live view instead', hypothesis: 'If everyone can see the work, one recurring meeting can go without losing sight of blockers.',
    measure: 'Age of the oldest blocker', unit: 'days', before: 1.8, after: 2.9, lowerIsBetter: true, sprints: [6, 7], n: 'two sprints, one squad', verdict: 'dropped',
    note: 'Blockers aged. Dropped after two sprints; a 15-minute dependency check went in instead.' },
];

// ---- delivery health per squad per sprint (month three) ----------------------------------------------------------------
const baseCycle = { broker: 11.5, quote: 12.5, midterm: 10, collections: 9, partners: 12 };
// each squad has its own trend; they differ on purpose (cycle time per sprint, blocker age per sprint, work in progress)
const cycleSlope = { broker: -0.03, quote: -0.02, midterm: -0.035, collections: -0.004, partners: 0.012 };
const blockSlope = { broker: -0.04, quote: -0.01, midterm: -0.05, collections: 0.0, partners: 0.035 };
const wipBase = { broker: 5.9, quote: 5.4, midterm: 5.3, collections: 4.8, partners: 5.9 };
data.healthMeasures = [];
for (const sq of squads) {
  for (const sp of sprints) {
    const s = sp.n, cap = sched.squads[sq.id].capacity[s - 1], delivered = sched.squads[sq.id].delivered[s - 1];
    const trend = 1 + cycleSlope[sq.id] * (s - 1) + (s >= 6 && s <= 7 && sq.id === 'collections' ? 0.07 : 0);
    const planned = Math.max(1, cap * between(0.9, s < 7 ? 1.18 : 1.08));
    data.healthMeasures.push({
      squad: sq.id, sprint: s,
      cycleTime: r1(baseCycle[sq.id] * trend * between(0.92, 1.1)),
      wip: Math.max(1, Math.round(wipBase[sq.id] + between(-0.9, 0.9) - (sq.id === 'broker' || sq.id === 'midterm' ? 0.07 * s : 0))),
      throughput: +delivered.toFixed(1),
      planned: +planned.toFixed(1),
      predictability: Math.min(115, Math.round(delivered / planned * 100)),
      blockerAge: r1(Math.max(0.3, between(1.4, 2.8) * (1 + blockSlope[sq.id] * (s - 1)) * (sched.squads[sq.id].blockedSprints.includes(s) ? 1.5 : 1))),
      escaped: rnd() < 0.34 - 0.012 * s ? 1 : 0,
    });
  }
}

// throughput is shown as a rolling month (threads a month), so it reads like the squad's own 'threads a month' figure
for (const sq of squads) {
  const rows = data.healthMeasures.filter((h) => h.squad === sq.id).sort((a, b) => a.sprint - b.sprint);
  const per = rows.map((r) => r.throughput);
  rows.forEach((r, i) => { const w = per.slice(Math.max(0, i - 3), i + 1); r.throughput = Math.round((w.reduce((a, b) => a + b, 0) / w.length) * 4.33); });
}

// ---- sanity report -----------------------------------------------------------------------------------------------------
const play = playReleases(data, sched, {}, 12);
console.log('items', data.workItems.length, 'threads', play.totalThreads);
for (const sq of squads) {
  const its = data.workItems.filter((i) => i.squad === sq.id);
  const need = its.reduce((a, i) => a + SIZE_THREADS[i.size], 0);
  const cap = sched.squads[sq.id].capacity.reduce((a, b) => a + b, 0);
  const unfinished = its.filter((i) => i.doneSprint === null).map((i) => i.id);
  console.log(sq.id.padEnd(12), 'need', need, 'capacity', cap.toFixed(1), 'unfinished', unfinished.join(',') || '-');
}
const chosen = keyResults.filter((k) => k.state === 'core' && k.id !== 'kr-integ' || k.id === 'kr-viaint');
for (const k of chosen) {
  const q1 = { ...k, ...k.q1 };
  const s = krSeries(data, q1, play.released, 12);
  const sPred = s.predicted[12], sAct = s.actual[12];
  console.log(k.id.padEnd(12), 'start', q1.start, 'target', q1.target, 'pred', +sPred.toFixed(2), 'act', +sAct.toFixed(2), settle(q1, sAct), 'pending', +s.pendingActual.toFixed(2), 'prog', progressOf(q1, sAct).toFixed(2));
}
for (const it of data.workItems.filter((i) => i.kr)) if (it.change === 0) console.log('ZERO change', it.id);

writeFileSync(OUT, '// Generated by tools/premium-credit-final/build-data.mjs from a seeded script. All data is invented.\nexport default ' + JSON.stringify(data, null, 1) + ';\n');
console.log('wrote', OUT);
