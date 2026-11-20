# Promise to Place

An evidence-driven consistency-review agent for event projects: it finds the cross-team conflicts where every task is done, but the plan still doesn't hold together.

Built on Atlassian Forge with Jira and Confluence, for **Atlassian Codegeist 2026**.
Submission deadline: **December 22, 2026, 12:00 pm Pacific Time** (December 23, 05:00 JST).

> **Status (2026-11-21): Forge app built and deployed to the development site; M1 read/write paths live-tested end to end.**
> The Rovo agent's three actions (read a Jira issue, read a Confluence page, create a remediation issue with a dedupe guard) passed live tests at both the function layer and in a real Rovo conversation — see `docs/m1-results.md`. The data layer is at design v0.2 + errata (`docs/data-layer-design-v0.2.md`) with its POCs measured (`docs/poc-results.md`); the scenario A build is next.
> Anything described below beyond that is the design target, not a shipped feature list.

## What it does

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
| `app/` | The Forge app (to be scaffolded with `forge create` in milestone M1 — see `app/README.md`) |
| `data/` | The synthetic Harbor Lights dataset plan and, later, the dataset itself |
| `evals/` | Evaluation design: metrics, baselines, hidden answer set rules |
| `docs/` | Product plan, verified competition rules check, open decisions, Devpost story draft |

## Roadmap

| Milestone | Content | Status |
| --- | --- | --- |
| M0 | Scope and requirements alignment | In progress — see `docs/open-decisions.md` |
| M1 | Platform feasibility: read one Confluence page and one Jira issue on a personal dev site; one controlled, approved write | Not started |
| M2 | Synthetic dataset, structured facts, hidden answer set, deterministic checks without the model | Not started |
| M3 | Core review loop: scope → evidence cards → human decision → remediation issue → re-check | Not started |
| M4 | Reliability: baseline comparison, failure injection, one round of user feedback | Not started |
| M5 | Reproducible delivery: install instructions, evaluation report, demo video (< 5 min, public on YouTube), submission | Not started |

## Competition notes

- Category and bonus-prize selection are recorded in `docs/open-decisions.md`.
- All submission materials will be in English.
- License: to be decided before submission.
