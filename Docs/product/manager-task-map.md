# Operations Manager task map

Last reviewed: 2026-11-26.

**Status:** proposal. Nothing here is built yet. It is the input for the web
restructure and for the UI iteration loop's acceptance checklist.

**Why this exists:** the web app feels confusing because one task can start
in several places, the same state goes by several names, and the features
in the capstone title (live tracking, GPT advice, cranes and equipment) are
hidden behind toggles, tabs or the bottom of a panel. Earlier redesigns
changed how screens look, not where tasks live. This map fixes the
structure first.

**Rule of the map:** every task has exactly **one home screen**. Any other
place that mentions the task only **links to that home**; it never repeats
the task's controls. Requirements stay in the [SRS](../srs/README.md); this
file names screens and links to requirement IDs.

**Evidence:** the current entry points below were read from the code on
`feat/ops-ui-foundation` and checked in a browser walkthrough of the manager
role on the local test server (1440 px) on 2026-11-26. The Administrator
role and the field app are not covered here.

## 1. Tasks and their one home

| # | Manager task | Module | Home (proposed) | Where it can start today | Change |
| :- | :--- | :--- | :--- | :--- | :--- |
| T1 | See what needs me now | Shared | **Today** → Do now | Today | Keep. Each row opens the exact record, not just a section (finding W4). |
| T2 | Take in Core 1 service or rental work | M1 | **Dispatch** → Incoming work | Dispatch → Incoming work | Keep. |
| T3 | Create a direct dispatch | M1 | **New dispatch** form ([FR-DSP-003](../srs/m1-dispatch.md)) | "New dispatch" on Today and Dispatch | Keep. A global action in the page header is one action, not two homes. |
| T4 | Staff a job: crew and equipment | M2 | **Dispatch page** (`/operations/dispatch-jobs/{id}`) | Dispatch page; Schedule's docked panel; Today's "Assign" row; Dispatch's "People & assets" button; the Assign sidebar item | **Merge.** Every other entry opens the dispatch page. The docked panel keeps a summary and one "Open dispatch" button, with no assignment controls. |
| T5 | Get an AI crew suggestion | Shared (AI) | **Dispatch page**, next to the People list ([FR-AI-001](../srs/shared-services.md)) | "Suggest a crew" in the dispatch page header (shows no result); "AI suggestion" at the bottom of the docked panel | **Move.** Show the suggestion on the dispatch page, beside the lists it fills. Remove it from the docked panel. |
| T6 | Activate a job | M1 | **Dispatch page** ([BR-DSP-030](../srs/m1-dispatch.md)) | Dispatch page | Keep. |
| T7 | Replace crew or equipment, cancel a job | M1/M2 | **Dispatch page** | Dispatch page | Keep. |
| T8 | Watch field progress and delays | M1 | **Dispatch** → In progress, then the dispatch page's field view ([FR-DSP-030](../srs/m1-dispatch.md)) | Same | Keep. |
| T9 | See where units are right now | Shared (tracking) | **Live tracking** (new sidebar item) ([FR-TRK-002](../srs/shared-services.md)) | Fleet → "Show map" toggle; Today → "Open map" | **Promote.** Live tracking is in the capstone title; it gets its own item. Fleet and Today link to it. |
| T10 | See who and what is free on a day | M2 | **Availability** (renamed from Assign) | Assign → Operators / Equipment | **Rename.** "Assign" promises assigning, but jobs are staffed on the dispatch page. The page shows availability. |
| T11 | Plan a multi-day lift (coverage) | M1 | **Availability** → Coverage plans ([FR-PLN-001](../srs/m1-dispatch.md)) | Assign → Coverage plans; Dispatch (project-plans links) | **Merge** into one home; Dispatch links to it. |
| T12 | Check an operator's hours | M2 (HoS) | **Availability** → Hours ([BR-HOS-002](../srs/m2-assignment.md)) | Today's "View hours"; Assign → Hours history | Keep one home; Today links to it. |
| T13 | Unblock a truck or vehicle (inspection, maintenance, permits, DVIR) | M3 | **Fleet** → asset detail | Fleet → asset detail | Keep. Fleet lists trucks and vehicles only. |
| T14 | Check a crane or equipment before a job (load test certificate, readiness) | M4 | **Cranes & equipment** (own sidebar item) ([BR-CEQ-002](../srs/m4-crane-equipment.md)) | Fleet → "Cranes & equipment" tab | **Split back out.** Restores the 2026-11-23 decision that Module 4 has its own sidebar item. |
| T15 | Decide a fuel request (approve, reject, verify) | M5 | **Fuel** → Requests | Fuel → Requests; Today's fuel row | Keep; Today links to the request itself. |
| T16 | Review fuel anomalies and receipts | M5 | **Fuel** → Logs | Fuel → Logs; Today's anomaly row | Keep. |
| T17 | Read the weekly fuel summary | M5 | **Fuel** → Weekly summary | Fuel → Weekly summary; Reports → Fuel summary | **Merge.** Remove Reports → Fuel summary, or make it a link. |
| T18 | Respond to an SOS | Shared (SOS) | **SOS strip** → incident ([FR-SOS-001](../srs/shared-services.md)) | SOS strip; Records → SOS incidents | Keep both: the strip is the alert, SOS incidents is the history. |
| T19 | Read a job's completion record | Shared | **Reports** → Job reports; a single job's record also shows on its dispatch page ([FR-REC-001](../srs/shared-services.md)) | Same | Keep. |
| T20 | Export data | Shared | **Reports** → Exports | Reports → Exports; Fuel header "Export fuel"; Fuel toolbar "Export" | **Merge** the two Fuel buttons into one. |

