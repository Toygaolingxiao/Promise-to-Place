# Promise to Place — installation & demo instructions (for judges)

Promise to Place reviews an event project's Jira issues and Confluence
pages for cross-team consistency: cases where every task is done, but
the plan still does not hold together. Every finding is backed by
verbatim quotes from the source documents. If coverage is incomplete,
the review says **incomplete** instead of answering confidently.

All Harbor Lights demo data below is synthetic.

## Start here — 60-second path to the first finding

Use the prepared demo site first. After installation, the review itself
is one prompt.

- Installation link: **[TO BE FILLED — submission site link]**
- Prepared demo site: **[TO BE FILLED — prepared demo site URL]**

> **Please expect the confirmation cards.** In the currently deployed
> review flow, Rovo asks you to confirm about **23 native action cards**
> for the seven-document demo scope below — roughly one before each
> read, extraction and check action. A batching update is intended to
> reduce that number; the exact count depends on the deployed version.
> Until that version is live, allow a few minutes for this first run
> rather than treating the extra confirmations as an error.

| Step | Do this | Expected result |
|---|---|---|
| 1 | Open the installation link and install the app into **both Jira and Confluence on the same site**. | The app is available in both products. Installing into only one product is not enough for the full review. |
| 2 | On the prepared demo site, open **Rovo from Jira** and select **promise-to-place (Jira)**. | A new conversation opens with the Jira-associated agent. Two same-named entries may appear; the Jira-associated entry is the one to use. |
| 3 | Send the one prompt below. | The agent starts a review of the named scope and does not create or change project content. |
| 4 | Read and confirm each native “Please review” card. | The agent reads the named sources, extracts claims and runs the checks. This review path should only read and check; do not approve any card that would create or edit content. |
| 5 | Read the top of the server report. | The expected demo result is one **confirmed conflict** in the Main Hall, with verbatim evidence. If the report instead says **incomplete**, it names what could not be checked; incomplete does not mean “no conflict”. |
| 6 | Open the **Promise to Place evidence board in Jira**, the same product where you ran the review. | The latest run, its finding, timeline and quoted evidence are shown together. A Jira run does not appear on the Confluence board, because runs are stored per product. |

Send this prompt in step 3:

> Run a consistency review of the Harbor Lights festival plan.
> Scope: the Confluence pages "HL Demo 02", "HL Demo 03",
> "HL Demo 04", "HL Demo 05", "HL Demo 06", "HL Demo 07" and Jira
> issue PTP-3 (HL-101). Review only — do not create or change
> anything.

Expected finding: the Main Hall is promised to the public from 13:00
while a staff-only sound check runs 12:30–13:30 in the same hall, and
the security manual forbids opening the hall before the sound check
ends. The finding cites the exact sentences from the programme, the
sound-check plan, the security manual and the run-of-show. Issue
PTP-3 being Done does **not** resolve the conflict.

**[OWNER TO ADD: agent-picker screenshot showing the Jira-associated
`promise-to-place (Jira)` entry selected.]**

---

## Reference

### What is on the prepared demo site

The prepared demo site contains the synthetic Harbor Lights dataset:
12 Confluence pages titled "HL Demo 01" … "HL Demo 12" and a Jira
project **PTP** with issues HL-101 … HL-104. The 60-second path uses
six of those pages and HL-101 so the first finding is easy to inspect.

### Why both Jira and Confluence are required

A Forge Rovo agent's actions only dispatch in a product the app is
installed into. Installed into only Jira or only Confluence, the agent
can read only that product's content, so the review will report
incomplete coverage rather than pretend the missing half was checked.

### Reproduce the demo on your own site

1. Install the app into both Jira and Confluence on your site.
   **Expected result:** the app is available in both products.
2. Create one Confluence space and one Jira project, using any keys.
   **Expected result:** you have an empty space and project ready for
   the synthetic demo data.
3. Ask the agent: "Seed the Harbor Lights demo data into space
   \<SPACEKEY\> and project \<PROJECTKEY\>."
   **Expected result:** the agent creates the 12 demo pages and the
   four demo issues (HL-101 Done, HL-102 To Do, HL-103 In Progress,
   HL-104 To Do) and returns their page IDs and issue keys. Confirm
   the native cards for this step; unlike the review path, seeding
   intentionally creates demo content. Re-running is safe: existing
   demo items are skipped, never overwritten.
4. Run the review prompt above, replacing the page titles and issue
   key with the returned page IDs and HL-101 issue key if the agent
   asks for them. If the deployed version offers a one-sentence
   seed-and-review starter, it may combine steps 3–4; otherwise, use
   the two prompts in order.
   **Expected result:** the same Main Hall confirmed conflict, or an
   explicitly incomplete report naming any scope that could not be
   read or classified.

The dataset also ships in this repository under
`data/harbor-lights-v1/` if you prefer to create the pages manually.
Keep the "Version:" line at the top of each page — findings cite
document versions.

### Optional: approve a fix and re-check it

After the review, tell the agent you approve creating a remediation
issue for the finding. It will restate the issue, obtain a one-time
approval token bound to the finding, and create the issue only then.
If you then edit a source page so the times no longer overlap and ask
for a re-check, the finding moves to "pending close" and closes only
when you confirm. Marking the remediation issue Done does not close
the finding by itself.

### How to read the result

- The agent reads as the user invoking it (asUser). Pages that user
  cannot read are reported as failed reads and the review is marked
  incomplete — it never guesses at content it could not read.
- If more than 20% of the accepted extracted items cannot be
  classified from their own quotes, the review is forced to
  "incomplete" and any confirmed overlap finding is downgraded to
  unconfirmed. The unknown share is reported with the result.
- No readiness score is produced, and the agent never declares a plan
  safe, compliant or ready. It reports documented contradictions and
  evidence gaps, with quotes, and leaves the decision to a human.
