// Generates public/premium-credit-planner/data.json. Everything is invented and deterministic.
// Run: node tools/premium-credit-planner/build-data.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../public/premium-credit-planner/data.json', import.meta.url));

// ---- calendar: 52 weeks from Monday 4 January 2027 ------------------------------------------------------------
// A week belongs to the month of its Monday, so the first 26 weeks are exactly January to June.
const START = Date.UTC(2027, 0, 4);
const dips = {
  0: [0.7, 'New Year', ['school-holiday'], 'New Year'],
  1: [0.9, 'New Year', [], 'New Year'],
  10: [0.95, 'Easter leave starts', [], 'Easter'],
  11: [0.75, 'Easter: Good Friday 26 March', ['bank-holiday'], 'Easter'],
  12: [0.55, 'Easter Monday 29 March and school holidays', ['bank-holiday', 'school-holiday'], 'Easter'],
  13: [0.7, 'School holidays to 9 April', ['school-holiday'], 'Easter'],
  17: [0.8, 'Early May bank holiday (3 May)', ['bank-holiday'], 'May bank holiday'],
  21: [0.6, 'Spring bank holiday (31 May) and half term', ['bank-holiday', 'school-holiday'], 'Spring bank holiday and half term'],
  29: [0.9, 'Summer term ends', [], 'Summer holidays'],
  30: [0.8, 'Summer holidays', ['school-holiday'], 'Summer holidays'],
  31: [0.8, 'Summer holidays', ['school-holiday'], 'Summer holidays'],
  32: [0.75, 'Summer holidays', ['school-holiday'], 'Summer holidays'],
  33: [0.75, 'Summer holidays', ['school-holiday'], 'Summer holidays'],
  34: [0.6, 'August bank holiday (30 August)', ['bank-holiday', 'school-holiday'], 'Summer holidays'],
  43: [0.9, 'October half term', ['school-holiday'], 'Half term'],
  49: [0.9, 'Christmas approaching', [], 'Christmas'],
  50: [0.6, 'Christmas weeks', ['school-holiday'], 'Christmas'],
  51: [0.3, 'Christmas and Boxing Day bank holidays (27 and 28 December)', ['bank-holiday', 'school-holiday'], 'Christmas'],
};
const calendar = [];
for (let i = 0; i < 52; i++) {
  const d = new Date(START + i * 7 * 86400000);
  const d2 = dips[i];
  calendar.push({
    index: i, start: d.toISOString().slice(0, 10), month: d.getUTCMonth(),
    zone: i < 26 ? 'sharp' : 'faded', availability: d2 ? d2[0] : 1, label: d2 ? d2[1] : '', group: d2 ? d2[3] : '', flags: d2 ? d2[2] : [],
  });
}

// ---- squads ---------------------------------------------------------------------------------------------------
// trailing = threads finished per month, July to December 2026. Baseline throughput is what they actually did,
// except the forming squad, whose plan sits above its recent delivery on purpose.
const ramp = {}; for (let i = 0; i < 8; i++) ramp[i] = +(0.5 + (0.5 * (i + 1)) / 8).toFixed(2);
const squads = [
  { id: 'broker', name: 'Broker onboarding and transition', throughput: 24, trailing: [22, 25, 23, 26, 24, 24] },
  { id: 'quote', name: 'Quote to finance (real-time decision)', throughput: 30, trailing: [27, 29, 31, 30, 33, 30] },
  { id: 'midterm', name: 'Mid-term changes and renewals', throughput: 22, trailing: [21, 23, 22, 20, 23, 23] },
  { id: 'collections', name: 'Collections and customer support', throughput: 21, trailing: [22, 20, 21, 22, 19, 22] },
  { id: 'specialist', name: 'Specialist finance (school and professional fees)', throughput: 20, trailing: [19, 21, 20, 22, 19, 19] },
  { id: 'partner', name: 'Partner integrations (software houses and brokers)', throughput: 25, trailing: [24, 26, 25, 23, 27, 25] },
  { id: 'platform', name: 'Core platform', throughput: 38, trailing: [36, 37, 40, 38, 39, 38], availability: { 19: 0.35, 20: 0.35 }, mark: { from: 19, to: 21, text: 'Release freeze' } },
  { id: 'data', name: 'Data and AI enablement', throughput: 18, trailing: [8, 11, 13, 15, 17, 18], availability: ramp, mark: { from: 0, to: 8, text: 'Squad forming: ramping up' } },
];

