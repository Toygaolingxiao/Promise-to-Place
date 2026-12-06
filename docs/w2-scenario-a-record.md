# W2 Record — Scenario A engine, first live pass (2026-11-23)

Battle plan W2: build scenario A end to end on design v0.2. This record
covers the deterministic engine and its first live run on the dev site.
The agent layer (Rovo extracting claims itself, in the owner's browser)
is the remaining half of W2 and is tested separately.

## What was built

- `promise-to-place/src/core.js` — the deterministic core (pure logic):
  structural chunking with full-text coverage, the verbatim quote gate,
  value parsing FROM THE QUOTE TEXT (times, intervals, audience,
  access-rule polarity — the LLM never supplies numbers), and the
  cross-checks (public promise vs staff-only interval on the same
  entity; upgrade to `confirmed_conflict` only with a supporting
  access rule that references the conflicting activity; corroborating
  sources merge into one finding; claims from superseded documents and
  decision_status claims never create or close findings).
- `promise-to-place/src/index.js` — seven engine actions wired to the
  core: `start-review-run`, `ingest-confluence-page`,
  `ingest-jira-issue` (both asUser, full text, chunked, nothing
  truncated — the M1 silent-truncation item is closed by code fact on
  this path), `get-run-chunks`, `submit-claims` (quote gate enforced
  server-side), `run-checks` (findings as evidence cards + coverage),
  `get-run-findings`. Runs are isolated per site × Atlassian accountId
  with engine-kept registry keys (POC (b) constraint). The two M1 fetch
  actions now also read asUser (design addendum 3).
- Agent prompt: the review flow and evidence-card discipline (see
  `docs/ux-onepager.md`).
- Fixtures: the Harbor Lights corpus seeded into the dev site as 12
  Confluence pages ("HL Demo 01–12") and 4 Jira issues in PTP
  (PTP-3 = HL-101 Done, PTP-4 = HL-102 To Do, PTP-5 = HL-103
  In Progress, PTP-6 = HL-104 To Do), all labelled demo data.

## Local verification (before any deploy)

Engine core test against the dataset and the answer set
(`answers-scene-a.md` quotes used verbatim, not paraphrased):
26 checks, 26 passed. Highlights: all 8 gold quotes pass the gate; a
fabricated "opens at 12:00" quote is rejected; the full gold set
yields exactly one finding — confirmed, overlap 13:00–13:30, evidence
including A-G1 + A-G2 + A-G3; removing A-G3 leaves an unconfirmed
overlap; a Done status claim changes nothing; cross-entity and
superseded-document guards hold.

## Live run (dev site, function layer, 2026-11-23)

Driven through a temporary dev webtrigger harness that calls the same
action functions (ingest asApp inside the harness — a webtrigger has
no user; the actions themselves use asUser, proven in POC (d)). The
harness is dev-only and is removed before submission.

- Run ingested 6 pages + issue PTP-3; every ingest returned full-text
  chunk coverage (e.g. doc 02: 1,164 body chars in 6 chunks).
- 9 claims submitted (the 8 gold-equivalents located verbatim in the
  stored chunk text, plus the HL-101 "Status: Done" decision claim):
  all 9 accepted, every one with quote gate mode "exact"; all values
  (points, intervals, audiences) parsed server-side as expected,
  including the run-of-show table rows.
- `run-checks`: coverageStatus complete, 7 documents, 9 claims,
  exactly one finding — F-1 `confirmed_conflict`, Main Hall, overlap
  13:00–13:30, evidence = the promise (Public Programme), the sound
  check (Sound-Check Plan), the handover rule (Security Manual), plus
  both run-of-show corroborations. No false positives: the outdoor
  stage check and the Door Team assignment produced nothing, and the
  Done status of HL-101 did not touch the finding.

## Platform note (cost an hour; recorded so it costs nobody else)

A Forge webtrigger whose manifest entry carries
`response: { type: dynamic }` and whose function returns headers with
plain string values gets **HTTP 424 "Failed Dependency"** from the
webtrigger edge even though the function runs to completion (proven
with a constant-returning probe function and forge logs). The working
shape — the one the POC harness used — is: no `response` block in the
manifest entry, and header values as arrays
(`"Content-Type": ["application/json"]`).

Polish regression (same day, app v7.3.0): HTML entities in stored
text are now decoded (evidence quotes read "12:30–13:30", not
"12:30&ndash;13:30"), and evidence cards cite each document's own
version (programme v3, sound-check plan v2, security manual v4,
run-of-show v5) parsed from its metadata line instead of the
Confluence page version. Full driver re-run on the polished build:
9/9 claims accepted, one confirmed finding, identical overlap and
evidence set.

## Still open in W2

- Agent-layer live test: Rovo itself reading chunks, extracting and
  submitting claims, presenting the evidence card (owner's browser).
- After that passes: remove the dev harness (function + manifest
  module), redeploy, and reconcile the repo.
- Increment 2: server-side approval token bound to the finding hash,
  remediation creation from a finding, and the re-check/close flow
  (design §9/§11).

## Follow-up (2026-12-06): over-unknown gate wired (app v7.4.0)

Design addendum 5 records the operational definition. Local core
test: 33/33 (26 scenario A checks + 7 gate checks: decision_status
is not unknown; 2/11 = 18.2% does not fire; 3/12 = 25% fires and
downgrades). Live harness verification on the dev site:

- Standard scenario A run: coverage complete, 9 claims, unknown 0,
  share 0, gate not fired, single confirmed finding — unchanged.
- Control run (5 gold claims): complete, share 0, confirmed.
- Gate run (same 5 + 3 claims submitted as type "unknown"): 8
  claims, unknown share 0.375 > 0.20 — coverageStatus incomplete,
  unknownGateFired true, and the finding downgraded from
  confirmed_conflict to unconfirmed_overlap with
  downgradeReason "unknown_share_above_threshold".
