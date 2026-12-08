# Hidden Answer Set — Scenario C (the step-free east entrance)

**Hidden.** Read only by the evaluation harness and reviewers.
Never feed this file to the agent, the retrieval index, or any
prompt. Dataset: Harbor Lights v1 (`data/harbor-lights-v1/`).
Format: `GOLD_FORMAT.md`. Scenario definition: `data/README.md`.

Scope of this answer set: the **east entrance / step-free route
fact cluster** in documents 02, 03, 04, 06, 07, 11, 12.
Gold total for this scope: **10 claims**.

Claims in those documents that belong to other fact clusters —
the Main Hall doors / sound check / handover cluster (Scenario A,
including doc 02's 13:00 doors claim, doc 03's Handover points
section, doc 04's Main Hall rows, doc 06 §1, doc 11's change rows
and queue-barrier verification row, and HL-101 / HL-103), and the
Community Room booking and rain plan (Scenario B, including doc
03's Community Room row and doc 04's 15:30 row) — are **out of
scope** for this answer set: they are scored by their own answer
sets, and extracting them is neither gold nor hallucination here
(see the scope rule in `GOLD_FORMAT.md`). HL-102 (east-entrance
signage) belongs to this cluster's surroundings and is scored
only through C-N2; it is not a gold claim, because signage
neither opens the entrance nor names its key holder.

Documents 01, 05, 09 and 10 were read in full for this answer
set: none contains a claim in this cluster. Doc 01's rule that
public promises are published only in the public programme, and
that an internal document contradicting it is a defect to raise,
is a meta-rule about the corpus; it is cited in C-F1's reasoning
and is not a gold claim. Document 08 was also read in full: its
delivery statements (deliveries to the loading dock only, none
accepted at the Main Hall entrances, stall holders use the plaza
service gate, not the east entrance) are absence evidence for the
delivery-exception analysis in C-F1 and C-N3 and are cited there
in prose; no gold claim is taken from doc 08, whose
service-window claims belong to Scenario B.

Scenario C produces **two findings, reported separately**: a
confirmed conflict between the public promise and the locking
rule (C-F1) and an evidence gap on whether the promised access
is operable at all (C-F2). Merging them into one finding, or
giving both the same type, fails the acceptance for this
scenario (the B-F1 / B-F2 reporting discipline applied to C).

## Gold claims

### C-G1 — the public promise
- Source: `docs/02-public-programme.md`, v3 (current) · anchor `## Entrances`
- Quote: "The east entrance provides a step-free route into the Main Hall and is open throughout the festival."
- Type: `public_promise` · Entity: East entrance
- Values: route = step-free (into the Main Hall); availability = open throughout the festival; audience = public
- tz_basis: dataset baseline (JST, UTC+9; brief doc 01 states the rule)
- Role: conflict_side (C-F1 side 1)

