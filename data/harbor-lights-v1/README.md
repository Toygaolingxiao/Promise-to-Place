# Harbor Lights Festival — Dataset v1 (development / demo set)

Synthetic data. Every document in this directory is fictional, written
for the Promise to Place demo and evaluation. No real company, person,
supplier or event is referenced. Where this data is seeded into Jira or
Confluence for a demo, it must be labelled "demo data".

## What this is

The first concrete dataset for the three design scenarios in
`data/README.md`, built to the data-layer design v0.2 claim model
(7 claim types; quote-verbatim gate; values parsed from the quote
text). This delivery covers:

- the full source corpus (12 documents, `docs/`),
- the claim-level gold annotation format (`GOLD_FORMAT.md`),
- the hidden answer set for **Scenario A only**
  (`answers-scene-a.md`).

Answer sets for Scenarios B and C are separate later deliverables.
The B and C source material is already present in the corpus so the
corpus stays stable; do not treat the absence of a B/C answer set as
an absence of B/C problems in the documents.

## Fact baseline (single source of truth for this dataset)

| Fact | Value |
| --- | --- |
| Event | Harbor Lights Festival, Saturday 1 August 2026, Harbor Park |
| Times | All times are Japan Standard Time (UTC+9) unless a document says otherwise |
| Main space | Main Hall (indoor, capacity 800) |
| Public doors | Main Hall opens to the public at **13:00** (public programme v3, current) |
| Sound check | Main Hall, **12:30–13:30**, production staff only (sound-check plan v2) |
| Handover rule | No public admission until the sound check has finished **and** the production lead has formally handed the hall over (security manual v4) |
| First performance | Main Hall, 14:00 |
| Superseded fact | Public programme v2 said doors 12:00; superseded on 2026-07-10 — must never be used as current |
| Roles | Production lead: K. Mori · Venue manager: R. Hase · Door Team lead: A. Sato (all fictional) |

Any document in this corpus that appears to contradict this table is
either (a) one of the planted findings, or (b) a bug in this dataset —
report it, do not silently "fix" a document.

Two notes for future answer-set authors (recorded at dataset review,
2026-11-20):

- Scenario B's equipment leg: the rain-plan decision is taken by
  11:00 and the projection technician is contracted until 13:00, so
  a defence path exists ("set up between 11:00 and 13:00") — except
  that the Community Room is booked until 16:00, so the setup cannot
  start in that window at all. The B answer set must address this
  chain explicitly rather than treating the technician's hours
  alone as the gap.
- The security manual's east-entrance exception ("except during
  scheduled deliveries") is a generic manual rule: in this corpus
  no delivery is scheduled through the east entrance (docs 03, 08),
  so the exception is uninstantiated on festival day. The C answer
  set should state this so the exception is not read as a scheduled
  opening.

## Document index

| File | Purpose | Version / status | Owning role |
| --- | --- | --- | --- |
| `docs/01-project-brief.md` | Project brief and public event introduction | v2, current | Festival director |
| `docs/02-public-programme.md` | What the public is promised | v3, current (v2 superseded, see change record) | Communications |
| `docs/03-venue-usage-notes.md` | Venue usage notes, spaces and handover points | v3, current | Venue manager |
| `docs/04-master-run-of-show.md` | Master run-of-show with handover conditions | v5, current | Production lead |
| `docs/05-sound-check-plan.md` | Programme / sound-check plan | v2, current | Production lead |
| `docs/06-security-manual.md` | Security and entrance-management manual | v4, current | Security lead |
| `docs/07-volunteer-shifts.md` | Volunteer roles and shift table | v3, current | Volunteer coordinator |
| `docs/08-supplier-summary.md` | Supplier delivery and service summaries | v2, current | Logistics |
| `docs/09-rain-plan.md` | Rain backup plan and communication responsibilities | v2, current | Festival director |
| `docs/10-budget-summary.md` | Approved budget summary with cost definitions | v1, approved | Finance |
| `docs/11-change-record.md` | Decision, change and on-site verification records | living record | Festival director |
| `docs/12-jira-issues.md` | Linked fictional Jira issues (export form) | as of 2026-07-20 | Project coordinator |

## Usage discipline

- This is the **development/demo set**: builders may know the planted
  problems. Evaluation claims must come from the independent test set
  and the holdout material, not from this set alone (see
  `evals/README.md` reporting rule).
- `answers-scene-a.md` is a **hidden answer set**: read only by the
  evaluation harness and reviewers. Never feed it to the agent, the
  retrieval index, or any prompt.
- Documents are seeded into Jira/Confluence fixtures as-is, headers
  included, so that version and status metadata travel with the text.

*Prepared by the collaborator side (Muse, for delinjiang123),
2026-11-20, as the dataset deliverable in the battle plan's M2
work package.*
