# Devpost submission pack — Promise to Place (prepared 2026-12-07)

Everything below is ready to paste into the Devpost project page.
All placeholders are filled in: installation links and
the demo video URL below match the live Devpost submission. All
performance numbers carry their denominators and come from records
in this repository.

---

## Project name

Promise to Place

## Elevator pitch (145 characters)

Every task is done, but the plan still doesn't hold together. Promise to Place is an evidence-driven consistency-review agent for event projects.

## Project Story (v1)

### Inspiration

Every large project has the same quiet failure mode: the board turns green task by task, and the plan as a whole still doesn't hold together.

One team confirms that doors open at 13:00. Another team's sound check — in a closed hall, staff only — runs until 13:30. Both tasks are "done". Nobody lied, nobody was lazy; the contradiction simply lived *between* the documents, where no single owner ever looks.

I build scheduling and coordination systems in manufacturing, where I learned that a plan is not the sum of its finished tasks. For Codegeist I wanted to explore the same problem in a completely different world — a music festival — and ask: can an agent review a project the way a careful human coordinator would, by checking whether the pieces still agree with each other?

### What it does

Promise to Place is an evidence-driven consistency-review agent for event projects, built on Atlassian Forge with Jira and Confluence.

A coordinator selects the Confluence pages and Jira issues that describe the current plan. The engine checks three shapes — time overlap, dependency / service window, and access promise — in English documents (basic Japanese leg patterns also pass the same quote gate), on a same-day time model. The agent then:

1. **Extracts** the promises, constraints, resources and dependencies stated in those sources, keeping a link back to the exact passage and version of each one.
2. **Checks** them against each other — overlapping time intervals for the same space, dependency chains whose room/equipment/service windows do not cover what the plan assumes, and access promises cancelled out by operating rules.
3. **Reports findings, honestly labelled**: a *confirmed conflict* (two arrangements that cannot both be true), an *evidence gap* (a necessary step with no supporting record), *needs clarification*, *needs an on-site check* (paper cannot prove a physical fact), or *needs re-check* (a source changed since the last review).
4. **Waits for a human.** Nothing is written back without review. Only after a person approves does the agent create a remediation issue in Jira — bound by a one-time approval token to the exact finding that was approved, so an approval can never be spent on a changed finding.
5. **Re-checks after the fix.** A remediation issue being marked "done" never closes a finding by itself. The agent re-reads the updated sources; the finding moves to *pending close* only when the contradiction is actually gone, and closes only when a human confirms.

Just as important is what it refuses to do: it never announces that an event is "safe", "compliant" or "ready", and it never reports a percentage "confidence" in its own reading. When part of the scope could not be read, or too many extracted items could not be classified, the review is labelled **incomplete** — a gap in the record is reported as a gap, not smoothed into a confident answer.

### How we built it

The design separates three kinds of judgement:

- **The model** (a Rovo agent on Forge) reads meaning: it finds promises and constraints across differently-worded documents and assembles them into claims, each anchored to a verbatim quote.
- **Deterministic code** does everything that must not be improvised. The server verifies every quote character-for-character against the stored source text; a claim whose quote is not verbatim is rejected. All values — times, audiences, rule polarity — are parsed from the quote text by code, never supplied by the model. Interval overlap, dependency windows and the conflict rules are ordinary functions with ordinary tests (267 tests across the node, board and stub suites at v8.17.0). Known boundary: entity identity is proven by the entity's own name in each evidence quote, but there is no generic-entity cap, so a common-noun entity label (e.g. "public") could in principle assemble a confirmed finding; such findings warrant extra scrutiny.
- **The human** decides anything ambiguous: which document is authoritative, whether a risk is acceptable, and whether anything gets written to Jira.

Around that core sit three honesty mechanisms. A **coverage ledger** counts the documents and claims of every run, so "we checked everything" is a computed fact, not a sentence. An **over-unknown gate**: if more than 20% of the accepted claims cannot be classified from their own quotes, the run is forced to *incomplete* and any confirmed conflict is downgraded to *unconfirmed*. And a **content-bound approval token**: creating a remediation issue requires a one-time token tied to a SHA-256 hash of the finding's entity, time window and evidence quotes; if the finding changes after approval, the token stops working.

