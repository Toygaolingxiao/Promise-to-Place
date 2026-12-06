# Closure loop — function-layer record (2026-12-06, app v7.5.0)

The write closure of design v0.2 §9/§11 is built and verified at the
function layer. What remains for W4 (Issue #5 board) is the same loop
driven conversationally through the agent on the live site, with the
re-check run over edited sources.

## What was built

- **Finding content hash** (core, pure JS SHA-256, verified against
  hashlib on ASCII, multi-block and UTF-8 inputs): canonical content =
  entity + overlap window + evidence set (claim id, document,
  document version, verbatim quote), sorted by claim id.
- **One-time approval token** (`issue-approval-token`): stored per run,
  bound to the finding's content hash at issue time.
  `create-remediation-issue` with runId + findingId + approvalToken
  verifies the token exists, is unused, and that the finding's CURRENT
  hash still equals the approved hash; on success the token is marked
  used and a finding → issue binding is stored. The legacy no-token
  path (M1 behaviour) still works; the dedupe key moved from the djb2
  hash to SHA-256 with the same content → issue-key reverse lookup.
- **Re-check + three states** (`recheck-finding`,
  `confirm-close-finding`, `get-finding-state`): a finding is `open`
  while a fresh review run still reproduces the contradiction,
  `pending_close` when it no longer does, and `closed` only after a
  human confirms. An issue marked Done plays no part in any of this.

## Verification

- Local: core tests 40/40 (hash vectors, hash stability under evidence
  reordering, hash sensitivity to a changed quote, still-holds rules);
  action tests 10/10 against stateful stubs (token issue, premature
  close refused, create + binding, token reuse refused, changed
  finding voids the token, recheck → pending_close → human close,
  legacy path and SHA-256 dedupe intact).
- Live (dev harness, app v7.5.0): token issued for scenario A finding
  F-1 → remediation issue **PTP-7** created and bound (content hash
  recorded) → token reuse refused → close before re-check refused →
  re-check against the same run: still `open` → re-check against a
  clean run (doc 07 only, no findings): `pending_close` → human
  confirm: `closed` → state read-back shows `closed` plus the PTP-7
  binding.

## Platform note

Forge lint rejects an action `description` longer than 255 characters
(the v7.5.0 first deploy failed on a 297-character description; the
lint position it reports is not the offending field's line). New
action descriptions stay under ~200 characters.

## Follow-up (2026-12-07): dev harness removed

The temporary dev harness (webtrigger + dispatcher function) was
removed from the app and the manifest, deployed as v7.6.0, and both
installs confirmed at the latest version. Probing the old harness
URL now returns an edge 424 with no dispatcher response — the
endpoint no longer executes. If function-layer live testing is
needed again before the freeze (e.g. for the scenario-B chain), the
harness goes back in for that test only and comes out in the same
deploy cycle.
