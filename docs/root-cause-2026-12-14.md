# Root-cause analysis — recurring live breakage (2026-12-14)

Owner directive: 抓根因，根本解决. Pattern: every major change ships,
live run breaks in small ways. Instances: B extraction failed x4
(prompt fixes insufficient, server scan root fix); seed false-success
(spaceId param + stub mirrored the wrong API, 27/27 local green);
CSS-grid timeline collapsed live twice (iframe width untested);
vv3 double-v (version formatting at multiple render sites);
scope swallow x2 (PTP-3 as project, then explicit+selector expansion);
v8.11.0 dedupe/entity/B-chain (this fix).

## Systemic causes, ranked

1. **Tests use clean fixtures; live input is a mix.** Gold/scanner claims
   have canonical entity names, one leg each. Live = model claims
   (variant names, duplicate legs, right quote wrong entity) merged with
   server-scan claims. Every checker assumption about identity was
   tested only in the clean world. Evidence: scanner alone = exact 5
   findings; live B = needs-human, A/C duplicated.
2. **Identity had no single owner.** Entity normalization, alias keys,
   claim dedupe keys, scan dedupe keys, finding identity each defined
   locally with different strictness. Scan dedupe (doc+quote) silently
   vetoed legs the checker needed; finding identity included evidence
   sets, so restatements never merged.
3. **Stubs mirror assumed APIs.** Seed stub encoded the same wrong
   parameter the code used; tests proved self-consistency, not the
   platform contract. Same class: CSS grid assumed iframe width,
   version label assumed one format.
4. **Scope contract was prompt-deep.** "Explicit scope" lived in agent
   instructions; server accepted explicit+selector and expanded. Any
   contract only the model enforces will eventually be violated by the
   model.
5. **No pre-deploy gate.** Suites existed but nothing forced running
   all of them, and none replayed live-shaped input.

## Mechanism fixes (this change)

1. Canonical identity layer in core.js: canonicalEntityKey (article,
   repeated-phrase, key-suffix collapse) + dedupeFindings at checker
   output (shape+entity+window, evidence union, proved chain
   supersedes partial, generic restatement dropped). Scan dedupe key
   now doc+quote+type+entity so wrong-entity model claims cannot
   suppress scan legs.
2. Live-shaped regression corpus (test/live-corpus.test.mjs): 8 claim
   mixes x A/B/C (scan-only, model-only, article/repeated-phrase names,
   duplicated legs, room-named service legs) asserting exact finding
   sets, plus scan-merge and scope-contract mixes. 26 tests.
3. Scope contract server-side: explicit IDs in a call drop selectors
   (correction reported); selector-only remains whole-space/project
   opt-in. Contract mixes in corpus.
4. Pre-deploy gate (scripts/pre-deploy-gate.sh): scope+corpus, board,
   manifest checks; non-zero exit blocks deploy. Rule: new live
   breakage adds a corpus mix before the fix, not after.

Residual: stub-vs-platform contract (cause 3) only mitigated by live
verification after deploy; corpus grows with each incident.