// ---- outcomes -------------------------------------------------------------------------------------------------
const objectives = [
  { id: 1, title: 'Make real-time finance decisions the norm at quote and renewal' },
  { id: 2, title: 'Welcome and retain brokers quickly and simply' },
  { id: 3, title: 'Serve customers fairly and simply through the policy year' },
];
// neededBy is a month index, 0 = January. Two key results each: one measure, and for two objectives one money figure.
const keyResults = [
  { id: '1.1', objective: 1, title: 'Quotes decided in real time', unit: 'percent', direction: 'up', baseline: 62, target: 90, neededBy: 8, worth: 20000 },
  { id: '1.2', objective: 1, title: 'Annualised finance revenue from in-journey decisions', unit: 'gbp', direction: 'up', baseline: 6200000, target: 9400000, neededBy: 11 },
  { id: '2.1', objective: 2, title: 'Days to onboard a broker', unit: 'days', direction: 'down', baseline: 21, target: 7, neededBy: 5, worth: 25000 },
  { id: '2.2', objective: 2, title: 'Annualised revenue from new and retained brokers', unit: 'gbp', direction: 'up', baseline: 3100000, target: 3700000, neededBy: 8 },
  { id: '3.1', objective: 3, title: 'Mid-term changes completed online', unit: 'percent', direction: 'up', baseline: 48, target: 78, neededBy: 6, worth: 15000 },
  { id: '3.2', objective: 3, title: 'Customers in difficulty contacted within three days', unit: 'percent', direction: 'up', baseline: 52, target: 85, neededBy: 6, worth: 12000 },
];
// earlier drafts had more key results; anything not listed here carries no predicted change (the honest trade-off)
const KEEP = { '1.1': '1.1', '1.3': '1.2', '2.1': '2.1', '2.2': '2.2', '3.1': '3.1', '3.2': '3.2' };

