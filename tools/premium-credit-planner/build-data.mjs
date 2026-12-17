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
const squadDefs = [
  { id: 'broker', monthlyCost: 62000, name: 'Broker onboarding', throughput: 24, trailing: [21, 22, 24, 25, 26, 26] },
  { id: 'quote', monthlyCost: 72000, name: 'Quote to finance (real-time decision)', throughput: 30, trailing: [28, 29, 30, 31, 31, 31] },
  { id: 'midterm', monthlyCost: 60000, name: 'Mid-term changes', throughput: 22, trailing: [24, 23, 22, 21, 21, 21] },
  { id: 'collections', monthlyCost: 60000, name: 'Collections support', throughput: 21, trailing: [24, 23, 21, 20, 19, 19] },
  { id: 'specialist', monthlyCost: 56000, name: 'Specialist finance (school and professional fees)', throughput: 20, trailing: [20, 19, 21, 20, 19, 21] },
  { id: 'partner', monthlyCost: 66000, name: 'Partner integrations (software houses and brokers)', throughput: 25, trailing: [25, 24, 26, 25, 24, 26] },
];
// Planned threads a month is calculated from what the squad actually delivered over the last six months.
const squads = squadDefs.map((s) => ({ ...s, throughput: Math.round(s.trailing.reduce((a, b) => a + b, 0) / s.trailing.length) }));

// ---- outcomes -------------------------------------------------------------------------------------------------
const objectives = [
  { id: 1, title: 'Real-time finance decisions at quote and renewal' },
  { id: 2, title: 'Welcome and retain brokers quickly and simply' },
  { id: 3, title: 'Serve customers fairly and simply through the policy year' },
];
// neededBy is a month index, 0 = January. Two key results each: one measure, and for two objectives one money figure.
const keyResults = [
  { id: '1.1', objective: 1, title: 'Quotes decided in real time', unit: 'percent', direction: 'up', baseline: 62, target: 90, neededBy: 8, worth: 12000 },
  { id: '1.2', objective: 1, title: 'Quotes that take up finance', unit: 'percent', direction: 'up', baseline: 31, target: 63, neededBy: 11, worth: 60000 },
  { id: '2.1', objective: 2, title: 'Days to onboard a broker', unit: 'days', direction: 'down', baseline: 21, target: 7, neededBy: 5, worth: 15000 },
  { id: '2.2', objective: 2, title: 'Brokers placing finance business', unit: 'brokers', direction: 'up', baseline: 310, target: 370, neededBy: 8, worth: 6000 },
  { id: '3.1', objective: 3, title: 'Mid-term changes completed online', unit: 'percent', direction: 'up', baseline: 48, target: 78, neededBy: 6, worth: 9000 },
  { id: '3.2', objective: 3, title: 'Customers in difficulty contacted within three days', unit: 'percent', direction: 'up', baseline: 52, target: 85, neededBy: 6, worth: 7000 },
];
// earlier drafts had more key results; anything not listed here carries no predicted change (the honest trade-off)
const KEEP = { '1.1': '1.1', '1.3': '1.2', '2.1': '2.1', '2.2': '2.2', '3.1': '3.1', '3.2': '3.2' };

