# Promise to Place — installation & demo instructions (for judges)

Promise to Place is a Forge + Rovo agent that reviews a
document-heavy team project's Jira issues and Confluence pages for
cross-team consistency — events, launches, operations, change
programmes: cases where every task is done, but the plan still does
not hold together. It is a constrained agent, not an autonomous one:
a human scopes the review, approves every write, and confirms every
closure. Every finding is backed by verbatim quotes from the source
documents, and a review whose coverage is incomplete is labelled
incomplete instead of answered confidently. (Live version: v8.12.0.)

The engine checks three shapes: **time overlap**, **dependency /
service window**, and **access promise**.

## 1. Install the app

Installation link: **[TO BE FILLED — submission site link]**

Install the app into **both Jira and Confluence** on the same site.
This is required, not optional: a Forge Rovo agent's actions only
dispatch in a product the app is installed into. Installed into only
one product, the agent can read only that product's content and the
review will report incomplete coverage.

**Start from the Confluence side.** Run storage is per product, so a
review started from Confluence is the one the Confluence evidence
board can show.

## 2. Seed, then review (no page IDs to copy)

1. On your own site, create one Confluence space and one Jira
   project (any keys). On the prepared demo site the synthetic
   "Harbor Lights" dataset (12 Confluence pages, Jira project PTP)
   is already seeded — skip to step 3 and use the review prompt
   given there / returned by the seeder.
2. Open **Rovo from Confluence**, select the **promise-to-place**
   agent (the Confluence-associated entry), start a new
   conversation, and say:

   > Seed the Harbor Lights demo data into space \<SPACEKEY\> and
   > project \<PROJECTKEY\>.

   It creates the 12 demo pages and the four demo issues (HL-101
   Done, HL-102 To Do, HL-103 In Progress, HL-104 To Do) and
   **returns a ready-to-run review prompt**. Re-running is safe:
   existing demo items are skipped, never overwritten.
3. Paste the returned review prompt back into the same conversation.
   Rovo shows a native "Please review" card before each action the
   agent takes; confirm them to let the review proceed.
4. Expected result (scenario A, 6 pages + PTP-3): **COMPLETE 7/7**
   with **three findings** —
   - **F-1 east entrance, confirmed conflict:** the public programme
     promises the step-free east entrance stays open; the security
     manual keeps it locked except for scheduled deliveries.
   - **F-2 Main Hall 13:00–13:30, confirmed conflict:** the hall is
     promised to the public from 13:00 while a staff-only sound
     check runs 12:30–13:30, and the security manual forbids
     opening before the sound check ends. The agent states that
     PTP-3 being Done does **not** resolve it.
   - **F-3 east entrance, needs-human:** a physical fact paper
     cannot prove, labelled for an on-site check.
5. Open the **evidence board in Confluence** and select the run:
   coverage verdict first, then the findings with the red overlap
   timeline and verbatim quotes with document versions.
6. Optional — the write closure: tell the agent you approve
   creating a remediation issue for a finding. It restates the
   issue, obtains a one-time approval token bound to the finding,
   and creates the issue only then. Marking that issue Done does
   not close the finding. Edit the source pages so the
   contradiction is gone, ask for a re-check, and the finding moves
   to "pending close", closing only when you confirm.

For reference, the other live scenarios report: **B** COMPLETE 4/4 —
F-1 Community Room confirmed conflict plus F-2 backup-kit evidence
gap, kept separate; **C** COMPLETE 7/7 — east entrance confirmed,
Main Hall confirmed, and a separate east-entrance evidence gap.

The dataset also ships in this repository under
`data/harbor-lights-v1/` if you prefer to create the pages manually
(keep the "Version:" line at the top of each page — findings cite
document versions).

## Notes

- The agent reads as the user invoking it (asUser). Pages the user
  cannot read are reported as failed reads and the review is marked
  incomplete — it never guesses at content it could not read.
- If more than 20% of the items the agent extracts cannot be
  classified from their own quotes, the review is forced to
  "incomplete" and confirmed findings are downgraded. The share is
  always reported with the result.
- A source-watch monitor re-checks scoped sources every 5 minutes
  and flags a finding for re-check when a source it rests on
  changes; it does not re-decide findings on its own.
- Known limits: English documents only; same-day time model (clock
  times within one day); three check shapes only (time overlap,
  dependency / service window, access promise); no quantity or
  budget checks.
- No readiness score is produced, and the agent never declares a
  plan safe, compliant, or ready. It reports documented
  contradictions, with quotes, and leaves the decision to a human.
- Test suites at v8.12.0: core 153, board 80, scope + corpus 52,
  stub 34 (319 total).