// ---- work items -----------------------------------------------------------------------------------------------
// [id, squad, title, size, category, priority, dependsOn, done (threads already complete, 0 = not started), changes, extra]
const K = 1000;
const rows = [
  ['b1', 'broker', 'Digital broker application and e-signature', 'M', 'okr', 1, null, 12, { '2.1': -5, '2.2': 120 * K }],
  ['b2', 'broker', 'Automated broker identity and credit checks', 'L', 'okr', 2, 'c1', 0, { '2.1': -4, '2.2': 180 * K }],
  ['b3', 'broker', 'Move legacy broker accounts to the new portal', 'XL', 'strategic', 3, null, 0, { '2.1': -3, '2.2': 260 * K }],
  ['b4', 'broker', 'Broker register cleanse and directory sync', 'XS', 'mandatory', 4, null, 0, {}],

  ['q1', 'quote', 'Real-time decision engine v2', 'L', 'okr', 1, null, 25, { '1.1': 6, '1.3': 600 * K }],
  ['q2', 'quote', 'Instant finance decision at renewal', 'M', 'okr', 2, 'p1', 0, { '1.1': 4, '1.2': 10, '1.3': 350 * K }],
  ['q3', 'quote', 'Pre-approved offers for repeat customers', 'XL', 'okr', 3, null, 0, { '1.2': 12, '1.3': 450 * K }],
  ['q4', 'quote', 'Affordability rules update (regulatory)', 'M', 'mandatory', 4, null, 0, {}],
  ['q5', 'quote', 'Quote journey redesign, phase two', 'XL', 'strategic', 5, null, 0, { '1.1': 8, '1.2': 8, '1.3': 500 * K }],

  ['m1', 'midterm', 'Self-serve payment date change', 'M', 'okr', 1, null, 8, { '3.1': 6, '3.3': 90 * K }],
  ['m2', 'midterm', 'Online mid-term amendments', 'L', 'okr', 2, 'c2', 0, { '3.1': 12, '3.3': 200 * K }],
  ['m3', 'midterm', 'Renewal invitation redesign', 'S', 'strategic', 3, null, 0, { '1.2': 5, '3.1': 3 }],
  ['m4', 'midterm', 'Annual statements and notices rebuild', 'S', 'mandatory', 4, null, 0, {}],
  ['m5', 'midterm', 'Cancellation and refund automation', 'L', 'okr', 5, null, 0, { '3.1': 9, '3.3': 260 * K }, { earlyInput: true }],

  ['s1', 'collections', 'Early-support contact for customers in difficulty', 'L', 'okr', 1, 'd1', 0, { '3.2': 18, '3.3': 100 * K }, { earlyInput: true }],
  ['s2', 'collections', 'Vulnerable customer flag and handover', 'L', 'mandatory', 2, null, 0, {}, { earlyInput: true }],
  ['s3', 'collections', 'Contact centre knowledge assistant', 'L', 'okr', 3, null, 15, { '3.2': 5, '3.3': 190 * K }],
  ['s4', 'collections', 'Collections case workflow rebuild', 'XL', 'strategic', 4, null, 0, { '3.2': 10, '3.3': 150 * K }, { earlyInput: true }],

  ['s5', 'collections', 'Customer hardship self-service hub', 'XL', 'strategic', 5, null, 0, { '3.2': 6, '3.3': 120 * K }, { earlyInput: true }],

  ['f1', 'specialist', 'School fees: real-time instalment decision', 'L', 'okr', 1, null, 30, { '1.1': 3, '1.3': 320 * K }],
  ['f2', 'specialist', 'Professional fees finance product', 'XL', 'strategic', 2, null, 0, { '1.3': 480 * K }],
  ['f3', 'specialist', 'Direct debit mandate regulatory update', 'M', 'mandatory', 3, null, 0, {}],
  ['f4', 'specialist', 'Specialist finance partner portal', 'XL', 'strategic', 4, 'f2', 0, { '1.3': 400 * K, '2.2': 100 * K }],

  ['p1', 'partner', 'Software house quote API v2', 'L', 'okr', 1, null, 12, { '1.1': 4 }],
  ['p2', 'partner', 'Broker API for quote and bind', 'L', 'okr', 2, null, 0, { '1.1': 3, '2.1': -2, '2.2': 110 * K }],
  ['p3', 'partner', 'Payment security upgrade (strong authentication)', 'M', 'mandatory', 3, null, 0, {}],
  ['p4', 'partner', 'Price comparison connection for renewals', 'L', 'okr', 4, null, 0, { '1.1': 5, '1.2': 10, '1.3': 380 * K }],

  ['c1', 'platform', 'Identity and access service', 'L', 'strategic', 1, null, 20, { '4.1': -1 }],
  ['c2', 'platform', 'Policy event service', 'L', 'tech', 2, null, 0, { '4.1': -1 }],
  ['c3', 'platform', 'Cloud landing zone and resilience', 'XL', 'tech', 3, null, 0, { '4.1': -3 }],
  ['c4', 'platform', 'Legacy batch decommission', 'L', 'tech', 4, null, 0, { '4.1': -1, '4.2': 160 * K }],
  ['c5', 'platform', 'Operational resilience testing', 'S', 'mandatory', 5, null, 0, {}],

  ['d1', 'data', 'Customer signals data product', 'M', 'strategic', 1, null, 8, { '4.2': 40 * K }],
  ['d2', 'data', 'AI-assisted engineering toolkit', 'L', 'okr', 2, null, 0, { '4.1': -5, '4.2': 300 * K }],
  ['d3', 'data', 'Delivery data platform', 'L', 'tech', 3, null, 0, { '4.1': -2 }],
  ['d4', 'data', 'AI triage for contact centre', 'L', 'okr', 4, null, 0, { '3.2': 3, '3.3': 140 * K, '4.2': 100 * K }],
  ['d5', 'data', 'Model risk and AI governance controls', 'M', 'mandatory', 5, null, 0, {}],
];
const items = rows.map(([id, squad, title, size, category, priority, dependsOn, done, changes, extra]) => ({
  id, squad, title, size, category, priority, dependsOn, done,
  status: done > 0 ? 'in-play' : 'not-started', included: true,
  changes: Object.fromEntries(Object.entries(changes).filter(([k]) => KEEP[k]).map(([k, v]) => [KEEP[k], v])), ...(extra || {}),
}));

// One currency: every key result has a worth in pounds a year per unit of improvement (money key results are already pounds).
// Regulatory work carries a deadline (week of the year, 0 = week of 4 Jan) and the fine exposure it removes if it lands in time.
const REG = { b4: [28, 250000], q4: [23, 900000], m4: [8, 300000], s2: [20, 1200000], f3: [27, 600000], p3: [18, 800000], c5: [26, 700000], d5: [43, 500000] };
for (const it of items) if (REG[it.id]) it.regulatory = { deadlineWeek: REG[it.id][0], exposure: REG[it.id][1] };
const costPerThread = 2000;

const ownerRoles = ['Head of Agile Delivery', 'Product Director', 'Strategy and Portfolio lead', 'Squad product manager'];

const data = { generated: 'seeded, invented data', squads, items, objectives, keyResults, calendar, ownerRoles, costPerThread };
writeFileSync(OUT, JSON.stringify(data, null, 1) + '\n');
console.log('wrote', OUT, items.length + ' items');