// ---- work items -----------------------------------------------------------------------------------------------
// [id, squad, title, size, category, priority, dependsOn, done (threads already complete, 0 = not started), changes, extra]
const K = 1000;
const rows = [
  ['b1', 'broker', 'Digital broker application and e-signature', 'M', 'okr', 1, null, 12, { '2.1': -5, '2.2': 120 * K }],
  ['b2', 'broker', 'Automated broker identity and credit checks', 'L', 'okr', 2, null, 0, { '2.1': -4, '2.2': 180 * K }],
  ['b3', 'broker', 'Move legacy broker accounts to the new portal', 'XL', 'strategic', 3, null, 0, { '2.1': -3, '2.2': 260 * K }],
  ['b4', 'broker', 'Broker register cleanse and directory sync', 'XS', 'mandatory', 4, null, 0, {}],
  ['b5', 'broker', 'Retire legacy broker batch jobs', 'S', 'tech', 5, null, 0, {}],
  ['b6', 'broker', 'Broker document upload and tracking', 'S', 'okr', 6, null, 0, { '2.1': -2, '2.2': 40 * K }],

  ['q1', 'quote', 'Real-time decision engine v2', 'L', 'okr', 1, null, 25, { '1.1': 6, '1.3': 600 * K }],
  ['q2', 'quote', 'Instant finance decision at renewal', 'M', 'okr', 2, null, 0, { '1.1': 4, '1.2': 10, '1.3': 350 * K }],
  ['q3', 'quote', 'Pre-approved offers for repeat customers', 'XL', 'okr', 3, null, 0, { '1.2': 12, '1.3': 450 * K }],
  ['q4', 'quote', 'Affordability rules update (regulatory)', 'M', 'mandatory', 4, null, 0, {}],
  ['q5', 'quote', 'Quote journey redesign, phase two', 'XL', 'strategic', 5, null, 0, { '1.1': 8, '1.2': 8, '1.3': 500 * K }],
  ['q6', 'quote', 'Decision service resilience and performance', 'M', 'tech', 6, null, 0, {}],
  ['q7', 'quote', 'Finance versus pay-in-full comparison', 'S', 'okr', 7, null, 0, { '1.3': 1 * 100 * K }],

  ['m1', 'midterm', 'Self-serve payment date change', 'M', 'okr', 1, null, 8, { '3.1': 6, '3.3': 90 * K }],
  ['m2', 'midterm', 'Online mid-term amendments', 'L', 'okr', 2, null, 0, { '3.1': 12, '3.3': 200 * K }],
  ['m3', 'midterm', 'Renewal invitation redesign', 'S', 'strategic', 3, null, 0, { '1.2': 5, '3.1': 3 }],
  ['m4', 'midterm', 'Annual statements and notices rebuild', 'S', 'mandatory', 4, null, 0, {}],
  ['m5', 'midterm', 'Cancellation and refund automation', 'L', 'okr', 5, null, 0, { '3.1': 9, '3.3': 260 * K }, { earlyInput: true }],
  ['m6', 'midterm', 'Policy data clean-up and archiving', 'S', 'tech', 6, null, 0, {}],
  ['m7', 'midterm', 'Mid-term change status tracker', 'M', 'okr', 7, null, 0, { '3.1': 4 }],

  ['s1', 'collections', 'Early-support contact for customers in difficulty', 'L', 'okr', 1, null, 0, { '3.2': 18, '3.3': 100 * K }, { earlyInput: true }],
  ['s2', 'collections', 'Vulnerable customer flag and handover', 'L', 'mandatory', 2, null, 0, {}, { earlyInput: true }],
  ['s3', 'collections', 'Contact centre knowledge assistant', 'L', 'okr', 3, null, 15, { '3.2': 5, '3.3': 190 * K }],
  ['s4', 'collections', 'Collections case workflow rebuild', 'XL', 'strategic', 4, null, 0, { '3.2': 10, '3.3': 150 * K }, { earlyInput: true }],

  ['s5', 'collections', 'Customer hardship self-service hub', 'XL', 'strategic', 5, null, 0, { '3.2': 6, '3.3': 120 * K }, { earlyInput: true }],
  ['s6', 'collections', 'Contact centre telephony upgrade', 'M', 'tech', 6, null, 0, {}],
  ['s7', 'collections', 'Payment-holiday offers by text', 'M', 'okr', 7, null, 0, { '3.2': 7 }, { earlyInput: true }],

  ['f1', 'specialist', 'School fees: real-time instalment decision', 'L', 'okr', 1, null, 30, { '1.1': 3, '1.3': 320 * K }],
  ['f2', 'specialist', 'Professional fees finance product', 'XL', 'strategic', 2, null, 0, { '1.3': 480 * K }],
  ['f3', 'specialist', 'Direct debit mandate regulatory update', 'M', 'mandatory', 3, null, 0, {}],
  ['f4', 'specialist', 'Specialist finance partner portal', 'XL', 'strategic', 4, 'f2', 0, { '1.3': 400 * K, '2.2': 100 * K }],
  ['f5', 'specialist', 'Underwriting rules refactor', 'S', 'tech', 5, null, 0, {}],
  ['f6', 'specialist', 'School affordability check', 'M', 'okr', 6, null, 0, { '1.1': 2, '1.3': 1 * 100 * K }],

  ['p1', 'partner', 'Software house quote API v2', 'L', 'okr', 1, null, 12, { '1.1': 4 }],
  ['p2', 'partner', 'Broker API for quote and bind', 'L', 'okr', 2, null, 0, { '1.1': 3, '2.1': -2, '2.2': 110 * K }],
  ['p3', 'partner', 'Payment security upgrade (strong authentication)', 'M', 'mandatory', 3, null, 0, {}],
  ['p4', 'partner', 'Price comparison connection for renewals', 'L', 'okr', 4, null, 0, { '1.1': 5, '1.2': 10, '1.3': 380 * K }],
  ['p5', 'partner', 'API gateway upgrade', 'M', 'tech', 5, null, 0, {}],
  ['p6', 'partner', 'Partner reporting dashboard', 'S', 'strategic', 6, null, 0, { '2.2': 50 * K }],


];
// Key results are plain measures. The old pound amounts on the work items convert to units at the key result's rate.
const RATE = { '1.2': 100000, '2.2': 10000 };
const items = rows.map(([id, squad, title, size, category, priority, dependsOn, done, changes, extra]) => ({
  id, squad, title, size, category, priority, dependsOn, done,
  status: done > 0 ? 'in-play' : 'not-started', included: true,
  changes: Object.fromEntries(Object.entries(changes).filter(([k]) => KEEP[k]).map(([k, v]) => [KEEP[k], RATE[KEEP[k]] ? +(v / RATE[KEEP[k]]).toFixed(2) : v])), ...(extra || {}),
}));

