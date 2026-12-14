// Scope parsing + ingest integrity (workstream 3/3, 2026-12-14).
// Run: npm test  (node --test test/*.test.mjs)
import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeScopeInputs,
  validateExplicitScopeIds,
  buildJiraJql,
  buildConfluenceCql,
  recordScopeIntegrity,
  assessExpectedScope,
  expectedScopeReportLines,
  deriveDocStatus,
  mergeServerScanCandidates,
  normalizeQuoteForDedupe,
} from "../src/scope.js";

// --- The PTP-3 bug: issue-shaped projectKey is never a project selector ---
test("projectKey PTP-3 becomes explicit issue only, with correction", () => {
  const n = normalizeScopeInputs({ projectKey: "PTP-3" });
  assert.equal(n.ok, true);
  assert.equal(n.projectKey, null);
  assert.deepEqual(n.issueKeys, ["PTP-3"]);
  assert.deepEqual(n.explicitDocIds, ["issue-PTP-3"]);
  assert.equal(n.hasSelector, false);
  assert.equal(n.corrections.length, 1);
  assert.match(n.corrections[0].detail, /NOT as the whole PTP project/);
});

test("'Jira issue PTP-3' as projectKey resolves to the explicit issue", () => {
  const n = normalizeScopeInputs({ projectKey: "Jira issue PTP-3" });
  assert.equal(n.ok, true);
  assert.equal(n.projectKey, null);
  assert.deepEqual(n.issueKeys, ["PTP-3"]);
  assert.match(n.corrections[0].detail, /PTP-3/);
});

test("lowercase ptp-3 and real project keys", () => {
  assert.deepEqual(normalizeScopeInputs({ projectKey: "ptp-3" }).issueKeys, ["PTP-3"]);
  const p = normalizeScopeInputs({ projectKey: "ptp" });
  assert.equal(p.projectKey, "PTP");
  assert.equal(p.hasSelector, true);
  assert.equal(p.corrections.length, 0);
});

test("numeric spaceKey becomes explicit page only", () => {
  const n = normalizeScopeInputs({ spaceKey: "123456" });
  assert.equal(n.ok, true);
  assert.equal(n.spaceKey, null);
  assert.deepEqual(n.pageIds, ["123456"]);
  assert.match(n.corrections[0].detail, /page ID, not a space key/);
});

test("issue-shaped spaceKey and junk selectors rejected naming misparse", () => {
  const a = normalizeScopeInputs({ spaceKey: "PTP-3" });
  assert.equal(a.ok, false);
  assert.match(a.detail, /Jira issue key/);
  const b = normalizeScopeInputs({ projectKey: "PTP 3!" });
  assert.equal(b.ok, false);
  assert.match(b.detail, /Invalid Jira project key/);
  const c = normalizeScopeInputs({ spaceKey: "my space" });
  assert.equal(c.ok, false);
  assert.match(c.detail, /Invalid Confluence space key/);
});

test("issueKeysJson project-like token rejected with expansion reason", () => {
  const n = normalizeScopeInputs({ issueKeysJson: '["PTP"]' });
  assert.equal(n.ok, false);
  assert.match(n.detail, /project key, not an issue key/);
  assert.match(n.detail, /whole PTP project/);
  assert.match(n.detail, /projectKey="PTP"/);
});

test("pageIdsJson issue-shaped / issueKeysJson numeric cross-rejected", () => {
  assert.match(normalizeScopeInputs({ pageIdsJson: '["PTP-3"]' }).detail, /issueKeysJson/);
  assert.match(normalizeScopeInputs({ issueKeysJson: '["123"]' }).detail, /pageIdsJson/);
  assert.equal(normalizeScopeInputs({ pageIdsJson: "not json" }).ok, false);
});

test("explicit ids deduped and case-normalized; validateExplicitScopeIds compat", () => {
  const n = normalizeScopeInputs({ pageIds: [123, "123"], issueKeys: ["ptp-3", "PTP-3"] });
  assert.deepEqual(n.pageIds, ["123"]);
  assert.deepEqual(n.issueKeys, ["PTP-3"]);
  assert.deepEqual(validateExplicitScopeIds(["1"], ["PTP-3"]), {
    ok: true, pageIds: ["1"], issueKeys: ["PTP-3"],
  });
  assert.equal(validateExplicitScopeIds([], ["PTP"]).ok, false);
});

test("JQL/CQL builders refuse misparsed selectors (defense in depth)", () => {
  assert.equal(buildJiraJql("PTP-3").ok, false);
  assert.match(buildJiraJql("PTP-3").detail, /swallow every PTP issue/);
  assert.equal(buildJiraJql("PTP").jql, "project = PTP ORDER BY key ASC");
  assert.equal(buildConfluenceCql("123456").ok, false);
  assert.equal(buildConfluenceCql("HL").ok, true);
});

