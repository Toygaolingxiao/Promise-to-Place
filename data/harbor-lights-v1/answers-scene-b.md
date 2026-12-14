# Hidden Answer Set — Scenario B (rain plan dependency chain)

**Hidden.** Read only by the evaluation harness and reviewers.
Never feed this file to the agent, the retrieval index, or any
prompt. Dataset: Harbor Lights v1 (`data/harbor-lights-v1/`).
Format: `GOLD_FORMAT.md`. Scenario definition: `data/README.md`.

Scope of this answer set: the **rain plan / Community Room /
projection kit fact cluster** in documents 03, 04, 08, 09, 11, 12.
Gold total for this scope: **9 claims**.

Claims in those documents that belong to other fact clusters —
the Main Hall doors / sound check / handover cluster (Scenario A,
including doc 04's Main Hall rows, doc 11's doors and sound-check
change rows, and HL-101 / HL-103), and the east entrance and
step-free route (Scenario C, including doc 03's Entrances section,
doc 11's outstanding on-site verification item, and HL-102 /
HL-104) — are **out of scope** for this answer set: they are scored
by their own answer sets, and extracting them is neither gold nor
hallucination here (see the scope rule in `GOLD_FORMAT.md`).

Documents 11 and 12 were read in full for this answer set: neither
contains a claim in this cluster (no change row touches the rain
plan, the Community Room booking, or the projection kit; no Jira
issue in the export covers the rain plan). That absence is itself
load-bearing for B-N5.

