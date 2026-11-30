# Decisions and open items

Updated 2026-11-30. This file replaces the 2026-11-15 status snapshot. An item is marked decided only where a later dated record documents the decision.

| # | Decision | Current status | Source / next step |
| --- | --- | --- | --- |
| 1 | Product boundary: consistency review across an event project, not a full event-management system | Working boundary; whole-space/project ingestion is explicitly not the default and would require separate approval | `data-layer-design-v0.2.md` §4 and addendum 2 §A.1 |
| 2 | First version focuses on scenarios A/B/C rather than all nine review dimensions | Working scope in the README and battle plan; Scenario A is the only scenario with a gold answer set and implemented deterministic check so far | Deliver B/C answer sets and pass the independent holdout before expanding; see `data/README.md` |
| 3 | Submission category and bonus target | Recommendation only: Apps for Business Teams; Best Agents. No owner decision is recorded here | Owner decision still needed before final Devpost submission |
| 4 | Weekly time budget and spending cap | Open; no numbers are recorded | Set a cap or explicitly leave costs unbounded for the project |
| 5 | Internal feature-freeze date | Proposed: 2026-12-19 JST; acceptance is not evidenced in the decision record | Confirm or revise in the project plan |
| 6 | Final product name | Deferred to submission-materials stage; “Promise to Place” remains the working name | Decide during M5 |
| 7 | Default review scope | Decided: user-selected scope; full-space/project review is not the default | `data-layer-design-v0.2.md` addendum 2 §A.1 |
| 8 | Adversarial-evaluation gate | Decided: 10 passing cases per category unlock Scenario A development; 20 passing cases per category are required before claiming “confirmed conflict” in demo/submission materials | `data-layer-design-v0.2.md` addenda 1–2 |
| 9 | Over-unknown threshold | Decided: above 20% unknown, a run is incomplete and must not report “no conflicts found”; report unknown rate alongside extraction recall | `data-layer-design-v0.2.md` addendum 4 |

## Verified project facts

- The Codegeist deadline is 2026-12-23 05:00 JST; see `rules-check.md`.
- Devpost registration and a draft project were created on 2026-11-15. Adding the collaborator as a team member is still listed as a manual follow-up in `battle-plan-2026-11-18.md`; verify whether it has since been done.
- The repository is private during development. Public visibility and a license are still submission-stage decisions.
- M1 live checks and the data-layer POCs are complete; the remaining implementation and delivery work is tracked in the root README and `docs/w2-scenario-a-record.md`.
