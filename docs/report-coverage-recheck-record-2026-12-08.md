# Report, coverage and re-check safety increment — 2026-12-08

Status: implemented and locally tested; not deployed. The owner's PC was
unreachable again on 2026-12-08, so the live app remains v7.6.0 and neither
this increment nor the 2026-12-07 B-chain increment is claimed as live.

## Why this increment

The previous evaluation identified three concrete weaknesses:

1. Agent prose could drift from server results. In G1 round 2 it added a
   self-contradictory low-coverage paragraph even though the server result was
   complete.
2. Coverage reporting did not expose the full attempted-document denominator
   or documents from which no accepted claims were extracted.
3. A reduced-scope fresh run could make a finding `pending_close` simply by
   not covering the original documents. That was a closure-safety defect.

## Changes

### Server-rendered report

`run-checks` and `get-run-findings` now return `reportMarkdown`, rendered by
deterministic code from coverage, failures and evidence cards. The agent
prompt requires presenting it exactly as returned before adding commentary.

The report leads with COMPLETE or INCOMPLETE, states documents read out of
documents attempted, accepted and unknown claim counts, failed reads, missing
extraction coverage, finding labels, detail, missing evidence and verbatim
quotes with document titles and versions.

### Coverage accounting

Coverage now records:

- total documents attempted;
- ingested and failed document counts;
- documents with no accepted claims;
- rejected claim count;
- duplicate claim count;
- unknown claim count/share and gate state;
- machine-readable coverage reasons.

Failed reads remain in the denominator. A later successful ingest of the same
document clears its earlier failure. Duplicate extracted claims are returned
as duplicates and are not stored twice, so extraction repetition does not
inflate claim counts.

A review is incomplete when a document read failed, the unknown gate fired, or
an ingested document produced no accepted claims.

### Re-check safety gate

`recheck-finding` now refuses to pending-close unless the fresh review:

- has actually run its checks;
- has no failed document reads;
- did not trip the unknown-share gate;
- extracted accepted claims from every ingested document; and
- covers every document in the original run.

Otherwise the finding is marked `needs_recheck` with the reasons stated.

Finding matching also uses normalized entity names, compatible finding kind,
and intersecting time windows. A contradiction that shrinks from
13:00–13:30 to 13:15–13:30 therefore still counts as holding.

### Broader deterministic parsing

- Meridiem times such as `1:00 PM` and `1:30pm` parse correctly; a bare
  `1:00` is not guessed into the afternoon.
- Audience parsing covers attendees, guests, ticket holders, crew and
  authorized personnel, with negated public access handled before public
  admission.
- Access-rule support is no longer sound-check-specific. Rehearsal, setup,
  cleaning, maintenance, inspection, training, handover, private hire and
  filming/recording activities can support a confirmed audience-overlap
  conflict when the staff-only claim and rule name the same activity.
- Audience-overlap entity joins use normalized entity keys.
- Findings are returned in deterministic priority/entity/window order.
- Approval tokens use `crypto.randomUUID()` when available and expire after
  24 hours.
- Scheduled monitoring marks a finding `needs_recheck` when a source cannot
  be re-read, not only when its text changed.
- The obsolete hello-world logger action and conversation starters were
  removed from the agent surface.

## Local verification

- Core suite: **76 passed, 0 failed**.
  - Existing scenario A and B checks still pass.
  - New checks cover meridiem parsing, a generic North Hall rehearsal
    conflict, report rendering, and shrunken-window re-check matching.
- Action stub suite: **21 passed, 0 failed**.
  - Existing closure, token, asUser creation and monitor checks still pass.
  - New checks cover failed-read denominator, duplicate/rejected claims,
    incomplete server report, reduced-scope re-check refusal, and a complete
    same-scope fresh review reaching `pending_close`.
- App `index.js` and `core.js` pass `node --check`.
- Manifest parses as YAML; all agent actions exist as action modules and all
  action descriptions are within Forge's 255-character limit.

## Still owed

1. Deploy this increment together with the 2026-12-07 B-chain code when the PC
   is reachable.
2. Run scenario B through the formal Rovo path and complete G2 acceptance
   after PR #6 is revised and merged.
3. Observe the scheduled trigger firing live.
4. Run the closure loop conversationally over edited sources.
5. Build the second clean site and prove the judge installation path.
