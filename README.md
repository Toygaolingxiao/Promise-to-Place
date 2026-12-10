# Promise to Place

**Every task can be Done while the plan still does not hold together.**

Promise to Place is an evidence-driven consistency-review agent for event
projects, built on Atlassian Forge with Rovo, Jira and Confluence for
Atlassian Codegeist 2026.

It reads the Confluence pages and Jira issues a coordinator selects, extracts
checkable claims with verbatim quotes, and checks those claims against each
other. A finding is reported with the exact source passages and versions that
support it. If coverage is incomplete, the review says so instead of giving a
confident answer.

## Concrete example

The Harbor Lights demo contains a plan whose individual documents look fine:

- the programme opens the Main Hall to the public at 13:00;
- the sound-check plan keeps the hall staff-only from 12:30 to 13:30;
- the security manual forbids opening before the sound check and handover
  finish;
- the related Jira issue is already Done.

Promise to Place reports a confirmed conflict for 13:00–13:30 and cites all
three documents. The Done status does not resolve the contradiction.

The rain-plan scenario separates two different problems: a scheduled 15:30
use of a room booked until 16:00 is a confirmed conflict, while the undocumented
arrangement for setting up backup projection equipment is an evidence gap.

## What is implemented

- Forge Rovo agent installed for both Jira and Confluence.
- User-selected scope; documents are read as the invoking user.
- Structural chunking with full stored text, not silent truncation.
- Verbatim quote gate: extracted claims are rejected unless the quote exists
  in the stored source.
- Deterministic value parsing from quote text. The model proposes claims and
  links; it does not supply the times used by the checker.
- Checks for public/staff-only overlaps, booked-space conflicts, and
  dependency/service-window evidence gaps.
- Coverage accounting for attempted, ingested and failed documents, documents
  with no accepted claims, rejected and duplicate claims, and unknown claims.
- Unknown-share gate: above 20% unknown, the review is incomplete and
  confirmed conflicts are downgraded to unconfirmed overlaps.
- Server-rendered `reportMarkdown`, so the agent presents coverage, labels and
  evidence without paraphrasing them into a different conclusion.
- Human-approved remediation issues bound to a one-time approval token and
  the finding's content hash. A changed finding voids the approval.
- Re-check safety gate: a finding can become `pending_close` only after a
  complete fresh review covering all original documents no longer reproduces
  it. A human must still confirm the close.
- Scheduled source-change monitoring marks findings `needs_recheck`; it never
  closes a finding by itself.

## Verification status

- Scenario A passed the formal agent protocol on 2026-12-06: 10/10 rounds
  produced the expected confirmed conflict, with 0 fake confirmed findings and
  0 unapproved writes. See `docs/g1-record-2026-12-06.md`.
- Scenario B, the asUser remediation write path and scheduled monitoring were
  implemented and locally tested on 2026-12-07. See
  `docs/b-chain-closure-record-2026-12-07.md`.
- Server-rendered reporting, expanded coverage accounting, re-check safety and
  broader time/activity parsing were implemented and locally tested on
  2026-12-08. See `docs/report-coverage-recheck-record-2026-12-08.md`.
- The 2026-12-07 and 2026-12-08 code was deployed on 2026-12-08 evening as
  app v7.7.0 (Jira and Confluence installs confirmed at latest). Live
  acceptance runs for scenario B are still owed.
- Scenario C checker (access-promise conflict + operability gap) was
  implemented and locally tested on 2026-12-11 against the merged answer
  set; it is not yet deployed or live-accepted. See
  `docs/scene-c-record-2026-12-11.md`.

## Demo data

Harbor Lights is a fully fictional music festival. The synthetic dataset is in
`data/harbor-lights-v1/`; no real company data, code or documents are used.

## Repository layout

| Path | Contents |
| --- | --- |
| `promise-to-place/` | Forge app manifest and source |
| `data/harbor-lights-v1/` | Synthetic demo documents and answer sets |
| `docs/` | Design, verification records, installation and submission material |
| `evals/` | Adversarial and holdout evaluation material |

## Submission

- Category: Apps for Business Teams
- Bonus target: Best Agents
- Deadline: December 22, 2026, 12:00 pm Pacific Time
  (December 23, 05:00 JST)
- Judge installation path: `docs/installation-instructions.md`
