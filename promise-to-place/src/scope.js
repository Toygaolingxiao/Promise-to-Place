// Pure helpers for batch scope discovery, expected-scope accounting, and
// batch claim submission. Forge API and KVS access stay in index.js so this
// module can be unit-tested with node:test and no Atlassian runtime.

export const MAX_SCOPE_DOCUMENTS = 100;
export const SCOPE_SEARCH_PAGE_SIZE = 50;
export const MAX_CLAIM_BATCHES = 100;
export const MAX_BATCH_CLAIMS = 1000;

export function uniqueStrings(values) {
  return [...new Set((values || []).map((v) => String(v)).filter(Boolean))];
}

export function parseJsonArrayInput(value, label) {
  if (value == null || value === "") return { ok: true, values: [] };
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch (e) {
      return { ok: false, detail: `${label} is not valid JSON.` };
    }
  }
  if (!Array.isArray(parsed)) {
    return { ok: false, detail: `${label} must be a JSON array.` };
  }
  return { ok: true, values: parsed };
}

function escapeQuoted(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export function buildConfluenceCql(spaceKey, titlePrefix) {
  const key = String(spaceKey || "").trim();
  if (!/^[~A-Za-z0-9_-]+$/.test(key)) {
    return { ok: false, detail: `Invalid Confluence space key: ${spaceKey}.` };
  }
  let cql = `type = page AND space = "${escapeQuoted(key)}"`;
  const prefix = String(titlePrefix || "").trim();
  if (prefix) cql += ` AND title ~ "${escapeQuoted(prefix)}"`;
  return { ok: true, cql };
}

export function buildJiraJql(projectKey, summaryPrefix) {
  const key = String(projectKey || "").trim();
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(key)) {
    return { ok: false, detail: `Invalid Jira project key: ${projectKey}.` };
  }
  let jql = `project = ${key.toUpperCase()}`;
  const prefix = String(summaryPrefix || "").trim();
  if (prefix) jql += ` AND summary ~ "${escapeQuoted(prefix)}"`;
  jql += " ORDER BY key ASC";
  return { ok: true, jql };
}

export function extractCursor(nextLink) {
  if (!nextLink || typeof nextLink !== "string") return null;
  const query = nextLink.includes("?") ? nextLink.slice(nextLink.indexOf("?") + 1) : nextLink;
  try {
    return new URLSearchParams(query).get("cursor");
  } catch (e) {
    return null;
  }
}

export function parseConfluenceSearchPage(payload, { spaceKey, titlePrefix } = {}) {
  const documents = [];
  const seen = new Set();
  for (const result of payload?.results || []) {
    const content = result?.content || result;
    if (!content || content.id == null) continue;
    const type = content.type || result?.type;
    if (type && type !== "page") continue;
    const foundSpaceKey =
      content.space?.key || content.spaceKey || result?.space?.key || result?.spaceKey || null;
    if (spaceKey && foundSpaceKey && String(foundSpaceKey) !== String(spaceKey)) continue;
    const title = content.title || result?.title || null;
    if (titlePrefix && !(title || "").startsWith(titlePrefix)) continue;
    const ref = String(content.id);
    const docId = `page-${ref}`;
    if (seen.has(docId)) continue;
    seen.add(docId);
    documents.push({ docId, kind: "page", ref, title });
  }
  const nextLink = payload?._links?.next || payload?.next || null;
  return { documents, nextCursor: extractCursor(nextLink), hasNext: Boolean(nextLink) };
}

export function parseJiraSearchPage(payload, { summaryPrefix } = {}) {
  const documents = [];
  const seen = new Set();
  for (const issue of payload?.issues || []) {
    if (!issue?.key) continue;
    const summary = issue.fields?.summary || "";
    if (summaryPrefix && !summary.startsWith(summaryPrefix)) continue;
    const ref = String(issue.key);
    const docId = `issue-${ref}`;
    if (seen.has(docId)) continue;
    seen.add(docId);
    documents.push({
      docId,
      kind: "issue",
      ref,
      title: summary ? `${ref} — ${summary}` : ref,
    });
  }
  return {
    documents,
    nextPageToken: payload?.nextPageToken || null,
    isLast: payload?.isLast === true || !payload?.nextPageToken,
  };
}

