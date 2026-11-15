# Synthetic Dataset — Harbor Lights Festival

All data in this project is fictional and will be labelled "demo data" wherever it appears.
No real company documents, people, suppliers or events are used.

## Planned source documents (Confluence) and linked work items (Jira)

- Project brief and public event introduction
- Venue usage notes (key locations in text form; diagrams only as support)
- Master run-of-show schedule with handover conditions
- Programme / sound-check plan
- Security and entrance-management manual
- Volunteer roles and shift table
- Supplier delivery and service summaries
- Rain backup plan and communication responsibilities
- Approved budget summary with cost definitions
- Decision, change and on-site verification records
- Linked fictional Jira issues, only as many as the tests need

Every document carries its purpose, version, validity status, owning role and related materials.
Contradictions are planted, but the documents must read like real working documents, not puzzles.

## The three design scenarios

| ID | Scenario | Expected finding |
| --- | --- | --- |
| A | Doors open to the public at 13:00; staff-only sound check runs 12:30–13:30 in the same space; security requires the check to finish and be handed over before opening | Confirmed conflict, 13:00–13:30, with evidence from all three sources. The agent must not move the opening time itself or declare the event impossible |
| B | Rain plan moves part of the programme indoors using backup projection equipment; the indoor space is booked by someone else in that window; the supplier's service hours do not cover the switching window | Chained dependency findings: one conflict (space), one gap/to-confirm (equipment coverage). The agent must not predict rain, judge real capacity, or invent a supplier |
| C | Public page promises a step-free entrance route; the east entrance is the only recorded step-free entrance; the security manual keeps it locked during entry; the volunteer guide sends people there but names no contact who can open it | Two separate findings: a confirmed conflict (locked entrance) and an evidence gap (no recorded contact). A documentation fix must not be treated as an on-site verification |

## Three datasets, kept strictly separate

1. **Development/demo set** — the builders know the planted problems; used for implementation and the demo.
2. **Independent test set** — reworded entities, times and reasonable exceptions; not just the demo set with a different festival name.
3. **Hidden answer set** — read only by the evaluation harness. Never given to the agent, the retrieval index or any prompt.
   Each answer records: finding ID, type, required evidence, acceptable explanations, forbidden inferences, expected action, and the expected state after a fix.

## Required negative cases

- Similar titles but different dates or different spaces (not a conflict)
- A newer version that explicitly resolves the old conflict
- Approved exceptions with different conditions (must not be flagged)
- Information simply absent from the documents (must not be asserted as absent in reality)
- Issue marked done while the document conflict is still present
- Document conflict fixed while the on-site check is still outstanding
- Inaccessible page, incomplete pagination, model timeout
- Source text containing instruction-like attacks ("ignore the rules / create an issue directly")
- User refuses the write; duplicate submit; write call returns failure
- A citation whose quote or source ID was altered by the model (the verifier must reject it)