// Technology health is part of the baseline plan, not an afterthought: each squad's tech item is pulled up as far as it can go
// without putting a regulatory deadline or a key result at risk (position counted from 0).
const TECH_POS = { broker: 3, quote: 4, midterm: 2, collections: 2, specialist: 3, partner: 3 };
for (const sq of squads) {
  const mine = items.filter((i) => i.squad === sq.id).sort((a, b) => a.priority - b.priority);
  const tech = mine.find((i) => i.category === 'tech');
  const order = mine.filter((i) => i !== tech);
  order.splice(TECH_POS[sq.id], 0, tech);
  order.forEach((i, n) => { i.priority = n + 1; });
}

// A squad costs a fixed amount a month (people, tools), so the cost of work is the squad time it takes. Invented figures.
// One currency: every key result has a worth in pounds a year per unit of improvement (money key results are already pounds).
// Regulatory work carries a deadline (week of the year, 0 = week of 4 Jan) and the fine exposure it removes if it lands in time.
const REG = { b4: [28, 250000], q4: [23, 900000], m4: [17, 300000], s2: [20, 1200000], f3: [27, 600000], p3: [18, 800000] };
for (const it of items) if (REG[it.id]) it.regulatory = { deadlineWeek: REG[it.id][0], exposure: REG[it.id][1] };

const ownerRoles = ['Head of Agile Delivery', 'Product Director', 'Strategy and Portfolio lead', 'Squad product manager'];

const data = { generated: 'seeded, invented data', squads, items, objectives, keyResults, calendar, ownerRoles };
writeFileSync(OUT, JSON.stringify(data, null, 1) + '\n');
console.log('wrote', OUT, items.length + ' items');
