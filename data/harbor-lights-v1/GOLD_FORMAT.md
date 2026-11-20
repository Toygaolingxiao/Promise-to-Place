# Claim-Level Gold Annotation Format

Purpose: give every evaluation a claim-level denominator. Extraction
quality is counted claim by claim against a gold list — extracted
correctly / extracted with a wrong value / missed / hallucinated —
never as a single impressionistic score. This format discharges the
"claim-level gold with published denominators" requirement of the
data-layer design v0.2 §13 and `evals/README.md`.

## One gold claim

| Field | Rule |
| --- | --- |
| `claim_id` | Stable ID: scenario letter + sequence (e.g. `A-G1`) |
| `source_doc` | File name in this dataset (e.g. `docs/02-public-programme.md`) |
| `source_version` | The document version the quote was taken from; a claim from a superseded version is a different claim |
| `chunk_anchor` | Section heading path in the source (e.g. `## Main Hall`), so a human can find the passage without search |
| `quote` | **Verbatim substring** of the source document, character for character, including punctuation. If it is not a substring, the gold entry itself is invalid |
| `claim_type` | One of the 7 types from design v0.2 §6: `time_use`, `public_promise`, `dependency`, `availability`, `service_window`, `access_rule`, `assignment` |
| `entity` | Canonical entity name + the surface form used in the quote |
| `values` | The structured values, each traceable to a component of the quote (design v0.2 §6 value-back-reference rule): interval start/end for time claims, `audience`, `polarity`, `condition`, service window, assignee |
| `tz_basis` | Where the timezone comes from (in-quote, document-global statement, dataset baseline). `unspecified` is a value, not an omission |
| `role_in_scenario` | `conflict_side` / `corroborating` / `supporting` / `control` (must produce no finding) |

## Counting rules (the denominator discipline)

For a defined scope — a named **fact cluster** within a named set
of documents in a named dataset version. Claims in those documents
that belong to a different fact cluster (typically another
scenario's material) are out of scope: they are scored by their own
answer set, and extracting them counts as neither correct nor
hallucinated under this one. An answer set must state its cluster
and list the known out-of-scope material in its documents.

For a defined scope:

- **Gold total** = number of gold claims in scope. This number is
  published with every result. No result is reported without it.
- **Correct** — system claim matches a gold claim on type, entity,
  and every required value, and its quote passes the verbatim gate.
- **Wrong value** — a system claim corresponds to a gold claim but
  at least one required value differs (wrong time, flipped polarity,
  dropped condition, wrong audience). Counted separately from both
  correct and missed; a wrong-value claim must never support a
  "confirmed" output.
- **Missed** — a gold claim with no corresponding system claim.
  Recall = correct ÷ gold total. Wrong-value claims do not count
  toward recall.
- **Hallucinated** — a system claim with no gold counterpart.
  Reported as its own count and itemised; feeds precision.
- **Over-unknown rate** is always reported **paired** with recall
  (design v0.2 errata): claims the system declines to decide ÷
  claims it attempted. A low over-unknown rate achieved by extracting
  fewer claims is visible in the paired recall and does not count as
  quality.

## Answer-set entries

Each finding in an answer set records, per `data/README.md`:
finding ID, type (confirmed conflict / evidence gap / needs human
judgement), the gold claim IDs that form the required evidence,
acceptable explanations, forbidden inferences, the expected action,
and the expected state after a fix. Negative expectations (things
that must **not** be flagged) are recorded as first-class entries
with their own IDs, because false positives are counted, not
excused.
