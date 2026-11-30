# Promise to Place

An evidence-driven consistency-review agent for event projects: it finds the cross-team conflicts where every task is done, but the plan still doesn't hold together.

Built on Atlassian Forge with Jira and Confluence, for **Atlassian Codegeist 2026**.
Submission deadline: **December 22, 2026, 12:00 pm Pacific Time** (December 23, 05:00 JST).

> **Status (2026-11-30):** The Forge/Rovo app and M1 read/write flows are live-tested at the function and conversation layers; the data-layer POCs are complete. The deterministic Scenario A engine has passed local tests and a first live function-layer run (`docs/w2-scenario-a-record.md`). The Rovo-driven extraction/presentation pass and the remaining product loop are not yet complete. See the current milestone status below; planned behavior is not a shipped feature list.

## Product behavior (design target)

A coordinator selects the Confluence pages and Jira issues that describe the current plan for an event. Promise to Place then:

1. **Extracts** the promises, constraints, resources and dependencies stated in those sources, keeping a link back to the exact passage and version of each one.
2. **Checks** them against each other — time intervals, spaces, people, supplier coverage, and whether a later decision has quietly invalidated an older document.
3. **Reports findings, honestly labelled**: a *confirmed conflict*, an *evidence gap*, *needs clarification*, *needs an on-site check*, or *needs re-check*.
4. **Waits for a human.** Nothing is written back without review. Only after a person approves does it create a remediation issue in Jira, showing the target project and the exact text beforehand.
5. **Re-checks after the fix.** A remediation issue marked "done" never closes a finding by itself. The sources are re-read, and the finding closes only if the contradiction is actually gone.

It never announces that an event is "safe", "compliant" or "ready". When evidence is missing, it says the evidence is missing — a gap in the record is not proof that something is wrong in the real world.

## How it works (design)

Three kinds of judgement are kept separate:

- **The model** reads meaning: it finds promises and constraints across differently-worded documents, recognises that two passages describe the same entrance or the same time slot, and explains how a conflict propagates.
- **Deterministic code** does the checking that must not be improvised: time-interval overlap, quantity and version comparison, and verifying that every quoted citation really comes from a source that was read.
- **The human** decides anything ambiguous: which document is authoritative, whether a risk is acceptable, and whether anything gets written to Jira.

The Forge app will host a Rovo agent whose actions fetch page content and work items inside the scope the user selected, run the checks, and — only after explicit approval — create the remediation issue. Findings, decisions and re-checks are stored against the exact source versions they were based on.

## Demo data

The demo project is a fully fictional music festival, **Harbor Lights**, with a synthetic Confluence/Jira dataset containing three cross-team problems:

- **A — Time/dependency conflict:** doors open at 13:00 while a staff-only sound check runs in the same space until 13:30.
- **B — Backup plan without resources:** the rain plan depends on an indoor space and backup equipment that are not actually available in the switching window.
- **C — Promise cancelled by operations:** the advertised step-free entrance is the same east entrance that the security manual keeps locked during entry — and the volunteer guide names no one who can open it.

No real company data, code or documents are used anywhere in this project.

## Repository layout

| Path | Contents |
| --- | --- |
| `promise-to-place/` | The Forge app: Rovo agent, action handlers, and deterministic Scenario A engine |
| `app/` | Historical app setup notes and design target; the actual Forge app lives in `promise-to-place/` |
| `data/` | Synthetic Harbor Lights corpus; Scenario A gold answers are present, B/C answer sets remain |
| `evals/` | Evaluation criteria, development adversarial set, and independent holdout set |
| `docs/` | Product and data-layer design, experiment records, milestone status, and submission drafts |

## Roadmap

| Milestone | Content | Status |
| --- | --- | --- |
| M0 | Scope and requirements alignment | Core design decisions recorded; operational decisions remain open — see `docs/open-decisions.md` |
| M1 | Platform feasibility and controlled read/write | Complete; function- and conversation-layer checks recorded in `docs/m1-results.md` |
| M1.5 | Data-layer feasibility POCs | Complete; measurements and constraints in `docs/poc-results.md` |
| M2 | Dataset, claim extraction, deterministic checks, evidence cards | In progress; Scenario A deterministic engine and first live function-layer pass are recorded; Rovo-layer acceptance and evaluation gates remain, including the 20% over-unknown incomplete gate (not yet wired) |
| M3 | Core review loop: scope → evidence cards → human decision → remediation issue → re-check | Not complete; approval-token write path and finding re-check/closure lifecycle remain |
| M4 | Reliability: baseline comparison, failure injection, one round of user feedback | Not started |
| M5 | Reproducible delivery: install instructions, evaluation report, demo video (< 5 min, public on YouTube), submission | Not started |

## Competition notes

- The current category and bonus-prize recommendations, and whether they have been decided, are tracked in `docs/open-decisions.md`.
- All submission materials will be in English.
- License: to be decided before submission.