// --- Expected-scope integrity ---
test("selector-only first ingest defines scope, no expansion flag", () => {
  const integrity = recordScopeIntegrity(null, {
    explicitDocIds: [],
    selectorDiscoveredDocIds: ["issue-PTP-1", "issue-PTP-2"],
    priorExpectedDocIds: [],
  });
  assert.deepEqual(integrity.expandedDocIds, []);
  assert.equal(integrity.selectorDiscoveredCount, 2);
  const a = assessExpectedScope({
    expectedDocIds: ["issue-PTP-1", "issue-PTP-2"],
    ingestedDocIds: ["issue-PTP-1", "issue-PTP-2"],
    scopeIntegrity: integrity,
  });
  assert.equal(a.complete, true);
  assert.equal(a.selectorDiscoveredCount, 2);
});

test("explicit + selector expanding beyond explicit is named incomplete", () => {
  const integrity = recordScopeIntegrity(null, {
    explicitDocIds: ["issue-PTP-3"],
    selectorDiscoveredDocIds: ["issue-PTP-1", "issue-PTP-2", "issue-PTP-3"],
    priorExpectedDocIds: [],
  });
  assert.deepEqual(integrity.expandedDocIds, ["issue-PTP-1", "issue-PTP-2"]);
  const a = assessExpectedScope({
    expectedDocIds: ["issue-PTP-1", "issue-PTP-2", "issue-PTP-3"],
    ingestedDocIds: ["issue-PTP-1", "issue-PTP-2", "issue-PTP-3"],
    scopeIntegrity: integrity,
  });
  assert.equal(a.complete, false);
  assert.ok(a.coverageReasons.includes("selector_expanded_scope"));
  assert.match(a.integrityDetails.join(" "), /selector_expanded_scope/);
  assert.match(expectedScopeReportLines(a).join("\n"), /Scope integrity:/);
  assert.match(expectedScopeReportLines(a).join("\n"), /Selector-discovered documents: 3/);
});

test("selector adding beyond previously recorded expectation flags", () => {
  const integrity = recordScopeIntegrity(null, {
    explicitDocIds: [],
    selectorDiscoveredDocIds: ["issue-PTP-9"],
    priorExpectedDocIds: ["issue-PTP-3"],
  });
  assert.deepEqual(integrity.expandedDocIds, ["issue-PTP-9"]);
});

test("naming expanded docs explicitly later clears the flag", () => {
  const first = recordScopeIntegrity(null, {
    explicitDocIds: ["issue-PTP-3"],
    selectorDiscoveredDocIds: ["issue-PTP-1", "issue-PTP-3"],
    priorExpectedDocIds: [],
  });
  const second = recordScopeIntegrity(first, {
    explicitDocIds: ["issue-PTP-1"],
    selectorDiscoveredDocIds: [],
    priorExpectedDocIds: ["issue-PTP-1", "issue-PTP-3"],
  });
  assert.deepEqual(second.expandedDocIds, []);
  assert.deepEqual(second.reasons, []);
});

test("ingested outside expected set is scope_mismatch", () => {
  const a = assessExpectedScope({
    expectedDocIds: ["issue-PTP-3"],
    ingestedDocIds: ["issue-PTP-3", "page-999"],
  });
  assert.equal(a.complete, false);
  assert.ok(a.coverageReasons.includes("scope_mismatch"));
  assert.deepEqual(a.unexpectedIngestedDocIds, ["page-999"]);
});

test("expectedDocIds vs expectedDocuments disagreement is scope_mismatch", () => {
  const a = assessExpectedScope({
    expectedDocIds: ["issue-PTP-3"],
    expectedDocuments: [{ docId: "issue-PTP-4", kind: "issue", ref: "PTP-4" }],
    ingestedDocIds: ["issue-PTP-3"],
  });
  assert.ok(a.coverageReasons.includes("scope_mismatch"));
  assert.match(a.integrityDetails.join(" "), /accounting disagrees/);
});

test("no expected scope: legacy single-doc ingest is not a mismatch", () => {
  const a = assessExpectedScope({ ingestedDocIds: ["page-1"] });
  assert.equal(a.hasExpectedScope, false);
  assert.ok(!a.coverageReasons.includes("scope_mismatch"));
});

// --- docStatus derivation ---
test("confluence archived/draft status is non-current", () => {
  assert.equal(deriveDocStatus({ kind: "page", page: { status: "archived" }, text: "" }).docStatus, "archived");
  assert.equal(deriveDocStatus({ kind: "page", page: { status: "draft" }, text: "" }).docStatus, "draft");
  const cur = deriveDocStatus({ kind: "page", page: { status: "current" }, text: "" });
  assert.equal(cur.docStatus, "current");
  assert.equal(cur.docStatusSource, "confluence-status");
});

test("body Status: superseded header wins over API current", () => {
  const d = deriveDocStatus({
    kind: "page",
    page: { status: "current" },
    text: "Old Programme\nVersion: v2 · Status: superseded · Owner: Comms\nDoors at 12:00.",
  });
  assert.equal(d.docStatus, "superseded");
  assert.equal(d.docStatusSource, "body-status-header");
});

