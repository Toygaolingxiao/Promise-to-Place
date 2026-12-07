# Scenario B chain + closure final form — development record (2026-12-07)

Status: **implemented and locally tested; not yet deployed.** The owner's
PC (the Forge deploy path) was unreachable on the morning of 2026-12-07
(Tailscale proxy closed during CONNECT), so no live deploy, live agent
run, or G2 acceptance is claimed here. PR #6's two-sentence restatement
is still outstanding; final G2 acceptance waits for the merged answer
set.

## Scenario B dependency chain

The deterministic core now handles `dependency`, `availability` and
`service_window` claims in addition to the scenario-A shapes:

- Claim links (`subject`, `dependsOn`, `targetEntity`, `serviceEntity`)
  may be proposed by the extracting agent, but polarity, deadlines,
  assumption status and durations are parsed server-side from the
  verified quote text. Entity keys ignore case, punctuation and a
  trailing parenthetical qualifier, so "Community Room (moved
  programme)" joins to "Community Room" while "PA systems" stays a
  different service from the backup projection kit.
- **B-F1** (`booked_space_conflict`): a scheduled use inside an asserted
  booking of the same space is a `confirmed_conflict`. On the B gold
  claims it reports Community Room, overlap 15:30–16:00, evidence
  B-G3 + B-G5 (+ B-G2 move dependency as support).
- **B-F2** (`dependency_evidence_gap`): setup deadline + room booking +
  contracted service window + no booked call-out + an assumed basis
  produces a separate `evidence_gap`, evidence B-G3 + B-G4 + B-G5 +
  B-G6 + B-G7 (+ B-G1 decision as support). The detail states the
  corrected window accounting: the room allocation before 12:00 is
  undocumented, the room is booked 12:00–16:00, the projection
  technician is contracted 09:00–13:00, no call-out outside those hours
  is booked, and the setup duration is not documented. PA service
  hours (B-G9) are never cited.
- **Degradation:** a partial chain (e.g. B-G3 + B-G6 alone, the B-N1
  defence path) degrades to `needs_human_judgement` with the missing
  legs named — never to an evidence gap or a confirmed conflict. A
  documented setup arrangement removes the gap. Missing lead time is
  named as missing; no ready-by time is invented.
- The agent prompt and `submit-claims` schema now name the new claim
  types and link fields, and require confirmed conflicts, evidence
  gaps and needs-human findings to be presented separately. Evidence
  cards carry `kind`, `detail`, `missing` and `windows` through to the
  agent.

Local verification: core test suite **68 passed, 0 failed** (40 prior
scenario-A/gate/closure checks + 28 scenario-B checks: 9/9 gold quote
gate, semantics parsing, exactly two findings with the required types
and evidence, B-N1 degradation, no-booking degradation, documented
arrangement removal, lead-time parsing).

## Closure final form

- `createRemediationIssue` now writes **asUser** (was asApp). The
  approval-token binding, dedupe and binding storage are unchanged.
- A five-minute `scheduledTrigger` (`monitorFindingSources`) watches
  the source documents of findings that have a remediation issue.
  Sources are registered by text hash when the issue is created; if a
  source changes, the finding is marked **`needs_recheck`**. The
  trigger never pending-closes or closes a finding: semantic
  re-extraction still happens in a fresh agent review, followed by
  `recheck-finding` and human confirmation. Registry entries live
  under their own KVS keys with an id index (no keyspace scan), and
  the check is idempotent under paired firings.
- `recheck-finding` and `confirm-close-finding` keep the monitor
  entry's state in step (open / pending_close / closed).

Local verification: action stub suite **15 passed, 0 failed**,
including asUser creation, unchanged-source monitoring, changed-source
detection marking `needs_recheck` (not closed), token reuse refusal,
changed-finding token voiding, pending-close and human-confirmed
close. Manifest YAML validates; all action descriptions are within
the 255-character Forge lint limit.

## Not done / not claimed

- No deploy yet (PC unreachable, above); the live app remains v7.6.0.
- No live agent run over scenario B and no G2 acceptance; both wait
  for the deploy and the merged PR #6 answer set.
- Scenario C, one-click demo seeding and the minimal Forge UI module
  were not touched: they remain owner/reviewer decisions, not silent
  scope additions.
