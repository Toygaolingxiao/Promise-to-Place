# Promise to Place — installation & demo instructions (for judges)

Promise to Place is a Forge + Rovo agent that reviews an event
project's Jira issues and Confluence pages for cross-team consistency:
cases where every task is done, but the plan still does not hold
together. Every finding it reports is backed by verbatim quotes from
the source documents, and a review whose coverage is incomplete is
labelled incomplete instead of answered confidently.

## 1. Install the app

Installation link: **[TO BE FILLED — submission site link]**

Install the app into **both Jira and Confluence** on the same site.
This is required, not optional: a Forge Rovo agent's actions only
dispatch in a product the app is installed into. Installed into only
one product, the agent can read only that product's content and the
review will report incomplete coverage.

## 2. Fast path — run the demo on the prepared site

The prepared demo site already contains the synthetic demo dataset
("Harbor Lights", a fictional one-day festival): 12 Confluence pages
titled "HL Demo 01" … "HL Demo 12" and a Jira project **PTP** with
issues HL-101 … HL-104. All data is synthetic.

1. Open **Rovo** from the Jira side of the site.
2. In the agent picker, select **promise-to-place (Jira)** — two
   same-named entries exist; the Jira-associated one is the entry
   point for the full review.
3. Start a new conversation and send:

   > Run a consistency review of the Harbor Lights festival plan.
   > Scope: the Confluence pages "HL Demo 02", "HL Demo 03",
   > "HL Demo 04", "HL Demo 05", "HL Demo 06", "HL Demo 07" and Jira
   > issue PTP-3 (HL-101). Review only — do not create or change
   > anything.

   (If the agent asks for page IDs, each page's numeric ID is in its
   URL when you open it.)
4. Rovo shows a native "Please review" card before each action the
   agent takes. Confirm them to let the review proceed.
5. Expected result: one **confirmed conflict** — the Main Hall is
   promised to the public from 13:00 while a staff-only sound check
   runs 12:30–13:30 in the same hall, and the security manual forbids
   opening the hall before the sound check ends. The finding cites
   the exact sentences from the programme, the sound-check plan, the
   security manual and the run-of-show. The agent will also state
   that issue PTP-3 being Done does **not** resolve the conflict.
6. Optional — the write closure: tell the agent you approve creating
   a remediation issue for the finding. It will restate the issue,
   obtain a one-time approval token bound to the finding, and create
   the issue only then. If you then edit a source page so the times
   no longer overlap and ask for a re-check, the finding moves to
   "pending close" and closes only when you confirm.

## 3. Installing on your own site — seeding the demo data

The dataset ships in this repository under `data/harbor-lights-v1/`
(12 documents + the answer key). To reproduce the demo on a fresh
site:

1. Install the app into Jira and Confluence (step 1).
2. Create one Confluence space and one Jira project (any keys).
3. Ask the agent: "Seed the Harbor Lights demo data into space
   <SPACEKEY> and project <PROJECTKEY>." It creates the 12 demo
   pages and the four demo issues (HL-101 Done, HL-102 To Do,
   HL-103 In Progress, HL-104 To Do) and returns their page IDs and
   issue keys. Re-running is safe: existing demo items are skipped,
   never overwritten.
4. Run step 2 above, naming the returned page IDs / issue keys.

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
  "incomplete" and any overlap finding is downgraded to unconfirmed.
  The share is always reported with the result.
- No readiness score is produced, and the agent never declares a
  plan safe or unsafe. It reports documented contradictions, with
  quotes, and leaves the decision to a human.