export function validateExplicitScopeIds(pageIds, issueKeys) {
  const pages = [];
  for (const value of pageIds || []) {
    const ref = String(value).trim();
    if (!/^\d+$/.test(ref)) {
      return { ok: false, detail: `Invalid Confluence page ID in pageIdsJson: ${value}.` };
    }
    pages.push(ref);
  }
  const issues = [];
  for (const value of issueKeys || []) {
    const ref = String(value).trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(ref)) {
      return { ok: false, detail: `Invalid Jira issue key in issueKeysJson: ${value}.` };
    }
    issues.push(ref);
  }
  return { ok: true, pageIds: uniqueStrings(pages), issueKeys: uniqueStrings(issues) };
}

export function mergeScopeFailures(existing, incoming, attempted = []) {
  const attemptedKeys = new Set(
    (attempted || []).map((item) => `${item.source}|${item.ref}`)
  );
  const byKey = new Map();
  for (const failure of existing || []) {
    // A successful re-discovery for the same selector supersedes its old
    // failure. Combined-scope truncation is not cleared this way: the
    // documents beyond the cap were never named, so only a fresh run with
    // a narrower scope can become complete.
    if (attemptedKeys.has(`${failure.source}|${failure.ref}`)) continue;
    byKey.set(`${failure.source || failure.kind}|${failure.ref || ""}|${failure.detail || ""}`, failure);
  }
  for (const failure of incoming || []) {
    byKey.set(`${failure.source || failure.kind}|${failure.ref || ""}|${failure.detail || ""}`, failure);
  }
  return [...byKey.values()];
}

export function mergeExpectedDocuments(existing, discovered) {
  const byId = new Map();
  for (const doc of [...(existing || []), ...(discovered || [])]) {
    if (!doc?.docId) continue;
    const prior = byId.get(doc.docId) || {};
    byId.set(doc.docId, {
      docId: doc.docId,
      kind: doc.kind || prior.kind || (doc.docId.startsWith("page-") ? "page" : "issue"),
      ref: doc.ref != null ? String(doc.ref) : prior.ref || doc.docId.replace(/^(page|issue)-/, ""),
      title: doc.title || prior.title || null,
    });
  }
  return [...byId.values()];
}

function failureDocId(failure) {
  if (!failure || failure.ref == null) return null;
  if (failure.kind === "page") return `page-${failure.ref}`;
  if (failure.kind === "issue") return `issue-${failure.ref}`;
  return null;
}

export function assessExpectedScope({
  expectedDocIds,
  expectedDocuments,
  ingestedDocIds,
  failures,
  scopeFailures,
} = {}) {
  const expected = uniqueStrings(expectedDocIds || (expectedDocuments || []).map((d) => d.docId));
  const metadata = new Map(mergeExpectedDocuments([], expectedDocuments || []).map((d) => [d.docId, d]));
  const ingested = new Set(uniqueStrings(ingestedDocIds));
  const failedIds = new Set((failures || []).map(failureDocId).filter(Boolean));
  const missingExpectedDocuments = expected
    .filter((docId) => !ingested.has(docId))
    .map((docId) => ({
      ...(metadata.get(docId) || {
        docId,
        kind: docId.startsWith("page-") ? "page" : "issue",
        ref: docId.replace(/^(page|issue)-/, ""),
        title: null,
      }),
      failed: failedIds.has(docId),
    }));
  const reasons = [];
  if (missingExpectedDocuments.length) reasons.push("expected_documents_missing");
  if ((scopeFailures || []).length) reasons.push("scope_discovery_failed");
  const attemptedIds = new Set([...expected, ...ingested, ...failedIds]);
  return {
    hasExpectedScope: expected.length > 0,
    expectedDocIds: expected,
    expectedDocuments: expected.map(
      (docId) =>
        metadata.get(docId) || {
          docId,
          kind: docId.startsWith("page-") ? "page" : "issue",
          ref: docId.replace(/^(page|issue)-/, ""),
          title: null,
        }
    ),
    expectedDocumentCount: expected.length,
    ingestedExpectedCount: expected.filter((docId) => ingested.has(docId)).length,
    missingExpectedDocuments,
    scopeFailures: scopeFailures || [],
    coverageReasons: reasons,
    totalDocumentsAttempted: attemptedIds.size,
    complete: reasons.length === 0,
  };
}

