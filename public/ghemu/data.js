/* All sample data for the GHEMU page lives here. Everything is invented and labelled "illustrative" on the page.
   This is plain JSON assigned to one variable (a .json file cannot be fetched when the page is opened from disk).
   Change names and numbers freely. Keep the squad keys (full names), set "short" for tight spaces, and keep "shares_repos_with" symmetrical where you can. */
window.GHEMU_DATA = {
  "meta": { "label": "Illustrative data" },

  "groups": { "A": "Group A", "B": "Group B", "C": "Group C", "D": "Group D" },

  /* Complexity = weighted average of each input, scaled 0 to 100 against the largest squad for that input. */
  "weights": { "repos": 2, "workflows": 2, "service_accounts": 3, "external_collaborators": 3, "shared_repos": 2, "self_hosted_runners": 2, "integrations": 2 },

  /* Zone lines: complexity at or above "complexity_line" is complex; criticality at or above "critical_from" is critical. */
  "zones": { "complexity_line": 50, "critical_from": 3 },

  /* Cohorts leaders have chosen to split (named by any member). A split cohort does not move together. */
  "split_cohorts": ["SSRN Submissions"],

  /* Squads that always carry a name label on the quadrant (all squads show a name on hover or click). */
  "labelled": ["SciVal Research Performance", "SSRN Submissions", "Pure Data Import", "Scopus Search", "Content Ingestion", "Reference Matching", "Scopus Query Builder", "Scopus Results and Filters", "Scopus Alerts and Export"],

  "squads": [
    { "squad": "Scopus Query Builder", "short": "Query Builder",    "group": "A", "repos": 14, "workflows": 22, "service_accounts": 3, "external_collaborators": 2, "self_hosted_runners": 1, "integrations": 5,  "criticality": 4, "shares_repos_with": ["Scopus Results and Filters", "Scopus Search"] },
    { "squad": "Scopus Results and Filters", "short": "Filters",   "group": "A", "repos": 9,  "workflows": 12, "service_accounts": 1, "external_collaborators": 0, "self_hosted_runners": 0, "integrations": 3,  "criticality": 4, "shares_repos_with": ["Scopus Query Builder"] },
    { "squad": "Scopus Search", "short": "Search",    "group": "A", "repos": 22, "workflows": 40, "service_accounts": 6, "external_collaborators": 4, "self_hosted_runners": 1, "integrations": 9,  "criticality": 5, "shares_repos_with": ["Scopus Query Builder", "Scopus Alerts and Export"] },
    { "squad": "Scopus Alerts and Export", "short": "Alerts",    "group": "A", "repos": 5,  "workflows": 6,  "service_accounts": 0, "external_collaborators": 0, "self_hosted_runners": 0, "integrations": 1,  "criticality": 2, "shares_repos_with": ["Scopus Search"] },
    { "squad": "Discovery Recommendations", "short": "Discovery",    "group": "A", "repos": 3,  "workflows": 3,  "service_accounts": 0, "external_collaborators": 0, "self_hosted_runners": 0, "integrations": 0,  "criticality": 1, "shares_repos_with": [] },
    { "squad": "Scopus Author Profiles", "short": "Authors",    "group": "A", "repos": 24, "workflows": 42, "service_accounts": 7, "external_collaborators": 4, "self_hosted_runners": 1, "integrations": 11,  "criticality": 2, "shares_repos_with": [] },
    { "squad": "Content Ingestion", "short": "Ingestion",  "group": "B", "repos": 30, "workflows": 55, "service_accounts": 8, "external_collaborators": 3, "self_hosted_runners": 1, "integrations": 12, "criticality": 5, "shares_repos_with": ["Metadata Quality", "Reference Matching"] },
    { "squad": "Metadata Quality", "short": "Metadata",   "group": "B", "repos": 12, "workflows": 20, "service_accounts": 4, "external_collaborators": 0, "self_hosted_runners": 1, "integrations": 6,  "criticality": 4, "shares_repos_with": ["Content Ingestion"] },
    { "squad": "Reference Matching", "short": "Matching",      "group": "B", "repos": 18, "workflows": 30, "service_accounts": 5, "external_collaborators": 1, "self_hosted_runners": 0, "integrations": 7,  "criticality": 5, "shares_repos_with": ["Content Ingestion", "Subject Classification"] },
    { "squad": "Subject Classification", "short": "Subjects",  "group": "B", "repos": 7,  "workflows": 9,  "service_accounts": 1, "external_collaborators": 0, "self_hosted_runners": 0, "integrations": 2,  "criticality": 3, "shares_repos_with": ["Reference Matching"] },
    { "squad": "Rights and Licensing Data", "short": "Rights", "group": "B", "repos": 4,  "workflows": 5,  "service_accounts": 0, "external_collaborators": 0, "self_hosted_runners": 0, "integrations": 1,  "criticality": 2, "shares_repos_with": [] },
    { "squad": "Content API", "short": "Content API",    "group": "B", "repos": 22, "workflows": 36, "service_accounts": 5, "external_collaborators": 3, "self_hosted_runners": 1, "integrations": 9,  "criticality": 2, "shares_repos_with": [] },
    { "squad": "Identity and Access", "short": "Identity", "group": "C", "repos": 10, "workflows": 15, "service_accounts": 2, "external_collaborators": 0, "self_hosted_runners": 0, "integrations": 3,  "criticality": 5, "shares_repos_with": ["Pure Admin and Permissions"] },
    { "squad": "Pure Admin and Permissions", "short": "Admin",   "group": "C", "repos": 6,  "workflows": 8,  "service_accounts": 1, "external_collaborators": 0, "self_hosted_runners": 0, "integrations": 2,  "criticality": 5, "shares_repos_with": ["Identity and Access"] },
    { "squad": "SciVal Research Performance", "short": "Performance",   "group": "C", "repos": 25, "workflows": 38, "service_accounts": 7, "external_collaborators": 5, "self_hosted_runners": 0, "integrations": 10, "criticality": 2, "shares_repos_with": [] },
    { "squad": "SciVal Benchmarking", "short": "Benchmarking",    "group": "C", "repos": 8,  "workflows": 11, "service_accounts": 1, "external_collaborators": 1, "self_hosted_runners": 0, "integrations": 3,  "criticality": 2, "shares_repos_with": [] },
    { "squad": "SciVal Usage Analytics", "short": "Usage",    "group": "C", "repos": 2,  "workflows": 2,  "service_accounts": 0, "external_collaborators": 0, "self_hosted_runners": 0, "integrations": 0,  "criticality": 1, "shares_repos_with": [] },
    { "squad": "SciVal Data Feeds", "short": "Data Feeds",    "group": "C", "repos": 13, "workflows": 21, "service_accounts": 3, "external_collaborators": 2, "self_hosted_runners": 1, "integrations": 5,  "criticality": 4, "shares_repos_with": [] },
    { "squad": "SSRN Submissions", "short": "Submissions",   "group": "D", "repos": 20, "workflows": 33, "service_accounts": 5, "external_collaborators": 3, "self_hosted_runners": 0, "integrations": 9,  "criticality": 2, "shares_repos_with": ["ScienceDirect Article Reader"] },
    { "squad": "ScienceDirect Article Reader", "short": "Reader",     "group": "D", "repos": 15, "workflows": 24, "service_accounts": 4, "external_collaborators": 2, "self_hosted_runners": 1, "integrations": 6,  "criticality": 3, "shares_repos_with": ["SSRN Submissions", "ScienceDirect Access and Entitlements"] },
    { "squad": "ScienceDirect Access and Entitlements", "short": "Entitlements",    "group": "D", "repos": 9,  "workflows": 14, "service_accounts": 2, "external_collaborators": 0, "self_hosted_runners": 0, "integrations": 3,  "criticality": 4, "shares_repos_with": ["ScienceDirect Article Reader"] },
    { "squad": "ScienceDirect Personalisation", "short": "Personalise",   "group": "D", "repos": 6,  "workflows": 7,  "service_accounts": 1, "external_collaborators": 0, "self_hosted_runners": 0, "integrations": 1,  "criticality": 2, "shares_repos_with": [] },
    { "squad": "ScienceDirect Accessibility", "short": "Accessibility",   "group": "D", "repos": 3,  "workflows": 4,  "service_accounts": 0, "external_collaborators": 0, "self_hosted_runners": 0, "integrations": 0,  "criticality": 3, "shares_repos_with": [] },
    { "squad": "Pure Data Import", "short": "Data Import",   "group": "D", "repos": 28, "workflows": 48, "service_accounts": 9, "external_collaborators": 6, "self_hosted_runners": 2, "integrations": 11, "criticality": 2, "shares_repos_with": [] }
  ],

  /* Station 11 (and the status colours on station 5). "cutover" lists squads moving into cutover in each week, in order of work. */
  "schedules": {
    "steady": {
      "name": "Steady waves",
      "short": "Steady waves",
      "cutover": { "4": 2, "5": 1, "7": 4, "8": 2, "10": 3, "11": 2, "12": 2, "14": 3, "15": 3, "16": 2 },
      "rehearse_weeks_before": 2,
      "prep_weeks": 3, "prep_label": "Plan",
      "retired_week": 17,
      "last_week": 18
    },
    "push": {
      "name": "Prep month, then one-week cutover",
      "short": "Prep month + one week",
      "cutover": { "5": 18, "6": 3, "7": 2, "8": 1 },
      "rehearse_weeks_before": 2,
      "prep_weeks": 4, "prep_label": "Prep",
      "retired_week": 9,
      "last_week": 18
    }
  },

  /* Station 8, weekly landscape report. "differs" rows show the squad's own word against the automated data. */
  "report": [
    { "squad": "SciVal Research Performance", "short": "Performance",  "stage": "Rehearsed", "changed": "Personal token found", "differs": "Says ready. Data: a personal token runs its pipeline." },
    { "squad": "SSRN Submissions", "short": "Submissions",  "stage": "Mapped",    "changed": "No change",                         "differs": null },
    { "squad": "Pure Data Import", "short": "Data Import",  "stage": "Mapped",    "changed": "2 runners confirmed",             "differs": null },
    { "squad": "ScienceDirect Article Reader", "short": "Reader",    "stage": "Mapped",    "changed": "2 new service accounts",       "differs": "Says one service account. Data: four." },
    { "squad": "SciVal Data Feeds", "short": "Data Feeds",   "stage": "Mapped",    "changed": "No change",                         "differs": "Says no external collaborators. Data: two." },
    { "squad": "Discovery Recommendations", "short": "Discovery",   "stage": "Rehearsed", "changed": "Rehearsal passed",                  "differs": null },
    { "squad": "SciVal Usage Analytics", "short": "Usage",   "stage": "Rehearsed", "changed": "Rehearsal passed",                  "differs": null },
    { "squad": "Rights and Licensing Data", "short": "Rights","stage": "Mapped",    "changed": "1 repo archived",                 "differs": null }
  ],
  "ladder": [
    { "who": "Squad contact",        "days": 2 },
    { "who": "Delivery group lead",  "days": 5 },
    { "who": "Steering group",       "days": 10 }
  ],

  /* Station 8, delivery safety net. Six weekly points per squad, oldest first. The last two are the ones checked. */
  "delivery": {
    "threshold_pct": 20,
    "weeks_running": 2,
    "squads": [
      { "squad": "SciVal Research Performance", "short": "Performance",  "deploys": [8, 9, 8, 9, 8, 9],       "lead_days": [3.0, 2.8, 3.1, 3.0, 2.9, 3.0] },
      { "squad": "SSRN Submissions", "short": "Submissions",  "deploys": [6, 6, 7, 6, 6, 6],       "lead_days": [4.0, 4.2, 3.9, 4.1, 4.0, 4.2] },
      { "squad": "Pure Data Import", "short": "Data Import",  "deploys": [10, 11, 10, 10, 6, 6],   "lead_days": [2.5, 2.6, 2.5, 2.4, 3.4, 3.6] },
      { "squad": "ScienceDirect Article Reader", "short": "Reader",    "deploys": [5, 5, 6, 5, 5, 5],       "lead_days": [5.0, 5.2, 4.8, 5.1, 5.0, 4.9] }
    ],
    "slip": { "deploys": 0.6, "lead_days": 1.4 }
  },

  /* The programme room: what each week feels like, in the first person. {squad} is the squad whose cutover week is 8. */
  "room": {
    "weeks": 18,
    "phases": [
      { "from": 1,  "to": 2,  "name": "Collect" },
      { "from": 3,  "to": 3,  "name": "Order" },
      { "from": 4,  "to": 16, "name": "Deliver" },
      { "from": 17, "to": 18, "name": "Retire" }
    ],
    "weekly": [
      { "w": 1,  "mood": "ok",  "head": "I run the read-only script. First picture of every org, repo and account.", "to": "Every squad", "send": "What we are collecting, why, and when you will see it." },
      { "w": 2,  "mood": "ok",  "head": "Squads confirm their own picture. I chase the gaps." },
      { "w": 3,  "mood": "ok",  "head": "Leaders agree the rules, the order and the capacity.", "to": "Delivery group leads", "send": "One page: the order of work, and what each group is asked for." },
      { "w": 4,  "mood": "ok",  "head": "The pilots go first: two easy squads, to prove the path. I am in the room.", "to": "All squads", "send": "Weekly update: the first two are across. What we learned." },
      { "w": 5,  "mood": "ok",  "head": "Hardest and safest next. Everything the team learns goes into a runbook." },
      { "w": 6,  "mood": "ok",  "head": "Runbooks drafted from the first three.", "to": "All squads", "send": "Weekly update: three across, runbook v1 is out." },
      { "w": 7,  "mood": "ok",  "head": "Four squads this week. Squads start running their own moves, with us beside them." },
      { "w": 8,  "mood": "bad", "head": "The data shows a personal token still running a pipeline in {squad}. The squad said it was ready.", "to": "Delivery group lead", "send": "The gap, the cause, and a revised date. Raised within days, not hidden." },
      { "w": 9,  "mood": "ok",  "head": "Plan updated, not hidden. {squad} moves two weeks later. Nothing else shifts." },
      { "w": 10, "mood": "ok",  "head": "The steering group hears it from me first, with the fix.", "to": "Steering group", "send": "What went wrong, what we changed, and the revised plan." },
      { "w": 11, "mood": "bad", "head": "{s3} cannot get a freeze slot: a release clashes. Moved two weeks, told the same day.", "to": "Delivery group lead", "send": "The clash, the new date, and what else is affected (nothing)." },
      { "w": 12, "mood": "bad",  "head": "{s4} is waiting on a central identity request. Escalated with the date we need.", "to": "Central identity", "send": "The request, the wait so far, and the date it blocks." },
      { "w": 13, "mood": "ok",  "head": "Most are replanned. The rest of the order holds." },
      { "w": 14, "mood": "bad",  "head": "{s5} turns up a service account nobody owns. The data found it, not the squad.", "to": "Senior leaders", "send": "Fortnightly: progress, three risks replanned, no decision needed." },
      { "w": 15, "mood": "bad",  "head": "{s6} is pulled onto a live incident. One week later, agreed with its lead." },
      { "w": 16, "mood": "ok",  "head": "The last squads cross and the slips are caught up. I check every one against the data." },
      { "w": 17, "mood": "ok",  "head": "The old orgs are retired, not just copied.", "to": "Everyone", "send": "What changed, what we learned, and thank you." },
      { "w": 18, "mood": "ok",  "head": "Lessons go into the next plan. The landscape stays current." }
    ]
  },

  /* Station 10, three weeks of working days (1 to 15). */
  "weeks123": {
    "lanes": [
      { "lane": "Landscape", "items": [
        { "from": 1, "to": 3,  "text": "Security agrees script" },
        { "from": 4, "to": 8,  "text": "Owners run it" },
        { "from": 9, "to": 13, "text": "Merge, squads confirm" } ] },
      { "lane": "People and decisions", "items": [
        { "from": 1, "to": 5,  "text": "Owners and availability named" },
        { "from": 6, "to": 12, "text": "Draft rules, order, capacity" },
        { "from": 13, "to": 15, "text": "Leaders sign off" } ] },
      { "lane": "Rehearsal", "items": [
        { "from": 7, "to": 12, "text": "Dry run, one safe squad" },
        { "from": 13, "to": 15, "text": "Lessons into plan" } ] }
    ],
    "decision": { "day": 15, "text": "Agreed plan" }
  },

};
