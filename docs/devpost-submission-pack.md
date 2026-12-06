# Devpost submission pack — Promise to Place (prepared 2026-12-07)

Everything below is ready to paste into the Devpost project page.
Items marked [FILL] need an owner-side value or decision (listed in
the checklist at the end). All performance numbers carry their
denominators and come from records in this repository.

---

## Project name

Promise to Place [final name decision pending — working title]

## Elevator pitch (165 characters)

An evidence-driven consistency-review agent for event projects: it finds the cross-team conflicts where every task is done, but the plan still doesn't hold together.

## Project Story (v1)

### Inspiration

Every large project has the same quiet failure mode: the board turns green task by task, and the plan as a whole still doesn't hold together.

One team confirms that doors open at 13:00. Another team's sound check — in a closed hall, staff only — runs until 13:30. Both tasks are "done". Nobody lied, nobody was lazy; the contradiction simply lived *between* the documents, where no single owner ever looks.

I build scheduling and coordination systems in manufacturing, where I learned that a plan is not the sum of its finished tasks. For Codegeist I wanted to explore the same problem in a completely different world — a music festival — and ask: can an agent review a project the way a careful human coordinator would, by checking whether the pieces still agree with each other?

### What it does

Promise to Place is an evidence-driven consistency-review agent for event projects, built on Atlassian Forge with Jira and Confluence.

A coordinator selects the Confluence pages and Jira issues that describe the current plan. The agent then:

1. **Extracts** the promises, constraints, resources and dependencies stated in those sources, keeping a link back to the exact passage and version of each one.
2. **Checks** them against each other — time intervals, spaces, people, supplier coverage, and whether a later decision has quietly invalidated an older document.
3. **Reports findings, honestly labelled**: a *confirmed conflict* (two arrangements that cannot both be true), an *evidence gap* (a necessary step with no supporting record), *needs clarification*, *needs an on-site check* (paper cannot prove a physical fact), or *needs re-check* (a source changed since the last review).
4. **Waits for a human.** Nothing is written back without review. Only after a person approves does the agent create a remediation issue in Jira — bound by a one-time approval token to the exact finding that was approved, so an approval can never be spent on a changed finding.
5. **Re-checks after the fix.** A remediation issue being marked "done" never closes a finding by itself. The agent re-reads the updated sources; the finding moves to *pending close* only when the contradiction is actually gone, and closes only when a human confirms.

Just as important is what it refuses to do: it never announces that an event is "safe", "compliant" or "ready", and it never reports a percentage "confidence" in its own reading. When part of the scope could not be read, or too many extracted items could not be classified, the review is labelled **incomplete** — a gap in the record is reported as a gap, not smoothed into a confident answer.

### How we built it

The design separates three kinds of judgement:

- **The model** (a Rovo agent on Forge) reads meaning: it finds promises and constraints across differently-worded documents and assembles them into claims, each anchored to a verbatim quote.
- **Deterministic code** does everything that must not be improvised. The server verifies every quote character-for-character against the stored source text; a claim whose quote is not verbatim is rejected. All values — times, audiences, rule polarity — are parsed from the quote text by code, never supplied by the model. Interval overlap, dependency windows and the conflict rules are ordinary functions with ordinary tests (40 passing core tests).
- **The human** decides anything ambiguous: which document is authoritative, whether a risk is acceptable, and whether anything gets written to Jira.

Around that core sit three honesty mechanisms. A **coverage ledger** counts the documents and claims of every run, so "we checked everything" is a computed fact, not a sentence. An **over-unknown gate**: if more than 20% of the accepted claims cannot be classified from their own quotes, the run is forced to *incomplete* and any confirmed conflict is downgraded to *unconfirmed*. And a **content-bound approval token**: creating a remediation issue requires a one-time token tied to a SHA-256 hash of the finding's entity, time window and evidence quotes; if the finding changes after approval, the token stops working.

Reads run as the invoking user (asUser), isolated per site × account. The demo project is a fully fictional music festival, "Harbor Lights", with a synthetic Confluence/Jira dataset that contains three cross-team problems: a doors-open time that collides with a closed sound check, a rain plan that depends on a room and equipment that are not actually available, and a step-free entrance promise that is cancelled out by a locked door in the security manual. [NOTE for final pass: align this paragraph with the shipped demo scope once the scenario-B chain lands.]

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

*Disclosure: the evaluation answer sets and the unseen-scenario set used in acceptance testing were authored by the project's reviewer (a collaborator), not by the developer; the same datasets ship in the repository so judges can run the review against their own pages.*

## Additional info — ready-to-enter answers

- **Category:** Apps for Business Teams
- **Bonus prize:** Best Agents (the app is a Forge app with a `rovo:agent` module)
- **Built with:** Atlassian Forge, Rovo, Jira, Confluence, JavaScript, Node.js
- **Try it out links:** [FILL: prepared demo site URL] · [FILL: installation instructions link] · [FILL: repository link — only if the repo goes public]
- **Demo video:** [FILL: public YouTube URL, ≤ 5 minutes]

## Media gallery — shot list

1. The F-1 evidence card in Rovo (confirmed conflict, five verbatim quotes).
2. The coverage statement: COMPLETE, seven documents listed with versions.
3. The remediation issue created from the approved finding (PTP project).
4. The re-check result: finding in *pending close*, then *closed* after confirmation.
5. The over-unknown gate firing: an *incomplete* review with a downgraded finding.

## Owner checklist before submitting

- [ ] Final product name (working title kept if undecided).
- [ ] Prepared demo site URL + installation link pasted into "Try it out".
- [ ] Repository visibility decision (public link only if public).
- [ ] Team member added on Devpost (delinjiang123).
- [ ] Demo video uploaded, public, link pasted; playback re-verified.
- [ ] Scenario-B paragraph in the story aligned with the shipped demo scope.