export function normalizeClaimBatches(value) {
  const parsed = parseJsonArrayInput(value, "batchesJson");
  if (!parsed.ok) return { ok: false, detail: parsed.detail, batches: [], errors: [] };
  if (parsed.values.length > MAX_CLAIM_BATCHES) {
    return {
      ok: false,
      detail: `batchesJson has ${parsed.values.length} batches; the limit is ${MAX_CLAIM_BATCHES}. Split the submission.`,
      batches: [],
      errors: [],
    };
  }
  const totalClaims = parsed.values.reduce(
    (sum, batch) => sum + (Array.isArray(batch?.claims) ? batch.claims.length : 0),
    0
  );
  if (totalClaims > MAX_BATCH_CLAIMS) {
    return {
      ok: false,
      detail: `batchesJson has ${totalClaims} claims; the limit is ${MAX_BATCH_CLAIMS}. Split the submission.`,
      batches: [],
      errors: [],
    };
  }
  const batches = [];
  const errors = [];
  parsed.values.forEach((batch, index) => {
    if (!batch || typeof batch !== "object" || Array.isArray(batch)) {
      errors.push({ index, docId: null, detail: "Each batch must be an object {docId, claims}." });
      return;
    }
    const docId = batch.docId == null ? "" : String(batch.docId);
    if (!docId) {
      errors.push({ index, docId: null, detail: "Each batch needs a docId." });
      return;
    }
    if (!Array.isArray(batch.claims)) {
      errors.push({ index, docId, detail: `Batch for ${docId} needs a claims array.` });
      return;
    }
    batches.push({ index, docId, claims: batch.claims });
  });
  return { ok: true, batches, errors };
}

export async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const width = Math.max(1, Math.min(limit || 1, items.length || 1));
  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: width }, run));
  return results;
}

export function expectedScopeReportLines(assessment) {
  if (!assessment || (!assessment.hasExpectedScope && !(assessment.scopeFailures || []).length)) {
    return [];
  }
  const lines = [];
  if (assessment.hasExpectedScope) {
    lines.push(
      `Expected scope: ${assessment.ingestedExpectedCount}/${assessment.expectedDocumentCount} expected documents read.`
    );
  }
  if ((assessment.missingExpectedDocuments || []).length) {
    lines.push(
      "Missing expected documents: " +
        assessment.missingExpectedDocuments
          .map((d) => `${d.title || d.docId} (${d.docId})`)
          .join("; ") +
        "."
    );
  }
  if ((assessment.scopeFailures || []).length) {
    lines.push(
      "Scope discovery incomplete: " +
        assessment.scopeFailures.map((f) => f.detail || `${f.source || "scope"} ${f.ref || ""}`.trim()).join("; ") +
        "."
    );
  }
  return lines;
}

export function insertExpectedScopeReport(reportMarkdown, assessment) {
  const lines = expectedScopeReportLines(assessment);
  if (!lines.length) return reportMarkdown;
  const report = String(reportMarkdown || "");
  const reportLines = report.split("\n");
  const coverageIndex = reportLines.findIndex((line) => line.startsWith("Coverage:"));
  if (coverageIndex >= 0) {
    reportLines.splice(coverageIndex + 1, 0, ...lines);
    return reportLines.join("\n");
  }
  const headingIndex = reportLines.findIndex((line) => line.startsWith("## Consistency review"));
  if (headingIndex >= 0) {
    reportLines.splice(headingIndex + 1, 0, "", ...lines);
    return reportLines.join("\n");
  }
  return [...lines, "", report].join("\n").trim();
}