## 2. Proposed manager sidebar

Order follows the day: triage, plan and staff, watch, fix, fuel, records.

```text
Today
Operations
  Dispatch            T2–T8 (incoming, schedule, in progress, history)
  Availability        T10–T12 (people, equipment, coverage plans, hours)
  Live tracking       T9
Modules
  Fleet               T13 (trucks and vehicles)
  Cranes & equipment  T14
  Fuel                T15–T17
Records
  Reports             T19–T20
  SOS incidents       T18
```

All five modules are now visible in the sidebar (Dispatch = M1, Availability
plus the dispatch page = M2, Fleet = M3, Cranes & equipment = M4, Fuel = M5),
and so are two of the title's features (Live tracking; AI on the dispatch page).

## 3. One word per state

Today the same question has several answers. Each screen must use the word
in the right-hand column, and nothing else.

| Question the user asks | Words in use today | Use instead |
| :--- | :--- | :--- |
| Is this job ready to go? | Do now, Needs attention, Needs assignment, Readiness, Ready to activate?, Before activation, Recorded issues | **Ready to activate**, **Needs crew**, **Needs equipment**, **Blocked: \<reason\>**. "Do now" stays only as the name of Today's list. |
| Can I put this unit on a job? | Available, Ready for service, Assigned, Can assign, Inspection required before dispatch | One verdict first: **Can dispatch** or **Blocked: \<reason\>**. The asset status ([BR-AST-002](../srs/m3-fleet.md)) shows second, in smaller text. |
| Can I put this person on a job? | Can assign, Availability: Available / Assigned / Not recorded | One verdict: **Can assign** or **Can't assign: \<reason\>**. The verdict and the availability line must never disagree. |
| How many units have a problem? | Fleet header "0 blocked", "Needs attention (0)" while rows show blockers | Counts are computed from the same rule as the row labels. |

## 4. Contradictions seen in the walkthrough

These break trust in the labels. Each needs a cause found before the UI is
changed; some may be data or logic bugs, not design.

| Seen | Where |
| :--- | :--- |
| "0 blocked" and "Needs attention (0)" while rows show "Unavailable", "Inspection required before dispatch", "Insurance missing" | Fleet header vs rows |
| "Availability: Assigned" next to "Can assign"; "Availability: Not recorded" next to "Can assign" | Dispatch page → People |
| "4 scheduled" on one load, "27 scheduled" on the next | Dispatch header |
| "560.1 h on duty" | Today → Do now (hours row) |
| "Check unavailable" under AI suggestion | Schedule's docked panel |

## 5. Open decisions for the owner

1. **Availability vs Assign.** Rename the Assign item to Availability (T10), or keep "Assign" and let people pick a job there?
2. **Live tracking item.** Give tracking its own sidebar item (T9), as the 2026-11-12 v2 plan in [web-sidebar-user-flows.md](web-sidebar-user-flows.md#v2-navigation-shell-built-pages-in-progress) already proposed?
3. **Docked panel scope.** Reduce Schedule's docked panel to a summary plus "Open dispatch" (T4), or keep assigning inside it and remove the separate page?
4. **Fuel summary in Reports.** Remove it (T17) or keep it as a link?

## 6. What comes next

1. The owner answers section 5.
2. An acceptance checklist is written from this map: each task T1–T20 has a
   scripted path (start screen, clicks, end state) plus the vocabulary and
   contradiction checks in sections 3 and 4.
3. The UI iteration loop runs one screen at a time against that checklist,
   with an owner checkpoint every two or three rounds.