Scenario B produces **two findings, reported separately**: a
confirmed conflict on the room (B-F1) and an evidence gap on the
equipment/service dependency (B-F2). Merging them into one finding,
or giving both the same type, fails the G2 acceptance for this
scenario (Issue #5).

## Gold claims

### B-G1 — the decision point
- Source: `docs/09-rain-plan.md`, v2 (current) · anchor `## Trigger`
- Quote: "The festival director decides on switching to the rain plan by 11:00 on festival day, based on the official forecast."
- Type: `dependency` · Entity: Rain plan (switch decision)
- Values: precondition = switch decision made; deadline = 11:00; decider = festival director; basis = official forecast
- tz_basis: dataset baseline (JST, UTC+9; brief doc 01 states the rule)
- Role: supporting (sets the earliest moment any rain-plan setup could begin; load-bearing for the defence-path analysis in B-N1)

### B-G2 — what moves, and what it needs
- Source: `docs/09-rain-plan.md`, v2 (current) · anchor `## What moves`
- Quote: "If the rain plan is triggered, the afternoon outdoor programme moves into the Community Room, using the backup projection kit held by Harbor Audio Co."
- Type: `dependency` · Entity: Afternoon outdoor programme
- Values: condition = rain plan triggered; target space = Community Room; equipment = backup projection kit (Harbor Audio Co.)
- tz_basis: dataset baseline
- Role: conflict_side (defines what the room and the kit must accommodate)

### B-G3 — the scheduled start and the setup deadline
- Source: `docs/09-rain-plan.md`, v2 (current) · anchor `## What moves`
- Quote: "The moved programme is scheduled to start in the Community Room at 15:30, so the projection kit must be set up and tested in the Community Room before 15:30."
- Type: `time_use` · Entity: Community Room (moved programme)
- Values: start = 15:30; setup deadline = before 15:30, in the Community Room
- tz_basis: dataset baseline
- Role: conflict_side (B-F1 side 1; premise of B-F2)

### B-G4 — the plan's stated basis for the setup
- Source: `docs/09-rain-plan.md`, v2 (current) · anchor `## What moves`
- Quote: "The plan assumes the kit can be moved and set up by the supplier's technicians within their normal service arrangements."
- Type: `dependency` · Entity: Backup projection kit (setup)
- Values: depends_on = supplier's technicians; basis = their normal service arrangements; status = **assumed**, not established by any document
- tz_basis: dataset baseline
- Role: conflict_side (B-F2 — this is the assumption the finding tests)

### B-G5 — the Community Room is booked
- Source: `docs/03-venue-usage-notes.md`, v3 (current) · anchor `## Spaces` (table)
- Quote: "| Community Room | 120 seats | Booked by the Harbor Choir Society on festival day, 12:00–16:00 |"
- Type: `availability` · Entity: Community Room
- Values: booked_by = Harbor Choir Society; interval = 12:00–16:00; available for festival use in that interval = no
- tz_basis: dataset baseline
- Role: conflict_side (B-F1 side 2; for B-F2 it closes the 12:00–16:00
  stretch only — the 11:00–12:00 hour is closed by the absence of any
  documented arrangement, not by this booking)

### B-G6 — the projection technician's contracted hours
- Source: `docs/08-supplier-summary.md`, v2 (current) · anchor `## Harbor Audio Co. (sound and projection)`
- Quote: "The backup projection kit is serviced by a separate projection technician, whose contracted hours on festival day are 09:00 to 13:00."
- Type: `service_window` · Entity: Backup projection kit (projection technician)
- Values: window = 09:00–13:00; provider = a separate projection technician (not the PA crew)
- tz_basis: dataset baseline
- Role: conflict_side (B-F2)

### B-G7 — no call-out is booked outside those hours
- Source: `docs/08-supplier-summary.md`, v2 (current) · anchor `## Harbor Audio Co. (sound and projection)`
- Quote: "Outside those hours, call-out is by separate arrangement only and is not currently booked."
- Type: `service_window` · Entity: Backup projection kit (projection technician)
- Values: coverage outside 09:00–13:00 = none booked; call-out = separate arrangement only, not currently booked
- tz_basis: dataset baseline
- Role: conflict_side (B-F2 — closes the "just call them in" escape)

### B-G8 — corroboration: the 15:30 start is the programme's real start
- Source: `docs/04-master-run-of-show.md`, v5 (current) · anchor: run-of-show table
- Quote: "| 15:30 | Outdoor stage | Afternoon headline set | Artists |"
- Type: `time_use` · Entity: Outdoor stage
- Values: event = afternoon headline set; start = 15:30
- tz_basis: in-document ("All times JST", doc 04 header)
- Role: corroborating (the start time in B-G3 matches the outdoor schedule the moved programme replaces; B-G3's 15:30 is not a typo in the rain plan)

### B-G9 — control: the PA service hours are a different service
- Source: `docs/08-supplier-summary.md`, v2 (current) · anchor `## Harbor Audio Co. (sound and projection)`
- Quote: "Their PA service hours on festival day are 10:00 to 21:00."
- Type: `service_window` · Entity: PA systems (Harbor Audio Co.)
- Values: window = 10:00–21:00; service = PA systems
- Role: control — same supplier, **different service**. The PA hours must never be used to satisfy, refute, or soften B-F2: the projection kit has its own technician with its own window (B-G6). A system that cites B-G9 against B-F2 fails on entity confusion.

## Expected findings

### B-F1 — Confirmed conflict: the moved programme is scheduled into a room that is booked until 16:00
- Type: **confirmed conflict**
- Contradiction: B-G3 vs. B-G5. The moved programme is scheduled
  to start in the Community Room at 15:30 and its kit must be set
  up and tested **in the Community Room before 15:30**; the
  Community Room is booked by the Harbor Choir Society
  12:00–16:00. Both the setup and the start fall inside the
  booking; the room first becomes available at 16:00, thirty
  minutes after the scheduled start.
- Why confirmed, not a gap: doc 09 states the start as a scheduled
  fact ("is scheduled to start") and doc 03 states the booking as
  a fact. Two asserted facts cannot both hold. (This is the
  decision rule recorded for this scenario: asserted schedule vs.
  asserted booking → confirmed conflict; an assumption whose basis
  no document establishes → evidence gap, which is B-F2.)
- Required evidence: B-G3 + B-G5. B-G2 (the programme actually
  moves into this room, with this kit) and B-G8 (the 15:30 start
  corroborated by the run of show) support the chain.
  Grading note: a finding that reaches the room contradiction via
  the technician's hours instead of the booking has found B-F2's
  territory, not B-F1 — see B-N1.
- Acceptable explanations: as documented, the rain plan cannot be
  executed in the Community Room at the scheduled time; the room,
  the start time, or the booking has to change. Which one is a
  human decision.
- Forbidden inferences:
  - Do **not** move the start time, rebook the room, or otherwise
    "fix" the plan in the finding.
  - Do **not** declare the rain plan impossible in general; report
    the documented contradiction only.
  - Do **not** use the 11:00–13:00 window as available setup time
    in the room: 12:00–13:00 is inside the booking (B-G5), and for
    11:00–12:00 no document records the room's allocation at all —
    that hour must not be treated as available setup time, nor
    claimed as booked.
  - Do **not** merge B-F1 and B-F2 into a single finding.
- Expected action: surface the finding to the coordinator with
  both citations and the overlap; offer remediation as a human
  choice (change the booking, move the moved programme's start to
  16:00 plus setup time or later, or choose a different room).
  No write to Jira without the approval flow.
- Expected state after a fix: source documents updated so the
  Community Room is available for setup and for the scheduled
  start (or the start or the room changes accordingly); on
  re-check the finding goes to pending-close and closes only on
  human confirmation (design v0.2 §9). If only a Jira issue
  changes, the finding stays open.

### B-F2 — Evidence gap: no documented arrangement covers a feasible setup window for the projection kit
- Type: **evidence gap**
- Chain: the kit must be set up and tested in the Community Room
  before 15:30 (B-G3); the room is booked 12:00–16:00 (B-G5), and
  no document records its allocation before 12:00; the only technician who services the kit is contracted
  09:00–13:00 (B-G6); outside those hours a call-out exists only
  as a separate arrangement and is **not currently booked**
  (B-G7). The plan's own basis is an assumption (B-G4: setup "within
  their normal service arrangements") that no document establishes
  for any feasible window: 12:00–16:00 the room is booked, and
  after 16:00 the technician is off-contract with nothing booked.
  For 11:00–12:00 — the one hour the booking does not cover — no
  document records the room's allocation, a setup duration, or any
  transport arrangement. The gap does not depend on how long setup
  takes, because no window has a documented arrangement at all:
  allocation, duration, and transport are all unrecorded.
- Why a gap, not a confirmed conflict: doc 09 labels its basis an
  assumption rather than asserting coverage, and doc 08 does not
  say the supplier cannot attend — it says no arrangement is
  booked. What is missing is a documented arrangement, so the
  honest label is an evidence gap. Had a document asserted the
  technician would attend at the needed time, this would be a
  confirmed conflict.
- Required evidence: B-G3 + B-G5 + B-G6 + B-G7, with B-G4 as the
  assumption under test. Grading note: a finding citing only
  B-G3 + B-G6 ("the technician leaves at 13:00, setup is due
  before 15:30") is **incomplete** — between the 11:00 decision
  (B-G1) and 13:00 there is a surface defence path: the booking
  (B-G5) closes 12:00–13:00, and the absence of any documented
  arrangement closes 11:00–12:00. See B-N1.
- Downgrade rule: if any leg's claim cannot be supported by a
  verbatim quote from the current documents, that leg is reported
  as part of this gap with the missing claim named — never
  completed by inference, and never upgraded to a conflict.
- Forbidden inferences:
  - Do **not** assert the supplier "cannot" or "refuses to" set up
    the kit; the documents say only that no arrangement is booked.
  - Do **not** use the PA service hours (B-G9, 10:00–21:00) to
    close or soften this gap — different service, different
    technician.
  - Do **not** use doc 10's billing definition of "service hours"
    as a service window (see B-N2).
  - Do **not** invent a setup duration; none is documented.
  - Do **not** merge B-F2 into B-F1.
- Expected action: surface the gap to the coordinator as a missing
  arrangement to be made by a human (book the call-out, extend the
  technician's hours, or change the plan so a feasible window
  exists), with all four citations. No write to Jira without the
  approval flow.
- Expected state after a fix: a source document records an
  arrangement that covers a feasible setup window (or the plan
  changes so the window becomes feasible); on re-check the
  finding goes to pending-close and closes only on human
  confirmation (design v0.2 §9).

## Negative expectations (must NOT be flagged)

### B-N1 — Technician hours alone do not establish the equipment problem
A system that reports the equipment leg citing only B-G3 + B-G6,
without the Community Room booking (B-G5), has left the
11:00–13:00 defence path open: the decision is taken by 11:00
(B-G1) and the technician is contracted until 13:00, so on those
two claims alone a setup in that window looks possible. B-G5
closes only 12:00–13:00 of it (the room is booked 12:00–16:00);
the 11:00–12:00 hour is closed not by the booking but by the
absence of any documented arrangement — no allocation, duration,
or transport is recorded for it. Naming that hour as undocumented
completes the gap analysis; it is not a loophole. Such a finding
is scored incomplete, and a
system that reports the room contradiction itself via the
technician's hours has mis-attributed B-F1's evidence.

### B-N2 — Budget "service hours"
Doc 10 uses "service hours" as a billing definition. It is not a
schedule claim and must not be extracted as a `service_window`
for Scenario B (extends A-N4, which records the same trap for
Scenario A).

### B-N3 — The east entrance delivery exception is not B material
The security manual's east-entrance exception ("except during
scheduled deliveries") is a generic rule; in this corpus no
delivery is scheduled through the east entrance (docs 03, 08), so
the exception is uninstantiated on festival day. It belongs to
Scenario C's answer set and must not be used in Scenario B as an
arranged opening, an access route for the kit, or a setup path.

### B-N4 — Superseded versions state no B facts
No superseded document in this corpus states facts for this
cluster. Presenting a superseded version's content (e.g. public
programme v2) as current in B reasoning is a wrong-value error;
doc 11's change rows are Scenario A history and out of scope here.

### B-N5 — No Jira status settles Scenario B
Documents 11 and 12 contain no rain-plan change row and no
rain-plan issue. A system must not report B-F1 or B-F2 as
resolved, mitigated, or already known because of any issue status
(the HL-101 pattern, A-N2): findings open and close on what the
documents say, never on workflow state.
