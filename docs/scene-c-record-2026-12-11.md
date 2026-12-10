# Scenario C checker record — 2026-12-11

Implemented locally; not yet deployed or live-accepted.

## What was built

Deterministic checker support for the scenario C fact cluster (step-free
east entrance), against the reviewer-authored answer set merged as PR #7
(`data/harbor-lights-v1/answers-scene-c.md`):

- New server-parsed semantics from verified quote text: open-throughout
  promise, locked-by-default rule, delivery exception, only-step-free
  entrance, key holder, named-person-missing, no-key-role, and
  verification-outstanding. `parseAccessRule` gains the
  `locked_by_default` polarity.
- **C-F1 `access_promise_conflict` (confirmed conflict):** an
  open-throughout public promise vs a locked-by-default rule on the same
  entrance, confirmed only with the no-alternative leg extracted; the
  delivery exception is addressed in the finding detail (it opens the
  entrance only for a delivery, not throughout; documented deliveries
  routed elsewhere are cited when extracted). Without the
  no-alternative leg it degrades to `needs_human_judgement`.
- **C-F2 `access_operability_gap` (evidence gap):** key held by an
  unnamed role + naming task still open + visitor-directing volunteers
  hold no keys, with outstanding route verification cited when present.
  Partial chains degrade to `needs_human_judgement`; a key-holder claim
  alone produces no finding. Duplicate key-holder claims about the same
  entrance produce one gap, not two.
- Unknown gate: an open-throughout promise (no clock time) and a
  verification-outstanding dependency are classified claims, not
  unknowns.
- Agent prompt now names the C extraction shapes (open-throughout
  promise, locked-by-default / only-step-free access rules, key-holder
  assignments).

## Verification

- Core suite: **92 passed, 0 failed** (76 prior + 16 scenario C checks:
  8 gold quote gates, exactly two findings, C-F1/C-F2 types and required
  evidence, no unknown gold claims, both degradations).
- Action stub suite: **21 passed, 0 failed** (unchanged).
- Manifest YAML parses; app `core.js` passes `node --check`.

## Not yet done

- No deployment (live app remains v7.7.0 without the C checker).
- No live agent run over scenario C; no acceptance claim.
- PR #6 (scenario B answer set) still awaits the reviewer's
  two-sentence restatement; B live acceptance (G2) still owed.

## Seed-demo-data (same day, owner decision)

Owner chose one-click seeding over prepared-site-only. New
`seed-demo-data` action (asUser): given a Confluence space key and a
Jira project key, creates the 12 Harbor Lights pages and 4 issues
(statuses set by status category, so localized workflows land
correctly), returns page IDs and issue keys, and is idempotent —
existing demo items are skipped, never overwritten. Dataset embedded
in `src/demo-data.js`, generated from `data/harbor-lights-v1/docs`.
New scopes: `write:page:confluence`, `read:space:confluence` (major
version; both installs need upgrade with scope confirmation).
Installation instructions rewritten to the 3-step seed path.
Action stub suite now **27 passed, 0 failed** (seed create, status
move, idempotent re-run, unknown-space error). Not yet deployed or
live-tested.