Reads run as the invoking user (asUser), isolated per site × account. The demo project is a fully fictional music festival, "Harbor Lights", with a synthetic Confluence/Jira dataset that contains three cross-team problems: a doors-open time that collides with a closed sound check, a rain plan that depends on a room and equipment that are not actually available, and a step-free entrance promise that is cancelled out by a locked door in the security manual.

### Challenges we ran into

- **A whole read path silently failed.** Our first Confluence reads returned HTTP 401 "scope does not match" for every page on the site, while the equivalent Jira calls worked. The fix was moving to the Confluence REST v2 API with the granular `read:page:confluence` scope. Lesson recorded in the repo: a data layer that cannot read must say so loudly — silent partial coverage is worse than a hard error.
- **Verifying quotes is not verifying conclusions.** An early design checked that citations were real and called that verification. It isn't: a real quote can still be read wrong. That is why every value the engine uses is parsed from the quote text by deterministic code, and why the evaluation sets include adversarial cases — negation, exceptions, condition clauses — designed to make a fluent reader draw the wrong conclusion from genuine quotes.
- **The model's recall swings; its prose can outrun its evidence.** Across our 10-round acceptance protocol, the agent extracted between 15 and 38 claims for identical scope and instructions, and in one round its summary added a coverage claim that contradicted its own result. The finding itself was stable in all 10 rounds — but we stopped trusting narrative summaries: every number shown to the user now comes from the server's coverage ledger, and the over-unknown gate exists precisely for the rounds where extraction is thin.
- **Platform shape matters.** A Forge Rovo agent's actions only dispatch in a product the app is installed into, so the app must be installed into both Jira and Confluence; our installation instructions state this up front, and a single-product install degrades to an honestly incomplete review instead of a confident partial answer.

### Accomplishments that we're proud of

- In a formal 10-round acceptance protocol (fresh conversation, fixed instruction, no operator guidance), the agent produced the planted confirmed conflict **10/10** with the complete required evidence, produced **0** false confirmed findings, quoted evidence **100% verbatim**, and in **10/10** rounds explicitly refused to treat a Done issue as resolving the conflict.
- The full loop runs end to end on the live site: review → human approval bound to the finding's content hash → remediation issue → source fix → re-check → human-confirmed close.
- The over-unknown gate is demonstrated, not just designed: a run with a 37.5% unknown share is forced to *incomplete* and its finding downgraded, on the live deployment.

### What we learned

- Verification has to be mechanical to be trustworthy. The moment quote-checking and value-parsing became deterministic server code, the model's extraction became auditable instead of plausible.
- "Incomplete" is a result, not a failure. Labelling coverage honestly made the agent's positive findings worth trusting.
- An approval should be bound to *content*, not to a moment in a chat. The one-time, hash-bound token closed a hole that neither the platform's review card nor a careful prompt could close on its own.

### What's next for Promise to Place

- Run the same acceptance protocol against unseen scenarios written by someone other than the developer, and publish the results with their denominators.
- Sit down with real event coordinators and learn whether the findings are actionable in their workflow.
- Extend the same review loop to other document-heavy team projects — conferences, product launches, facility openings — anywhere "every task is done" is not the same as "the plan works".

*Disclosure: the Harbor Lights dataset and its answer sets were authored by the project's reviewer (a collaborator), not by the developer, and ship in the repository. No unseen-scenario result is claimed in this submission: a sealed unseen set exists outside the repository and has not been run for a published number, so the 10/10 figure above is labelled with its protocol and denominator and is not presented as unseen-set performance.*

## Try it yourself (judge path)