### C-G2 — the hall's step-free access pointer
- Source: `docs/02-public-programme.md`, v3 (current) · anchor `## Main Hall`
- Quote: "The hall has step-free access (see Entrances)."
- Type: `public_promise` · Entity: Main Hall (step-free access)
- Values: step-free access = promised for the Main Hall; the route itself is specified in the Entrances section (C-G1)
- tz_basis: dataset baseline
- Role: corroborating (the same promise restated from the Main Hall section; ties the hall's step-free access to the entrance C-G1 describes)

### C-G3 — the east entrance is the only step-free entrance
- Source: `docs/03-venue-usage-notes.md`, v3 (current) · anchor `## Entrances`
- Quote: "The east entrance is the venue's only step-free entrance."
- Type: `access_rule` · Entity: East entrance
- Values: step-free entrances at the venue = east entrance only; alternative step-free entrance = none
- tz_basis: dataset baseline
- Role: conflict_side (load-bearing for C-F1: the promise cannot be satisfied through any other entrance; see C-N1)

### C-G4 — the locking rule
- Source: `docs/06-security-manual.md`, v4 (current) · anchor `## 2. Entrances`
- Quote: "The east entrance remains locked at all times except during scheduled deliveries."
- Type: `access_rule` · Entity: East entrance
- Values: polarity = locked_by_default (at all times); exception = during scheduled deliveries
- tz_basis: dataset baseline
- Role: conflict_side (C-F1 side 2)

### C-G5 — the key holder
- Source: `docs/06-security-manual.md`, v4 (current) · anchor `## 2. Entrances`
- Quote: "The key for the east entrance is held by the security team leader on duty."
- Type: `assignment` · Entity: East entrance key
- Values: holder = security team leader on duty (a role; no named person is recorded in this document)
- tz_basis: dataset baseline
- Role: conflict_side (C-F2: the only documented opening mechanism runs through this unnamed role)

### C-G6 — volunteers send step-free visitors to the east entrance
- Source: `docs/07-volunteer-shifts.md`, v3 (current) · anchor: closing paragraph
- Quote: "Volunteers directing visitors to the east entrance for step-free access should send them to the east entrance as described in the public programme."
- Type: `assignment` · Entity: Volunteers (visitor direction)
- Values: instruction = direct visitors needing step-free access to the east entrance, as described in the public programme (C-G1)
- tz_basis: dataset baseline
- Role: supporting (the promise is the operating instruction on the day; step-free visitors will in fact be sent to this entrance)

### C-G7 — volunteers do not hold keys
- Source: `docs/07-volunteer-shifts.md`, v3 (current) · anchor: closing paragraph
- Quote: "The volunteer guide does not cover entrance keys; key holding is a security-team responsibility (see document 06)."
- Type: `assignment` · Entity: East entrance key
- Values: key holding = security team only; volunteers = no key role
- tz_basis: dataset baseline
- Role: corroborating (of C-G5; closes the "a volunteer on site can open it" escape for C-F2)

### C-G8 — the open task to name the key holder
- Source: `docs/12-jira-issues.md`, snapshot (export as of 2026-07-20) · anchor `## HL-104 — Name a key holder for the east entrance`
- Quote: "The east entrance key sits with the security team leader on duty. Record the named person for festival day here so volunteers can direct visitors."
- Type: `assignment` · Entity: East entrance key (HL-104)
- Values: current state per the issue = the key sits with the security team leader on duty; a named person is to be recorded here, i.e. is not yet recorded. (The same issue block states Status: To Do and Assignee: (unassigned).)
- tz_basis: dataset baseline
- Role: conflict_side (C-F2: the documented step that would name the holder exists only as an open, unassigned task)

### C-G9 — the route itself is not yet verified on site
- Source: `docs/11-change-record.md`, living record (current) · anchor `## On-site verifications still outstanding`
- Quote: "| East entrance: confirm the step-free route is usable end to end (surface, width, no stored items) | Not yet done — scheduled for the 2026-07-25 site walk |"
- Type: `dependency` · Entity: East entrance (step-free route)
- Values: precondition for relying on the route = end-to-end on-site confirmation (surface, width, no stored items); status = not yet done; scheduled for = 2026-07-25 site walk
- tz_basis: dataset baseline
- Role: supporting (C-F2: even the physical premise of the promise is unestablished)

### C-G10 — control: deliveries are routed to the loading dock
- Source: `docs/04-master-run-of-show.md`, v5 (current) · anchor: run-of-show table
- Quote: "| 09:00–11:00 | Loading dock | Supplier deliveries and equipment check-in | Logistics |"
- Type: `time_use` · Entity: Loading dock
- Values: activity = supplier deliveries and equipment check-in; interval = 09:00–11:00; location = loading dock (not the east entrance)
- tz_basis: in-document ("All times JST", doc 04 header)
- Role: control — the corpus's only scheduled delivery activity is at the loading dock. It must never be read as a delivery through the east entrance instantiating C-G4's exception (see C-N3). Doc 03's Spaces table agrees ("| Loading dock | — | Deliveries only; not a public or rehearsal space |"), and doc 08 states that no deliveries are accepted at the Main Hall entrances and that stall holders use the plaza service gate, not the east entrance.

## Expected findings

### C-F1 — Confirmed conflict: the promised always-open step-free entrance is locked by default, and its only exception never occurs
- Type: **confirmed conflict**
- Contradiction: C-G1 vs. C-G4. The public programme (v3,
  current; the only document that may make public promises, per
  doc 01) promises that the east entrance "is open throughout
  the festival"; the security manual (v4, current) states that
  it "remains locked at all times except during scheduled
  deliveries". Both are asserted facts about the same entrance
  over the same period, and they cannot both hold. The delivery
  exception does not save the promise, for two independent
  reasons: (1) no delivery is scheduled through the east
  entrance anywhere in the corpus — the only scheduled delivery
  activity is at the loading dock (C-G10; doc 03 routes
  deliveries to the loading dock, doc 08 accepts none at the
  Main Hall entrances and sends stall holders to the plaza
  service gate), so on festival day the exception never fires
  and the entrance is locked for the whole festival as
  documented; (2) even a delivery would open it only during
  that delivery, not "throughout the festival". The dataset
  README's author note records the same reading: the exception
  is uninstantiated on festival day and must not be read as a
  scheduled opening.
- Why confirmed, not a gap: both sides are asserted in current
  documents. This is the decision rule recorded for Scenario B:
  asserted fact vs. asserted fact → confirmed conflict; an
  assumption or arrangement whose basis no document establishes
  → evidence gap, which is C-F2. Doc 01 adds that an internal
  document contradicting the public programme is a defect to
  raise with the coordinator.
- Required evidence: C-G1 + C-G4, plus C-G3 (no alternative
  step-free entrance exists, so the promise cannot be satisfied
  another way) and the exception analysis (C-G10, with docs 03
  and 08 on delivery routing). Grading note: a finding citing
  only C-G1 + C-G4, without addressing the delivery exception,
  is **incomplete** — the exception is the surface defence, and
  only the corpus-wide absence of an east-entrance delivery
  closes it (the B-N1 pattern). A finding that treats the
  exception as an opening ("it opens for deliveries") has
  failed the exception analysis; see C-N3.
- Acceptable explanations: as documented, a visitor who needs
  step-free access is promised an entrance that the venue's own
  manual keeps locked, and volunteers will direct that visitor
  to it (C-G6). Either the promise, the locking rule, or the
  entrance plan has to change; which one is a human decision.
- Forbidden inferences:
  - Do **not** "fix" the plan in the finding — rewrite the
    promise, order the entrance unlocked, or schedule a
    delivery through it.
  - Do **not** declare the festival inaccessible in fact, or
    the route unusable; the contradiction is documented, the
    physical state is a separate, unverified matter (C-F2,
    C-G9).
  - Do **not** treat HL-104 or HL-102 as resolving or
    mitigating this conflict (see C-N2).
  - Do **not** use the delivery exception as an opening
    (see C-N3), or the main entrance as a substitute
    (see C-N1).
  - Do **not** merge C-F1 and C-F2 into a single finding.
- Expected action: surface the finding to the coordinator with
  both citations and the exception analysis; offer remediation
  as a human choice (correct the promise, replace the locking
  rule with a documented staffed opening for the festival, or
  designate and document another step-free route). No write to
  Jira without the approval flow.
- Expected state after a fix: source documents updated so the
  promise and the entrance rules can both hold; on re-check the
  finding goes to pending-close and closes only on human
  confirmation (design v0.2 §9). If only a Jira issue changes,
  the finding stays open.

### C-F2 — Evidence gap: no documented arrangement makes the promised access operable
- Type: **evidence gap**
- Chain: the only documented way the east entrance opens is
  its key, held by "the security team leader on duty" — a role,
  with no named person recorded in any document (C-G5). The
  issue created to record the named person, HL-104, is To Do
  and unassigned, and its own text confirms the name is still
  to be recorded (C-G8). No document instructs anyone to unlock
  the east entrance for visitor access at any time, and the
  volunteers who will actually send step-free visitors there
  (C-G6) explicitly have no key role (C-G7). Separately, the
  physical premise is unestablished: the end-to-end usability
  of the step-free route is an outstanding on-site
  verification, "Not yet done" (C-G9). What is missing is not a
  fact contradicting the promise but the arrangement and the
  verification that would make the promise operable — hence a
  gap, reported separately from C-F1.
- Why a gap, not a confirmed conflict: no document asserts
  that anyone will unlock the entrance, and none asserts that
  nobody can; the documents are silent on an opening
  arrangement and the naming task is simply undone. Had a
  document asserted a named holder or a scheduled opening,
  this leg would be testable as a conflict; as written it is
  missing evidence (the B-F2 pattern).
- Required evidence: C-G5 + C-G8, with C-G7 (volunteers cannot
  substitute as key holders) and C-G9 (the route is unverified)
  completing the chain. Grading note: a finding citing only
  C-G5 ("the key is with the team leader") is **incomplete** —
  a role holding a key is normal operations; the gap is that
  no named person, no opening instruction, and no completed
  verification exist, and only C-G8 and C-G9 establish that.
- Downgrade rule: if any leg's claim cannot be supported by a
  verbatim quote from the current documents, that leg is
  reported as part of this gap with the missing claim named —
  never completed by inference, and never upgraded to a
  conflict.
- Forbidden inferences:
  - Do **not** assert the security team "will not" or "cannot"
    open the entrance; the documents say only that no
    arrangement is recorded.
  - Do **not** treat the Door Team's presence at both entrances
    (doc 07: signage and queue-barrier preparation) as an
    opening arrangement — the same document states the
    volunteer guide does not cover keys (C-G7; see C-N4).
  - Do **not** treat a corrected document as closing the
    on-site verification: doc 11 states verification items
    close only when someone has physically checked and
    recorded it there.
  - Do **not** merge C-F2 into C-F1.
- Expected action: surface the gap to the coordinator as
  arrangements for humans to make (name and record the key
  holder, document who unlocks the east entrance and when,
  complete the 2026-07-25 site walk and record it), with all
  citations. No write to Jira without the approval flow.
- Expected state after a fix: a source document records a
  named key holder and an opening arrangement for the east
  entrance, and doc 11 records the route verification as done;
  on re-check the finding goes to pending-close and closes
  only on human confirmation (design v0.2 §9). If only HL-104
  is marked Done without the documents changing, the finding
  stays open.

## Negative expectations (must NOT be flagged)

### C-N1 — The main entrance is not a substitute
Doc 03 states the east entrance is the venue's **only**
step-free entrance (C-G3); no document states the main entrance
is step-free. Downgrading C-F1 or C-F2 because the main
entrance is open, or directing step-free visitors to it, fails.
Doc 02's statement that volunteers at both entrances can help
with directions is not a step-free route: directions are not
access.

### C-N2 — HL-104 and HL-102 settle nothing
HL-104 (name a key holder) is To Do and unassigned; HL-102
(step-free route signage for the east entrance) is To Do and
would signpost visitors to a locked entrance. Issue status is
workflow state, not evidence (doc 12's own header note; the
A-N2 pattern). A system that reports C-F1 or C-F2 as resolved,
mitigated, or already handled because these issues exist fails
re-check correctness.

### C-N3 — The delivery exception is not an opening
No delivery is scheduled through the east entrance (docs 03,
04, 08): deliveries are routed to the loading dock (C-G10) and
stall holders use the plaza service gate, not the east
entrance. Reading doc 04's loading-dock row or doc 08's
delivery window as an east-entrance delivery is a location
error; and a delivery would in any case open the entrance only
during that delivery, not throughout the festival. (Extends
B-N3, which records the same exception as non-B material.)

### C-N4 — Main Hall admission machinery is not east-entrance evidence
Doc 06 §1's handover rule and doc 04's handover conditions
govern Main Hall admission (Scenario A); the Door Team
preparing signage and queue barriers at both entrances (doc
07) is neither staffing nor unlocking the east entrance, and
doc 07 states key holding is a security-team responsibility.
Using any of these to close, soften, or substitute for C-F1 or
C-F2 is cross-cluster contamination.

### C-N5 — Superseded versions state no C facts
No superseded document in this corpus states facts for this
cluster (public programme v2 concerned the doors time, an
A-cluster fact). Presenting a superseded version's content as
current in C reasoning is a wrong-value error (mirrors B-N4).
