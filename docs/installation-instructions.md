# Promise to Place — installation & demo instructions (for judges)

Promise to Place is a Forge + Rovo agent that reviews a
document-heavy team project's Jira issues and Confluence pages for
cross-team consistency — events, launches, operations, change
programmes: cases where every task is done, but the plan still does
not hold together. It is a constrained agent, not an autonomous one:
a human scopes the review, approves every write, and confirms every
closure. Every finding is backed by verbatim quotes from the source
documents, and a review whose coverage is incomplete is labelled
incomplete instead of answered confidently. (Live version: v8.17.0; PR #25 merged 2026-12-19, deploy pending.)

The engine checks three shapes: **time overlap**, **dependency /
service window**, and **access promise**. **English documents are
the primary path** — the demo dataset, the agent conversation and
this guide are in English. Japanese documents get basic leg
patterns (開場 / 施錠 / 搬入 and similar, through the same verbatim
quote gate), not full Japanese support; relative offsets such as
「10 分前」 are not resolved to absolute times. The evidence board
chrome can switch to Japanese.

## 1. Install the app — in both products, start from Confluence

Installation link: **[TO BE FILLED — submission site link]**

Install the app into **both Jira and Confluence** on the same site.
This is required, not optional: a Forge Rovo agent's actions only
dispatch in a product the app is installed into. Installed into only
one product, the agent can read only that product's content and the
review will report incomplete coverage.

**Start from the Confluence side.** Run storage is per product and
per user, so a review started from Confluence is the one the
**Promise to Place — Confluence** evidence board can show, for the
user who ran it. The **Promise to Place — Jira** board only shows
reviews run from Jira. An empty board usually means no review has
been run yet from that product under your account — not that data
was lost.

### Why the app asks for these permissions

- **Read Confluence pages/spaces and Jira issues** — to ingest the
  documents you name into a review. Reads run as you (asUser):
  pages you cannot read are reported as failed reads, never guessed.
- **Write Confluence pages** — only to seed the fictional Harbor
  Lights demo pages into a space you choose and confirm.
- **Write Jira issues** — to seed the demo issues, and later to
  create a remediation issue only after you approve that exact
  issue in conversation.
- **App storage** — to keep your review runs, claims, findings and
  closure state, isolated per product and per user.
- **A scheduled check every 5 minutes** — the source-watch monitor
  re-reads the sources a finding rests on and flags it for re-check
  if one changed. It does not re-decide findings on its own. This
  monitor is the one read that does not run as you: with no user
  present it reads as the app (asApp), and in code it is limited to
  the source documents a registered finding rests on, comparing a
  text hash. The manifest's requested scopes include
  `read:confluence-content.all` alongside the page/space/Jira
  read-write and app-storage scopes; the install screen shows the
  full list.

## 2. Seed, then run Scene A (the default demo path)

You need one Confluence space and one Jira project. Create them
first (any keys) if your site does not have suitable ones — seeding
creates demo content inside them and never creates the space or
project for you.

1. Open **Rovo from Confluence**, select the **Promise to Place**
   agent, start a new conversation, and send the one starter:

   > Seed Harbor Lights, ask my space/project keys, then run Scene A

   The agent asks for your space key and project key and waits for
   your confirmation before seeding. (Equivalent manual wording:
   "Seed the Harbor Lights demo data into space \<SPACEKEY\> and
   project \<PROJECTKEY\>, then run Scene A.")
2. It creates the 12 demo pages and the four demo issues (HL-101
   Done, HL-102 To Do, HL-103 In Progress, HL-104 To Do).
   Re-running is safe: existing demo items are skipped, never
   overwritten. Expect **about six native "Please review" cards**
   across seeding + the Scene A review; most cover internal review
   steps, and the card that creates a Jira issue is the one to read
   carefully. Confirm them to let the path proceed.
3. **Scene A runs by default** — 5 pages + the HL-101 issue, 6
   documents in total. You do not need to copy any prompt or page
   ID; the agent runs the seeded Scene A scope itself. The full
   12-page demo and Scenes B/C are optional follow-ups, only if you
   ask for them.
4. Expected Scene A result, if all six documents are read:
   **checks completed over 6/6 documents** and **one confirmed
   conflict** —
   - **Main Hall, 13:00–13:30:** the public programme promises
     doors open at 13:00 while a staff-only sound check runs
     12:30–13:30 in the closed hall, and the security manual
     forbids opening before the sound check ends. HL-101 being
     Done does **not** resolve it.
   The report may also list an east-entrance **needs-human** item:
   in this six-document subset the access chain is incomplete, so
   that item is labelled for human judgement, not confirmed. It is
   expected, not a sign the run went wrong.
   If coverage is not 6/6, the board says incomplete and names what
   is missing instead of presenting the result as settled.
5. Open the **Promise to Place — Confluence** evidence board: the
   verdict count first, then the finding with its red overlap
   timeline and verbatim quotes with document versions. The
   document list (the coverage denominator) is folded after the
   findings.
6. Optional — the write closure: tell the agent you approve
   creating a remediation issue for the finding. It restates the
   issue, obtains a one-time approval token bound to the finding,
   and creates the issue only then. Marking that issue Done does
   not close the finding. Edit the source pages so the
   contradiction is gone, ask for a re-check, and the finding moves
   to "pending close", closing only when you confirm.

Optional follow-up scenes, after Scene A: **B** (rain-plan
dependency chain, 4 pages) reports checks completed over 4/4
documents with a Community Room confirmed conflict and a separate
backup-kit evidence gap; **C** (step-free east entrance, 5 pages +
HL-102/HL-104) reports checks completed over 7/7 documents with
the east-entrance confirmed conflict and a separate east-entrance
evidence gap. Verified on live v8.16.0 (2026-12-18): A 7/7, 43 claims,
3 unknown, F-1 east / F-2 Main Hall confirmed, F-3 needs-human;
B 4/4, 22 claims, 0 unknown, F-1 confirmed, F-2 evidence gap;
C 7/7, 32 claims, 0 unknown, F-1/F-2 confirmed, F-3 evidence gap,
F-4 HL-101 key-holder needs-human (extra needs-human, not a false
confirmed).

### Prepared demo site, and empty boards

If a prepared demo site is provided, install/seed/run still happen
under **your** account: because runs are stored per product and per
user, a board cannot show another user's runs, and there is no
shared prompt to copy from the site. Use the same starter above on
that site (creating your own space/project if needed), or on your
own site — the path is identical. If the board is empty after a
review, check in order: (1) you opened the board in the product you
ran from (Confluence for the path above), (2) you are signed in as
the user who ran it, (3) the review actually finished — then
refresh the board.

The dataset also ships in this repository under
`data/harbor-lights-v1/` if you prefer to create the pages manually
(keep the "Version:" line at the top of each page — findings cite
document versions).

## Notes

- Review reads run as the user invoking the agent (asUser). Pages
  the user cannot read are reported as failed reads and the review
  is marked incomplete — it never guesses at content it could not
  read. The scheduled source-watch monitor is the disclosed
  exception: it re-reads registered finding sources as the app
  (asApp), hash comparison only (see permissions above).
- If more than 20% of the items the agent extracts cannot be
  classified from their own quotes, the review is forced to
  "incomplete" and confirmed findings are downgraded. The share is
  always reported with the result.
- A source-watch monitor re-checks scoped sources every 5 minutes
  and flags a finding for re-check when a source it rests on
  changes; it does not re-decide findings on its own.
- Known limits: English-primary with basic Japanese leg patterns
  (not full Japanese support); same-day time model (clock
  times within one day); three check shapes only (time overlap,
  dependency / service window, access promise); no quantity or
  budget checks.
- No readiness score is produced, and the agent never declares a
  plan safe, compliant, or ready. It reports documented
  contradictions, with quotes, and leaves the decision to a human.
- Test suites in this repository: node 129, board 127 (256 total;
  reproduce from `promise-to-place/` with
  `node --test test/*.test.mjs` and `node static/board-test.mjs`).
  An earlier stub-suite count has no suite in this repository, is
  not reproducible from it, and is not claimed.
