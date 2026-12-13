import test from "node:test";
import assert from "node:assert/strict";

import {
  assessExpectedScope,
  buildConfluenceCql,
  buildJiraJql,
  insertExpectedScopeReport,
  mapWithConcurrency,
  mergeExpectedDocuments,
  mergeScopeFailures,
  normalizeClaimBatches,
  parseConfluenceSearchPage,
  parseJiraSearchPage,
  parseJsonArrayInput,
  validateExplicitScopeIds,
} from "../src/scope.js";

test("builds bounded Confluence and Jira scope queries", () => {
  assert.deepEqual(buildConfluenceCql("HLDEMO", "HL Demo"), {
    ok: true,
    cql: 'type = page AND space = "HLDEMO" AND title ~ "HL Demo"',
  });
  assert.deepEqual(buildJiraJql("ptp", "[HL-"), {
    ok: true,
    jql: 'project = PTP AND summary ~ "[HL-" ORDER BY key ASC',
  });
  assert.equal(buildConfluenceCql('HL" OR type = user').ok, false);
  assert.equal(buildJiraJql("PTP OR project = SECRET").ok, false);
});

test("parses Confluence search results defensively and extracts the cursor", () => {
  const parsed = parseConfluenceSearchPage(
    {
      results: [
        {
          content: {
            id: "101",
            type: "page",
            title: "HL Demo 02 — Public programme",
            space: { key: "HLDEMO" },
          },
        },
        { id: 102, type: "page", title: "HL Demo 03 — Venue notes", spaceKey: "HLDEMO" },
        { id: 201, type: "page", title: "HL Demo 99 — Other space", spaceKey: "OTHER" },
        { id: 301, type: "blogpost", title: "HL Demo announcement", spaceKey: "HLDEMO" },
        { id: 401, type: "page", title: "Unrelated", spaceKey: "HLDEMO" },
      ],
      _links: {
        next: "/wiki/rest/api/search?cql=type%20%3D%20page&cursor=abc%3D%3D&limit=50",
      },
    },
    { spaceKey: "HLDEMO", titlePrefix: "HL Demo" }
  );
  assert.deepEqual(
    parsed.documents.map((d) => d.docId),
    ["page-101", "page-102"]
  );
  assert.equal(parsed.nextCursor, "abc==");
  assert.equal(parsed.hasNext, true);
});

test("parses Jira search results and applies the summary prefix", () => {
  const parsed = parseJiraSearchPage(
    {
      issues: [
        { key: "PTP-1", fields: { summary: "[HL-101] Confirm doors" } },
        { key: "PTP-2", fields: { summary: "Unrelated task" } },
      ],
      nextPageToken: "next-token",
      isLast: false,
    },
    { summaryPrefix: "[HL-" }
  );
  assert.deepEqual(parsed.documents, [
    {
      docId: "issue-PTP-1",
      kind: "issue",
      ref: "PTP-1",
      title: "PTP-1 — [HL-101] Confirm doors",
    },
  ]);
  assert.equal(parsed.nextPageToken, "next-token");
  assert.equal(parsed.isLast, false);
});

test("merges expected documents without duplicates and keeps known titles", () => {
  const merged = mergeExpectedDocuments(
    [{ docId: "page-1", kind: "page", ref: "1", title: null }],
    [
      { docId: "page-1", kind: "page", ref: "1", title: "Programme" },
      { docId: "issue-PTP-1", kind: "issue", ref: "PTP-1", title: "PTP-1 — Doors" },
    ]
  );
  assert.deepEqual(merged, [
    { docId: "page-1", kind: "page", ref: "1", title: "Programme" },
    { docId: "issue-PTP-1", kind: "issue", ref: "PTP-1", title: "PTP-1 — Doors" },
  ]);
});

test("missing expected documents make coverage incomplete and are named", () => {
  const assessment = assessExpectedScope({
    expectedDocIds: ["page-1", "page-2", "issue-PTP-1"],
    expectedDocuments: [
      { docId: "page-1", kind: "page", ref: "1", title: "Programme" },
      { docId: "page-2", kind: "page", ref: "2", title: "Security manual" },
      { docId: "issue-PTP-1", kind: "issue", ref: "PTP-1", title: "PTP-1 — Doors" },
    ],
    ingestedDocIds: ["page-1", "issue-PTP-1"],
    failures: [{ kind: "page", ref: "2", detail: "HTTP 403" }],
    scopeFailures: [],
  });
  assert.equal(assessment.complete, false);
  assert.deepEqual(assessment.coverageReasons, ["expected_documents_missing"]);
  assert.equal(assessment.ingestedExpectedCount, 2);
  assert.equal(assessment.expectedDocumentCount, 3);
  assert.equal(assessment.totalDocumentsAttempted, 3);
  assert.deepEqual(assessment.missingExpectedDocuments, [
    {
      docId: "page-2",
      kind: "page",
      ref: "2",
      title: "Security manual",
      failed: true,
    },
  ]);

  const report = insertExpectedScopeReport(
    [
      "## Consistency review — INCOMPLETE",
      "",
      "Coverage: 2/3 documents read; 4 accepted claims; 0 unknown (0%).",
      "",
      "No finding is reported.",
    ].join("\n"),
    assessment
  );
  assert.match(report, /Expected scope: 2\/3 expected documents read\./);
  assert.match(report, /Missing expected documents: Security manual \(page-2\)\./);
});