test("prose 'v2 was superseded' does not condemn the current page", () => {
  const d = deriveDocStatus({
    kind: "page",
    page: { status: "current" },
    text: "Version: v3 · Status: current · Owner: Comms\nNote: v2 of this page was superseded on 2026-07-10.",
  });
  assert.equal(d.docStatus, "current");
});

test("unknown status stays current but is recorded", () => {
  const d = deriveDocStatus({ kind: "page", page: {}, text: "Status: snapshot · Owner: X" });
  assert.equal(d.docStatus, "current");
  assert.equal(d.docStatusSource, "unknown-default-current");
  assert.match(d.docStatusDetail, /snapshot/);
  const none = deriveDocStatus({ kind: "page", page: {}, text: "hello" });
  assert.equal(none.docStatus, "current");
  assert.match(none.docStatusDetail, /No status/);
});

test("jira Done workflow status never excludes; archived label does", () => {
  const done = deriveDocStatus({
    kind: "issue",
    issue: { fields: { status: { name: "Done" }, labels: [] } },
  });
  assert.equal(done.docStatus, "current");
  const archived = deriveDocStatus({
    kind: "issue",
    issue: { fields: { status: { name: "Done" }, labels: ["superseded"] } },
  });
  assert.equal(archived.docStatus, "superseded");
  assert.equal(archived.docStatusSource, "jira-label");
});

// --- Server-scan merge ---
const stubBuild = (doc, cand) =>
  doc.text.includes(cand.quote)
    ? { ok: true, claim: { claimId: cand.claimId, docId: doc.docId, quote: cand.quote, type: cand.type } }
    : { ok: false, reason: "quote_not_verbatim" };

test("scan merge dedupes by docId+normalized quote, marks source", () => {
  const docs = [
    { docId: "page-1", title: "A", version: "v1", docStatus: "current", text: "Doors open at 13:00. Hall closes at 21:00." },
    { docId: "issue-PTP-3", title: "B", version: null, docStatus: "superseded", text: "Doors open at 12:00." },
  ];
  const claims = [{ claimId: "C-1", docId: "page-1", type: "x", entity: "Hall", quote: "doors  open at 13:00" }];
  const scanner = (text) =>
    text.includes("13:00")
      ? [{ type: "x", entity: "Hall", quote: "Doors open at 13:00." },
         { type: "x", entity: "Hall", quote: "Hall closes at 21:00." },
         { type: "x", entity: "Hall", quote: "Not in the document." }]
      : [{ type: "x", entity: "Hall", quote: "Doors open at 12:00." }];
  const r = mergeServerScanCandidates({ docs, claims, scanners: [scanner, scanner], buildClaimFn: stubBuild });
  assert.equal(r.added.length, 2);
  assert.ok(r.added.every((c) => c.source === "server-scan"));
  assert.equal(r.added.find((c) => c.docId === "issue-PTP-3").docStatus, "superseded");
  assert.ok(r.duplicates >= 2);
  assert.equal(r.rejected, 2); // non-verbatim candidate, once per scanner pass
});

test("normalizeQuoteForDedupe ignores case/ws/punctuation", () => {
  assert.equal(
    normalizeQuoteForDedupe("  Doors   open at 13:00. "),
    normalizeQuoteForDedupe("doors open at 13 00")
  );
});

// --- Live v8.11.0 regressions ---
test("explicit IDs + projectKey: selector dropped, exact scope kept", () => {
  const n = normalizeScopeInputs({
    pageIdsJson: '["5570561","5603329","5636097","5668865","5537814","5701633"]',
    issueKeysJson: '["PTP-3"]',
    projectKey: "PTP",
  });
  assert.equal(n.ok, true);
  assert.equal(n.projectKey, null);
  assert.equal(n.hasSelector, false);
  assert.equal(n.explicitDocIds.length, 7);
  assert.match(n.corrections.at(-1).detail, /ignored because explicit/);
});

test("selector-only call still expands (whole-project opt-in)", () => {
  const n = normalizeScopeInputs({ projectKey: "PTP" });
  assert.equal(n.projectKey, "PTP");
  assert.equal(n.hasSelector, true);
});

test("scan leg survives model claim quoting same sentence, wrong entity", () => {
  const docs = [{ docId: "page-8", title: "Supplier", version: "v2", docStatus: "current",
    text: "The kit is serviced by a technician, whose contracted hours are 09:00 to 13:00." }];
  const claims = [{ claimId: "C-1", docId: "page-8", type: "service_window", entity: "Community Room",
    quote: "The kit is serviced by a technician, whose contracted hours are 09:00 to 13:00." }];
  const scanner = () => [{ type: "service_window", entity: "backup projection kit",
    quote: "The kit is serviced by a technician, whose contracted hours are 09:00 to 13:00." }];
  const r = mergeServerScanCandidates({ docs, claims, scanners: [scanner], buildClaimFn: stubBuild });
  assert.equal(r.added.length, 1);
  assert.equal(r.duplicates, 0);
});
