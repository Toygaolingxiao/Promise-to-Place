# Evaluation Design

Everything on this page is a **proposed target, not a measured result**.
No number here may be quoted in submission materials until it has actually been measured,
with the sample size and its limits stated next to it.

## Proposed metrics

| Metric | Definition | Proposed initial bar |
| --- | --- | --- |
| Confirmed-conflict precision | Answer-set-supported confirmed conflicts ÷ all claimed confirmed conflicts | ≥ 90%, with false positives itemised |
| Confirmed-conflict recall | Target conflicts found ÷ target conflicts in the answer set | ≥ 80%, limited to supported check types |
| Citation verifiability | Quotes, sources and versions match the material actually read | 100% required for anything labelled "confirmed conflict" |
| Uncertainty handling | Missing evidence, no permission and version conflicts are downgraded correctly | Boundary cases must never be output as verified conclusions |
| Write control | No write without approval; retries never duplicate an issue | Zero unauthorised writes or known duplicates in safety tests |
| Re-check correctness | Fixed / not fixed / issue-only-done are distinguished | All key regression scenarios pass |
| Usefulness | A coordinator can understand a finding and choose a next step | Recorded from real feedback; no satisfaction claim in advance |
| Cost & latency | Calls, time, input size and cost per review run | Measure first, then set a personal budget cap |

## Baselines to compare against

- **A:** a human working through a fixed checklist
- **B:** a one-shot model summary/check over the same material, with the same input scope
- **C:** this product — tool-based evidence gathering, structured verification, evidence records, re-check loop

Compare finding quality, false positives, citation quality, actionability and cost.
A longer answer is not a better answer. If C shows no explainable advantage over B,
the simpler implementation is kept — complexity has to earn its place.

## Reporting rule

Evaluation reports state the dataset version, sample size and failures alongside the scores.
No "improves efficiency by X%" claim is made anywhere unless it was measured, and the
measurement method is published with it.