test("a fully ingested expected scope is complete", () => {
  const assessment = assessExpectedScope({
    expectedDocIds: ["page-1", "issue-PTP-1"],
    ingestedDocIds: ["issue-PTP-1", "page-1"],
    failures: [],
    scopeFailures: [],
  });
  assert.equal(assessment.complete, true);
  assert.deepEqual(assessment.coverageReasons, []);
  assert.deepEqual(assessment.missingExpectedDocuments, []);
  assert.equal(assessment.totalDocumentsAttempted, 2);
});

test("no expected scope keeps the legacy complete verdict", () => {
  const assessment = assessExpectedScope({
    expectedDocIds: [],
    ingestedDocIds: ["page-1"],
    failures: [],
    scopeFailures: [],
  });
  assert.equal(assessment.hasExpectedScope, false);
  assert.equal(assessment.complete, true);
  assert.deepEqual(assessment.coverageReasons, []);
});

test("scope discovery failure is incomplete even when discovered docs were read", () => {
  const assessment = assessExpectedScope({
    expectedDocIds: ["page-1"],
    ingestedDocIds: ["page-1"],
    failures: [],
    scopeFailures: [
      {
        kind: "scope",
        source: "jira-project",
        ref: "PTP",
        detail: "Searching Jira project PTP failed with HTTP 403.",
      },
    ],
  });
  assert.equal(assessment.complete, false);
  assert.deepEqual(assessment.coverageReasons, ["scope_discovery_failed"]);
});

test("normalizes claim batches and reports malformed batches per document", () => {
  const normalized = normalizeClaimBatches(
    JSON.stringify([
      { docId: "page-1", claims: [{ type: "time_use", entity: "Hall", quote: "13:00" }] },
      { claims: [] },
      { docId: "page-2", claims: "not-an-array" },
      null,
    ])
  );
  assert.equal(normalized.ok, true);
  assert.equal(normalized.batches.length, 1);
  assert.equal(normalized.batches[0].docId, "page-1");
  assert.deepEqual(
    normalized.errors.map((e) => [e.index, e.docId]),
    [
      [1, null],
      [2, "page-2"],
      [3, null],
    ]
  );
  assert.equal(normalizeClaimBatches("not json").ok, false);
  assert.equal(normalizeClaimBatches("{}").ok, false);
});

test("parses optional JSON array inputs", () => {
  assert.deepEqual(parseJsonArrayInput(undefined, "pageIdsJson"), { ok: true, values: [] });
  assert.deepEqual(parseJsonArrayInput('["1", 2]', "pageIdsJson"), {
    ok: true,
    values: ["1", 2],
  });
  assert.equal(parseJsonArrayInput("{}", "pageIdsJson").ok, false);
});

test("mapWithConcurrency preserves order and bounds parallelism", async () => {
  let active = 0;
  let maxActive = 0;
  const results = await mapWithConcurrency([30, 5, 20, 1, 10], 2, async (delay, index) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((resolve) => setTimeout(resolve, delay));
    active -= 1;
    return index;
  });
  assert.deepEqual(results, [0, 1, 2, 3, 4]);
  assert.equal(maxActive, 2);
});


test("validates explicit scope IDs before they become expected documents", () => {
  assert.deepEqual(validateExplicitScopeIds(["101", 101], ["ptp-1"]), {
    ok: true,
    pageIds: ["101"],
    issueKeys: ["PTP-1"],
  });
  assert.equal(validateExplicitScopeIds(["101 OR type = user"], []).ok, false);
  assert.equal(validateExplicitScopeIds([], ["PTP-1 OR project = SECRET"]).ok, false);
});

test("successful scope re-discovery clears only that selector's old failure", () => {
  const existing = [
    { kind: "scope", source: "confluence-space", ref: "HLDEMO", detail: "HTTP 403" },
    { kind: "scope", source: "jira-project", ref: "PTP", detail: "HTTP 403" },
    { kind: "scope", source: "combined-scope", ref: "r1", detail: "truncated" },
  ];
  const merged = mergeScopeFailures(existing, [], [
    { source: "confluence-space", ref: "HLDEMO" },
  ]);
  assert.deepEqual(
    merged.map((f) => f.source),
    ["jira-project", "combined-scope"]
  );
});

test("claim batch limits fail before any batch is processed", () => {
  const tooManyBatches = normalizeClaimBatches(
    JSON.stringify(Array.from({ length: 101 }, (_, i) => ({ docId: `page-${i}`, claims: [] })))
  );
  assert.equal(tooManyBatches.ok, false);
  const tooManyClaims = normalizeClaimBatches(
    JSON.stringify([{ docId: "page-1", claims: Array.from({ length: 1001 }, () => ({})) }])
  );
  assert.equal(tooManyClaims.ok, false);
});
