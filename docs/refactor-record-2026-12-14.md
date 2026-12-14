# Full refactor record — 2026-12-14

Owner authorized a complete refactor ("处处漏风这就不是小修小补…允许进行完全重构")
after the strict critique. Three leaky layers rebuilt; checker semantics, gold
finding shapes, closure loop, seed, approval tokens, monitor and scopes kept.

## 1. Evidence board rendering layer (static/src/app.js, styles.css)
- Rewritten in six labelled sections: strings/i18n, format helpers, SVG
  measure/wrap, domain classification, components (verdict, coverage,
  figures A/B/C, leg ledgers, evidence, finding, empty, rail), state/render.
  DOM access confined to bootstrap; @forge/bridge via dynamic import so pure
  renderers are node-testable.
- versionLabel() is the single source of truth for version rendering
  (3/"v3"/"page v2"/"Version: v3"/null, even "vv3" collapse) — the vv3 class
  is dead and test-asserted absent outside that function.
- SVG text measurement + wrapping (CJK-aware, shrink to 10px floor, never
  ellipsise): figure labels wrap and rows grow — truncation class dead.
- Evidence hierarchy: rule/prohibiting quote first, >3 quotes fold behind
  details. Empty state is the judge path: hook, red-overlap motif,
  per-product note with heading, steps, copyable prompt.
- EN/JA key parity test-enforced; semantic colour test-audited (red only
  confirmed, green only complete dot, active run ink); single column ≤920px;
  ink-3 contrast 5.10:1; 180ms motion with reduced-motion respect;
  focus-visible. Deleted dead code and an unclosed reduced-motion media
  block that had swallowed figure CSS. Identity kept: cream, serif,
  hairlines, no cards/shadows/score.

## 2. Extraction reliability (src/core.js)
- scanLegCandidates(text): server-first deterministic leg extraction for all
  three shapes (time overlap, dependency/service window, access promise),
  emitted as candidate claims through the same verbatim quote gate; model
  claims augment, never gatekeep chain completeness. B F-2 no longer
  depends on model luck. General patterns, no demo literals (grep-verified);
  segmentation handles prose, lists and pipe table rows; quotes are exact
  slices of source text. scanServiceWindowCandidates kept as wrapper.
- parseClaimSemantics/parseAccessRule/audience lexicon broadened generically
  with false-positive discipline tested (negated booking is not a documented
  arrangement; scheduled start is not an arrangement).
- Scanner alone over the 12 Harbor Lights docs: 22 claims, 0 unknown,
  exactly the five expected findings (A confirmed; B confirmed+gap;
  C confirmed+gap), no extras. Invented-name tests prove generality.

## 3. Scope parsing + ingest integrity (src/scope.js, src/index.js)
- normalizeScopeInputs: projectKey="PTP-3"/"Jira issue PTP-3" becomes the
  explicit issue only, never the whole project; numeric spaceKey becomes
  the explicit page; corrections returned and relayed (manifest rule 10).
  issueKeysJson:["PTP"] rejected with reason. JQL/CQL builders refuse
  misparsed selectors as defense in depth.
- Expected-scope integrity persisted at ingest: selector expanding beyond
  explicit/previously recorded scope → selector_expanded_scope; ingested
  outside expected → scope_mismatch. Both force incomplete with named
  reasons in coverage, ingest result and report; recheck closure blocks.
- docStatus derived (Confluence status/body Status header, Jira archived
  signals), no longer hardcoded current; non-current claims excluded by
  checker; unknown recorded as unknown-default-current.
- Server scan runs over all ingested docs in runChecks, deduped against
  model claims by docId+normalized quote, source="server-scan", stats in
  coverage.serverScan.

## Tests
- Core: 94/94 → 148/148. Board: 80/80. Scope: 23/23. Action stubs: 34/34.

## Residual risks
- Visual pixels at 800/1000/1280px in real iframe not yet eyeballed.
- Scanner entity registry is per-document; cross-document short forms cap
  at needs-human honestly. Unattributed call-out with no contracted-hours
  line in the doc will not join a chain.
- Intentional explicit+selector combined scope reads incomplete until
  expanded documents are named explicitly (deliberate).
- Live A/B/C + closure verification still owed after deploy.
