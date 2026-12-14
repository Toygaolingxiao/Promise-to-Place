# v8.11.0 live regression fixes — 2026-12-14

Live evidence (23:39–23:46 JST): A scope ingested 13/13 INCOMPLETE with
duplicate Main Hall findings; B F-2 needs-human "Community Room" instead
of evidence gap; C evidence gap tripled. Board visuals verified good.

Root causes:
1. Scope: explicit page IDs + projectKey in one ingest-scope call expanded
   to the whole project (6 pages + 7 PTP issues = 13). Fix:
   normalizeScopeInputs drops selectors when explicit IDs are named in the
   same call, correction reported; selector-only remains the whole-space/
   project opt-in. Manifest prompt states the rule.
2. B chain: server-scan merge deduped by docId+quote only, so model claims
   quoting the right sentences under the room's name suppressed the scan
   legs naming the kit. Fix: dedupe key is docId+quote+type+entity.
3. Duplicates: no finding-level dedupe. Fix: dedupeFindings at checker
   output — canonical entity (article/repeated-phrase/key-suffix collapse),
   same shape+entity+window merge with evidence union, proved chain
   supersedes partial-chain restatement, generic overlap restating a
   specific finding dropped.

Tests: core 148→153, scope 23→26, board 80, action stubs 34. B mixed
model+scan regression: exactly one dependency finding, evidence gap,
kit-named; exactly one booked-space conflict.