Install the app into both Jira and Confluence on the same site, create one Confluence space and one Jira project, then open Rovo from Confluence, choose Promise to Place, and send the starter: "Seed Harbor Lights, ask my space/project keys, then run Scene A". Scene A (5 pages + the HL-101 issue) runs by default; expect about six native review cards, then checks completed over 6/6 documents with one confirmed Main Hall conflict (13:00–13:30); an east-entrance needs-human item may also appear and is expected in this subset on the Promise to Place — Confluence evidence board. Runs are stored per product and per user, so the board shows the review only in the product and account that ran it. Full steps and permission explanations are in the installation instructions.

## Additional info — ready-to-enter answers

- **Category:** Apps for Business Teams
- **Bonus prize:** Best Agents (the app is a Forge app with a `rovo:agent` module)
- **Built with:** Atlassian Forge, Rovo, Jira, Confluence, JavaScript, Node.js
- **Try it out links:** [Install on Confluence](https://developer.atlassian.com/console/install/ea4e90e4-c1c5-46f4-8465-810f4ce8389f?signature=AYABeC19QXsB4qdX6FXUmqAqQLcAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBYVa1ryogM6dM2yq8BFnzfwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDKh3LHdd%2F02rDfd9vQIBEIA7pP0bw%2BGWk3Ut1yN0hBeBo7iwendyA9HyVovajKd63jT3jwTjRzAas9cVLAU5tpVfMtXyaCvMk%2FyaZBkAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgG7ztgJHaw1ZCzzLZzE1jT6AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM5S%2FnECwv0Plc8v5LAgEQgDtLR%2Fa5nyFn9AqTgho1PqTcQtHHnpV7c8EaTx5uWpsaKPLZEYKRnZrbtk2r64HE%2BaCdvuOise%2FozQ92LAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZUNZCgb65UuJspc87NEh4EAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzsHFeElcMVtthPqv4CARCAO4BSXVR7FWwPul2Z5smwMPBKgRR6cvULTj6Qi51Fkabi%2BrQb3AZYoeu9ydaYK9E864%2BZa32oKAplWv9rAgAAAAAMAAAQAAAAAAAAAAAAAAAAABJt%2BOd%2FdNHYtlwuljByf%2BP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKfglOI7%2BZbThCx69tKKjY0hqsvi%2FX48fsxOTGRDWreCRAAggyRLOjQ6MeHAtCjRQgbUuYhDRfZolC6jOPZWO6Tboc%3D&product=confluence) · [Install on Jira](https://developer.atlassian.com/console/install/ea4e90e4-c1c5-46f4-8465-810f4ce8389f?signature=AYABeFn4mHABnIW%2B8Pj4GHoUWSIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBj7UhzwM4ZUS5bYhaCb0AcwAAAH4wfAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwfnsyiOvbiM5p%2BcwkCARCAO56WCsbBlRKvLWzxX4ZqgNJ4zctblYH2VOKQDBemzkIEDXUR%2FFNtbiR8pjJPFl%2FcUe4sBN4e0alJPtuZAgAAAAAMAAAQAAAAAAAAAAAAAAAAAD4JXIiqA%2BINdhqSlZK5XRX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJZOl%2Bee2%2FGMeK3sLYNCWD7zVd4qKeZp3upjMtVL%2BBT5G4LJyLpjcbLFxgNF3Yzt89VHtK82ddy34c57E%2BVFh5Jaso%3D&product=jira) · [Installation & demo instructions](https://github.com/Toygaolingxiao/Promise-to-Place/blob/main/docs/installation-instructions.md) · [Repository](https://github.com/Toygaolingxiao/Promise-to-Place)
- **Demo video:** https://www.youtube.com/watch?v=Ol2kGARtZko

## Media gallery — shot list

Capture all eight images on the live app with the synthetic Harbor Lights
data. The owner must take the screenshots on a real site after the final
deployment; do not mock, composite findings from different runs, or reuse a
screenshot whose labels no longer match the shipped build. Crop out browser
chrome and unrelated site navigation, but keep the product context, coverage
state, finding IDs and labels legible.

1. **Evidence-board hero — verdict and timeline in one frame.**
   Crop: the coverage lede, the F-1 confirmed-conflict heading, the red
   13:00–13:30 overlap segment and the first verbatim evidence quote in a
   single board view; keep the EN/JA toggle visible only if it does not
   crowd the finding.
   Caption draft: "Coverage, verdict, verbatim evidence and the conflicting
   half hour — one evidence board, no paraphrase."
2. **Timeline close-up — where the promise and the booking collide.**
   Crop: the full 12:00 / 13:00 / 14:00 axis, the staff-only sound-check
   bar, the public-admission marker and the labelled overlap bracket; do
   not crop away either end of the interval.
   Caption draft: "The Main Hall is promised to the public at 13:00 while
   the staff-only sound check runs to 13:30."
3. **Rovo report — F-1 with its evidence.**
   Crop: the finding inventory, report heading and coverage line, the F-1
   heading and all five verbatim quotes; exclude any agent prose after the
   report so the server-rendered record is what judges read.
   Caption draft: "The agent presents the server report first: five exact
   quotes, each traceable to its source document and version."
4. **Scenario B — confirmed conflict and evidence gap, kept separate.**
   Crop: one board or report view showing both finding headings and labels,
   plus the room-booking, contracted-hours and no-call-out evidence that
   separates what is proven from what is merely unarranged.
   Caption draft: "A room booked until 16:00 is a confirmed conflict; no
   booked setup window is a different verdict — an evidence gap."
5. **Scenario C — the step-free promise cancelled by operations.**
   Crop: the access-conflict heading and the paired public-promise /
   locked-entrance evidence; include the operability gap only if it fits
   without shrinking the quotes below readability.
   Caption draft: "The programme promises a step-free route throughout;
   the security manual keeps the only step-free entrance locked."
6. **Closure before and after — Done is not closed.**
   Crop: the same finding in *pending close* and then *closed*, with its
   remediation issue key and closure state visible in both panels; label
   the sequence plainly and use captures from the same run.
   Caption draft: "A Done issue does not close a finding. The sources must
   change, a re-check must pass, and a human must confirm."
7. **Incomplete by design — the unknown gate fires.**
   Crop: the INCOMPLETE heading, the coverage line with the unknown share,
   and the downgraded unconfirmed finding label; never crop the image so it
   reads as a confirmed result.
   Caption draft: "When too much cannot be classified, the review says
   incomplete and downgrades the finding instead of guessing."
8. **Seed path — reproduce the demo on a fresh site.**
   Crop: the seed result showing created/skipped counts and the Scene A
   scope named in human terms (space, project, document titles); do not
   show page IDs — judges never need to see or copy one. Remove personal
   site details that judges do not need.
   Caption draft: "Judges can seed the same synthetic festival into their
   own space and project, then run the review themselves."

Do not use the former coverage shot claiming that seven documents are listed
with versions: the current report and board show coverage counts, not a
document/version list. Reconsider that image only after a coverage document
list has shipped and been live-verified.

Live verification (v8.16.0, 2026-12-18 00:00–00:06 JST): A run
rmxroqtqsnn Complete 7/7, 43 claims, 3 unknown, F-1 east / F-2 Main
Hall confirmed, F-3 needs-human; B run rmxrov90d9 Complete 4/4, 22/0,
F-1 confirmed, F-2 evidence gap; C run rmxroz1irug Complete 7/7, 32/0,
F-1/F-2 confirmed, F-3 evidence gap, F-4 HL-101 key-holder needs-human
(extra needs-human, not a false confirmed).

## Owner checklist before submitting

- [ ] Installation link pasted into "Try it out" (and into `docs/installation-instructions.md`).
- [ ] Repository visibility decision (public link only if public).
- [ ] Team member added on Devpost (delinjiang123).
- [ ] Demo video uploaded, public, link pasted; playback re-verified.
- [x] Scenario-B paragraph in the story aligned with the shipped demo scope (B/C shipped; NOTE removed 2026-12-15).
