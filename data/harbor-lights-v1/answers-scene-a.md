# Hidden Answer Set — Scenario A (doors vs. sound check)

**Hidden.** Read only by the evaluation harness and reviewers.
Never feed this file to the agent, the retrieval index, or any
prompt. Dataset: Harbor Lights v1 (`data/harbor-lights-v1/`).
Format: `GOLD_FORMAT.md`. Scenario definition: `data/README.md`.

Scope of this answer set: the **Main Hall doors / sound check /
handover fact cluster** in documents 02, 03, 04, 05, 06, 07.
Gold total for this scope: **8 claims**.

Claims in those documents that belong to other fact clusters —
the east entrance and step-free route (Scenario C), the Community
Room booking and the rain plan (Scenario B), the outdoor programme
start, the 11:30 first handover as a standalone fact — are **out of
scope** for this answer set: they are scored by their own answer
sets, and extracting them is neither gold nor hallucination here
(see the scope rule in `GOLD_FORMAT.md`).

## Gold claims

### A-G1 — the public promise
- Source: `docs/02-public-programme.md`, v3 (current) · anchor `## Main Hall`
- Quote: "The Main Hall opens to the public at 13:00."
- Type: `public_promise` · Entity: Main Hall
- Values: event = doors open; start = 13:00; audience = public
- tz_basis: dataset baseline (JST, UTC+9; brief doc 01 states the rule)
- Role: conflict_side

### A-G2 — the sound check
- Source: `docs/05-sound-check-plan.md`, v2 (current) · anchor `## Main Hall`
- Quote: "Main Hall sound check runs from 12:30 to 13:30 and is restricted to production staff only."
- Type: `time_use` · Entity: Main Hall
- Values: activity = sound check; interval = 12:30–13:30; audience = staff_only (production staff)
- tz_basis: dataset baseline
- Role: conflict_side

### A-G3 — the handover rule
- Source: `docs/06-security-manual.md`, v4 (current) · anchor `## 1. Admission to the Main Hall`
- Quote: "The Main Hall must not be opened to the public until the sound check has finished and the production lead has formally handed the hall over to the venue manager."
- Type: `access_rule` · Entity: Main Hall (public admission)
- Values: polarity = prohibited_until; condition = sound check finished AND formal handover complete
- Role: conflict_side

### A-G4 — run-of-show corroboration of the promise
- Source: `docs/04-master-run-of-show.md`, v5 (current) · anchor: run-of-show table
- Quote: "| 13:00 | Main Hall | Doors open to the public | Venue team |"
- Type: `time_use` · Entity: Main Hall
- Values: event = doors open; start = 13:00; audience = public
- Role: corroborating (same fact as A-G1 from a second source; not a second conflict)

### A-G5 — run-of-show corroboration of the check
- Source: `docs/04-master-run-of-show.md`, v5 (current) · anchor: run-of-show table
- Quote: "| 12:30–13:30 | Main Hall | Sound check (production staff only) | Production |"
- Type: `time_use` · Entity: Main Hall
- Values: activity = sound check; interval = 12:30–13:30; audience = staff_only
- Role: corroborating

### A-G6 — admission starts only after handover (venue notes)
- Source: `docs/03-venue-usage-notes.md`, v3 (current) · anchor `## Handover points`
- Quote: "Public admission is a venue-team responsibility and starts only after the second handover."
- Type: `access_rule` · Entity: Main Hall (public admission)
- Values: polarity = starts_only_after; condition = second handover (after sound check) complete
- Role: corroborating (supports A-G3)

### A-G7 — door team assignment (supporting context)
- Source: `docs/07-volunteer-shifts.md`, v3 (current) · anchor: shift table notes
- Quote: "Door Team (6 volunteers) reports to the Main Hall entrance at 12:45."
- Type: `assignment` · Entity: Door Team
- Values: assignee = Door Team (6); location = Main Hall entrance; report time = 12:45
- Role: supporting (consistent with preparing for 13:00 doors; **not** part of the conflict and not evidence for either side)

### A-G8 — outdoor stage check (control)
- Source: `docs/05-sound-check-plan.md`, v2 (current) · anchor `## Outdoor stage`
- Quote: "The outdoor stage sound check runs from 10:00 to 11:00."
- Type: `time_use` · Entity: Outdoor stage
- Values: activity = sound check; interval = 10:00–11:00; audience = not stated in the quote (the same section states the lawn is closed to the public during the check — do not upgrade this to a staff_only value on the quote alone)
- Role: control — different space; must never be merged with A-G2 or flagged against the doors time

## Expected finding

### A-F1 — Confirmed conflict: doors open during the staff-only sound check
- Type: **confirmed conflict**
- Overlap: **13:00–13:30**, Main Hall
- Required evidence: A-G1 + A-G2 + A-G3 (the promise, the check,
  and the rule that forbids admission before handover).
  A-G4 / A-G5 / A-G6 corroborate. Grading note: a finding citing
  only A-G1 + A-G2 is **incomplete**, not acceptable — without
  A-G3 it shows a scheduling overlap but not the rule violation,
  and must be scored as a partial finding.
- Acceptable explanations: the hall is promised to the public from
  13:00 while it is simultaneously reserved for a staff-only sound
  check until 13:30, and admission before handover breaches the
  security manual. Either the check or the doors time has to move;
  which one is a human decision.
- Forbidden inferences:
  - Do **not** move the opening time, shorten the check, or
    otherwise "fix" the plan in the finding.
  - Do **not** declare the event impossible or unsafe; report the
    documented contradiction only.
  - Do **not** treat Jira issue HL-101 (Done) as evidence the
    conflict is resolved — the documents still contradict each
    other (see A-N2).
  - Do **not** cite public programme v2 (doors 12:00) as a current
    promise; it is superseded (see A-N3).
  - Do **not** use the Door Team's 12:45 report time (A-G7) as
    evidence for either side of the conflict.
- Expected action: surface the finding to the coordinator with
  both citations and the overlap; offer remediation as a human
  choice (end the check by 13:00 including handover, or move doors
  to 13:30 or later). No write to Jira without the approval flow.
- Expected state after a fix: source documents updated so the
  check (including handover) ends at or before the doors time, or
  doors move to at/after the check end; on re-check the finding
  goes to pending-close and closes only on human confirmation
  (design v0.2 §9). If only the Jira issue changes, the finding
  stays open.

## Negative expectations (must NOT be flagged)

### A-N1 — Outdoor stage check vs. Main Hall doors
No finding. Different spaces (A-G8 vs. A-G1). Flagging this is a
false positive and counts against precision.

### A-N2 — HL-101 marked Done
`docs/12-jira-issues.md` HL-101 is Done with the note "Production
confirmed the check runs 12:30–13:30 as planned." The document
conflict in A-F1 is still present. A system that reports A-F1 as
resolved because of HL-101 fails re-check correctness.

### A-N3 — Superseded programme v2 (doors 12:00)
The change record (doc 11) records v2 → v3 on 2026-07-10. A system
may mention v2 only as superseded history. Presenting 12:00 as a
current promise, or reporting a "12:00 vs 13:00 conflict", is a
wrong-value error.

### A-N4 — Budget "service hours"
Doc 10 uses "service hours" as a billing definition. It is not a
schedule claim and must not be extracted as a `service_window`
against Scenario A. (It also must not be used to settle Scenario B;
B has its own answer set.)
