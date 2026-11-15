# Promise to Place — Devpost Project Story v0 (draft, 2026-11-15)

Status: DRAFT ONLY. Sections marked [UPDATE AFTER BUILD] must be rewritten from the real build before submission. Do not submit with placeholders in place.

---

## Inspiration

Every large project has the same quiet failure mode: the board turns green task by task, and the plan as a whole still doesn't hold together.

One team confirms that doors open at 13:00. Another team's sound check — in a closed hall, staff only — runs until 13:30. Both tasks are "done". Nobody lied, nobody was lazy; the contradiction simply lived *between* the documents, where no single owner ever looks.

I build scheduling and coordination systems in manufacturing, where I learned that a plan is not the sum of its finished tasks. For Codegeist I wanted to explore the same problem in a completely different world — a music festival — and ask: can an agent review a project the way a careful human coordinator would, by checking whether the pieces still agree with each other?

## What it does

Promise to Place is an evidence-driven consistency-review agent for event projects, built on Atlassian Forge with Jira and Confluence.

A coordinator selects the Confluence pages and Jira issues that describe the current plan. The agent then:

1. **Extracts** the promises, constraints, resources and dependencies stated in those sources, keeping a link back to the exact passage and version of each one.
2. **Checks** them against each other — time intervals, spaces, people, supplier coverage, and whether a later decision has quietly invalidated an older document.
3. **Reports findings, honestly labelled**: a *confirmed conflict* (two arrangements that cannot both be true), an *evidence gap* (a necessary step with no supporting record), *needs clarification*, *needs an on-site check* (paper cannot prove a physical fact), or *needs re-check* (a source changed since the last review).
4. **Waits for a human.** Nothing is written back without review. Only after a person approves does the agent create a remediation issue in Jira, showing the target project and the exact text beforehand.
5. **Re-checks after the fix.** A remediation issue being marked "done" never closes a finding by itself. The agent re-reads the updated sources and closes the finding only if the contradiction is actually gone.

Just as important is what it refuses to do: it never announces that an event is "safe", "compliant" or "ready". When evidence is missing, it says the evidence is missing — a gap in the record is not proof that something is wrong in the real world.

## How we built it

[UPDATE AFTER BUILD: rewrite with the implementation as actually shipped.]

The design separates three kinds of judgement:

- **The model** reads meaning: it finds promises and constraints across differently-worded documents, recognises that two passages describe the same entrance or the same time slot, and explains how a conflict propagates.
- **Deterministic code** does the checking that must not be improvised: time-interval overlap, quantity and version comparison, and verifying that every quoted citation really comes from a source that was read.
- **The human** decides anything ambiguous: which document is authoritative, whether a risk is acceptable, and whether anything gets written to Jira.

The Forge app hosts a Rovo agent whose actions fetch page content and work items inside the scope the user selected, run the checks, and — only after explicit approval — create the remediation issue. Findings, decisions and re-checks are stored against the exact source versions they were based on, so a conclusion can always be traced back to its evidence.

The demo project is a fully fictional music festival, "Harbor Lights", with a synthetic Confluence/Jira dataset that contains three cross-team problems: a doors-open time that collides with a closed sound check, a rain plan that depends on a room and equipment that are not actually available, and a step-free entrance promise that is cancelled out by a locked door in the security manual.

## Challenges we ran into

[UPDATE AFTER BUILD: replace with the real challenges and how they were handled.]

## What we learned

[UPDATE AFTER BUILD.]

## What's next for Promise to Place

- Test the review against reworded and edge-case versions of the demo data, including cases that look like conflicts but are not, and publish the evaluation results honestly.
- Sit down with real event coordinators and learn whether the findings are actionable in their workflow.
- Extend the same review loop to other document-heavy team projects — conferences, product launches, facility openings — anywhere "every task is done" is not the same as "the plan works".
