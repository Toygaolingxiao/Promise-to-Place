# Promise to Place

An evidence-driven consistency-review agent for document-heavy team
projects — events, launches, operations, change programmes: it finds
the cross-team conflicts where every task is done, but the plan
still doesn't hold together.

Built on Atlassian Forge with Jira and Confluence, for **Atlassian
Codegeist 2026** (category: Apps for Business Teams).
Submission deadline: **December 22, 2026, 12:00 pm Pacific Time**
(December 23, 05:00 JST).

> **Status: code reverted to v8.17.0 (PR #25 generic-entity cap
> reverted 2026-12-19, owner decision; redeployed as v8.20.0, code = v8.17.0).** Scenarios A/B/C pass live (below);
> demo-data seeding and the full write-closure loop (approval →
> remediation issue → source edit → re-check → human-confirmed
> close) are verified end to end. Test suites: **node 120, board
> 113, stub 34** (267 total).

## What it does

A coordinator selects the Confluence pages and Jira issues that
describe the current plan. Promise to Place is a **constrained
agent, not an autonomous one**: a human scopes the review, approves
every write, and confirms every closure. It then:

1. **Extracts** the promises, constraints, resources and
   dependencies stated in those sources, keeping a link back to the
   exact passage and version of each one.
2. **Checks** them against each other in three shapes: **time
   overlap**, **dependency / service window**, and **access
   promise**.
3. **Reports findings, honestly labelled**: a *confirmed conflict*,
   an *evidence gap*, *needs clarification*, *needs an on-site
   check*, or *needs re-check* — with verbatim evidence quotes,
   verified character-for-character against the stored source text.
4. **Waits for a human.** Nothing is written back without review.
   Only after a person approves does it create a remediation issue
   in Jira, bound by a one-time approval token to the exact finding
   that was approved.
5. **Re-checks after the fix.** A remediation issue marked "done"
   never closes a finding by itself. The sources are re-read; the
   finding moves to *pending close* only when the contradiction is
   actually gone, and closes only when a human confirms.

A source-watch monitor re-checks scoped sources every 5 minutes and
flags a finding for re-check when a source it rests on changes.

It never announces that a plan is "safe", "compliant" or "ready",
and it produces no readiness score. When coverage is incomplete —
an unreadable source, or too many extracted items that cannot be
classified from their own quotes — the review is labelled
**incomplete**, not smoothed into a confident answer.

## How it works

Three kinds of judgement are kept separate:

- **The model** (a Rovo agent on Forge) reads meaning: it finds
  promises and constraints across differently-worded documents and
  assembles them into claims, each anchored to a verbatim quote.
- **Deterministic code** does everything that must not be
  improvised: quote verification, parsing every value (times,
  audiences, rule polarity) from the quote text, interval overlap,
  dependency/service windows, access-promise rules, the coverage
  ledger, and the over-unknown gate.
- **The human** decides anything ambiguous: which document is
  authoritative, whether a risk is acceptable, and whether anything
  gets written to Jira.

Reads run as the invoking user (asUser). Run storage is per
product: start reviews from the **Confluence side** so the
Confluence evidence board can show the run. The app must be
installed into **both Jira and Confluence** on the same site — a
Forge Rovo agent's actions only dispatch in a product the app is
installed into.

## Try the demo

The demo project is a fully fictional music festival, **Harbor
Lights** (12 Confluence pages, 4 Jira issues, all synthetic; no
real company data anywhere). See
[`docs/installation-instructions.md`](docs/installation-instructions.md) for
the full judge steps. In short: install into both products, open
Rovo **from Confluence**, ask the agent to seed the Harbor Lights
demo data into your space and project — it returns a ready-to-run
review prompt; paste it back. No page IDs to copy.

Live expected results (verified on live v8.16.0, 2026-12-18 00:00–00:06 JST; runs rmxroqtqsnn / rmxrov90d9 / rmxroz1irug) (full-scope runs):

- **A** (6 pages + PTP-3): checks completed 7/7, 43 claims, 3 unknown, three findings — F-1 east
  entrance confirmed conflict, F-2 Main Hall 13:00–13:30 confirmed
  conflict, F-3 east entrance needs-human. PTP-3 being Done does
  not resolve them.
- **B**: checks completed 4/4, 22 claims, 0 unknown — F-1 Community Room confirmed conflict, F-2
  backup-kit evidence gap, reported separately.
- **C**: checks completed 7/7, 32 claims, 0 unknown, four findings — F-1/F-2
  east entrance and Main Hall confirmed, F-3 east-entrance evidence gap,
  F-4 HL-101 key-holder needs-human (an extra needs-human item, not a
  false confirmed).

## Known limits

- English-primary; Japanese documents get basic leg patterns
  (開場 / 施錠 / 搬入 etc.) through the same quote gate, not full
  Japanese support.
- Same-day time model: clock times within a single day; multi-day
  and overnight schedules are not modelled.
- Three check shapes only (time overlap, dependency / service
  window, access promise); other contradiction shapes are not
  checked.
- No quantity or budget checks — headcounts, capacities, stock and
  money are not compared.
- The review covers the scope the coordinator selects; it does not
  silently crawl a whole space.
- Entity identity is proven by the entity's own name appearing in
  each evidence quote, but there is no generic-entity cap: a
  common-noun entity label (e.g. "public" or "festival") could in
  principle assemble a confirmed finding from quotes that name that
  word. Treat confirmed findings whose entity is a common noun
  with extra scrutiny.

## Repository layout

| Path | Contents |
| --- | --- |
| `promise-to-place/` | The Forge app (Rovo agent, actions, checking engine, evidence board, seeder, monitor) |
| `data/` | The synthetic Harbor Lights dataset (`data/harbor-lights-v1/`) |
| `evals/` | Evaluation design: metrics, baselines, hidden answer set rules |
| `docs/` | Product plan, acceptance records, design notes |

## Competition notes

- All submission materials are in English.
- License: [MIT](LICENSE).
