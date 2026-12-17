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

// ---------------------------------------------------------------------------
// Scope-input shapes. The live failure this guards: "Jira issue PTP-3" was
// parsed upstream as projectKey=PTP, so ingest swallowed every PTP issue
// and coverage went incomplete with the cause invisible. An issue-key-
// shaped token is therefore NEVER a project selector on the server, and a
// numeric token is never a space selector: both are reclassified as the
// explicit document they name, with the correction reported back.
// ---------------------------------------------------------------------------
export const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]*-\d+$/;
export const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9_]*$/;
export const PAGE_ID_PATTERN = /^\d+$/;
export const SPACE_KEY_PATTERN = /^[~A-Za-z0-9_-]+$/;

function embeddedIssueKeys(value) {
  return uniqueStrings(
    (String(value || "").toUpperCase().match(/[A-Z][A-Z0-9_]*-\d+/g) || [])
  );
}

function asInputArray(value, label) {
  if (value == null || value === "") return { ok: true, values: [] };
  if (Array.isArray(value)) return { ok: true, values: value };
  return parseJsonArrayInput(value, label);
}

// Normalize every scope selector/explicit-id input in one place.
// Accepts {spaceKey, projectKey, pageIds, issueKeys} or the action-input
// spellings {pageIdsJson, issueKeysJson}; id lists may be arrays or JSON
// strings. Returns {ok, spaceKey, projectKey, pageIds, issueKeys,
// explicitDocIds, hasExplicit, hasSelector, corrections} or
// {ok:false, detail} where detail names the misparse and the fix.
export function normalizeScopeInputs(input = {}) {
  const corrections = [];
  let spaceKey = input.spaceKey == null ? "" : String(input.spaceKey).trim();
  let projectKey = input.projectKey == null ? "" : String(input.projectKey).trim();

  const pageIdsIn = asInputArray(
    input.pageIds !== undefined ? input.pageIds : input.pageIdsJson,
    "pageIdsJson"
  );
  if (!pageIdsIn.ok) return { ok: false, detail: pageIdsIn.detail, corrections };
  const issueKeysIn = asInputArray(
    input.issueKeys !== undefined ? input.issueKeys : input.issueKeysJson,
    "issueKeysJson"
  );
  if (!issueKeysIn.ok) return { ok: false, detail: issueKeysIn.detail, corrections };

  const pageIds = [];
  for (const value of pageIdsIn.values) {
    const ref = String(value).trim();
    if (PAGE_ID_PATTERN.test(ref)) {
      pageIds.push(ref);
    } else if (ISSUE_KEY_PATTERN.test(ref.toUpperCase())) {
      return {
        ok: false,
        corrections,
        detail: `Invalid Confluence page ID in pageIdsJson: ${value}. "${ref}" is shaped like a Jira issue key, not a numeric page ID; pass it in issueKeysJson instead. Nothing was ingested.`,
      };
    } else {
      return {
        ok: false,
        corrections,
        detail: `Invalid Confluence page ID in pageIdsJson: ${value}. Page IDs are numeric (for example "123456"); a space key belongs in spaceKey. Nothing was ingested.`,
      };
    }
  }

  const issueKeys = [];
  for (const value of issueKeysIn.values) {
    const ref = String(value).trim().toUpperCase();
    if (ISSUE_KEY_PATTERN.test(ref)) {
      issueKeys.push(ref);
    } else if (PROJECT_KEY_PATTERN.test(ref)) {
      return {
        ok: false,
        corrections,
        detail: `Invalid Jira issue key in issueKeysJson: ${value}. "${ref}" is shaped like a Jira project key, not an issue key; treating it as an issue would silently expand the review to the whole ${ref} project. Pass projectKey="${ref}" explicitly if the whole project is in scope, or name issue keys such as "${ref}-1". Nothing was ingested.`,
      };
    } else if (PAGE_ID_PATTERN.test(ref)) {
      return {
        ok: false,
        corrections,
        detail: `Invalid Jira issue key in issueKeysJson: ${value}. "${ref}" is numeric, like a Confluence page ID; pass it in pageIdsJson instead. Nothing was ingested.`,
      };
    } else {
      return {
        ok: false,
        corrections,
        detail: `Invalid Jira issue key in issueKeysJson: ${value}. Issue keys look like "PTP-3" (project key, hyphen, number). Nothing was ingested.`,
      };
    }
  }

  if (projectKey) {
    const upper = projectKey.toUpperCase();
    if (ISSUE_KEY_PATTERN.test(upper)) {
      // The PTP-3 bug: never let an issue key act as a project selector.
      issueKeys.push(upper);
      corrections.push({
        field: "projectKey",
        from: projectKey,
        to: upper,
        detail: `projectKey "${projectKey}" is a Jira issue key, not a project key; it was treated as the explicit issue ${upper} only, NOT as the whole ${upper.split("-")[0]} project.`,
      });
      projectKey = "";
    } else if (PROJECT_KEY_PATTERN.test(upper)) {
      projectKey = upper;
    } else {
      const embedded = embeddedIssueKeys(projectKey);
      if (embedded.length === 1) {
        issueKeys.push(embedded[0]);
        corrections.push({
          field: "projectKey",
          from: projectKey,
          to: embedded[0],
          detail: `projectKey "${projectKey}" names the Jira issue ${embedded[0]}; it was treated as that explicit issue only, NOT as the whole ${embedded[0].split("-")[0]} project.`,
        });
        projectKey = "";
      } else {
        return {
          ok: false,
          corrections,
          detail: `Invalid Jira project key: ${projectKey}. A project key looks like "PTP" (letters, digits, underscores, no hyphen-number suffix); an issue key such as "PTP-3" belongs in issueKeysJson. Nothing was ingested.`,
        };
      }
    }
  }

  if (spaceKey) {
    if (PAGE_ID_PATTERN.test(spaceKey)) {
      pageIds.push(spaceKey);
      corrections.push({
        field: "spaceKey",
        from: spaceKey,
        to: spaceKey,
        detail: `spaceKey "${spaceKey}" is numeric, so it is a Confluence page ID, not a space key; it was treated as the explicit page ${spaceKey} only, NOT as a whole space.`,
      });
      spaceKey = "";
    } else if (ISSUE_KEY_PATTERN.test(spaceKey.toUpperCase())) {
      return {
        ok: false,
        corrections,
        detail: `Invalid Confluence space key: ${spaceKey}. "${spaceKey.toUpperCase()}" is shaped like a Jira issue key, not a space key; pass it in issueKeysJson instead. Nothing was ingested.`,
      };
    } else if (!SPACE_KEY_PATTERN.test(spaceKey)) {
      return {
        ok: false,
        corrections,
        detail: `Invalid Confluence space key: ${spaceKey}. A space key looks like "HL" (letters, digits, hyphens, underscores); a numeric page ID belongs in pageIdsJson. Nothing was ingested.`,
      };
    }
  }

  const uniquePageIds = uniqueStrings(pageIds);
  const uniqueIssueKeys = uniqueStrings(issueKeys);
  // Explicit ids are the exact scope the user named. A selector in the
  // same call is the model re-deriving a container from those ids (live
  // failure: 6 named pages + projectKey "PTP" ingested 13 documents).
  // The selector is dropped, never expanded, and the correction is
  // reported. Whole-space/project review stays available as a
  // selector-only call, which is the separate opt-in.
  if ((uniquePageIds.length || uniqueIssueKeys.length) && (spaceKey || projectKey)) {
    for (const [field, value] of [["spaceKey", spaceKey], ["projectKey", projectKey]]) {
      if (!value) continue;
      corrections.push({
        field,
        from: value,
        to: null,
        detail: `${field} "${value}" was ignored because explicit document IDs were named in the same call; the review scope is exactly those named documents, not the whole ${field === "spaceKey" ? "space" : "project"}. Pass the selector alone, with no explicit IDs, for a whole-${field === "spaceKey" ? "space" : "project"} review.`,
      });
    }
    spaceKey = "";
    projectKey = "";
  }
  return {
    ok: true,
    spaceKey: spaceKey || null,
    projectKey: projectKey || null,
    pageIds: uniquePageIds,
    issueKeys: uniqueIssueKeys,
    explicitDocIds: [
      ...uniquePageIds.map((id) => `page-${id}`),
      ...uniqueIssueKeys.map((key) => `issue-${key}`),
    ],
    hasExplicit: uniquePageIds.length + uniqueIssueKeys.length > 0,
    hasSelector: Boolean(spaceKey || projectKey),
    corrections,
  };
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
  if (PAGE_ID_PATTERN.test(key)) {
    return {
      ok: false,
      detail: `Invalid Confluence space key: ${spaceKey}. "${key}" is numeric, so it is a page ID, not a space key; pass it in pageIdsJson instead of searching a space.`,
    };
  }
  if (!SPACE_KEY_PATTERN.test(key)) {
    return { ok: false, detail: `Invalid Confluence space key: ${spaceKey}.` };
  }
  let cql = `type = page AND space = "${escapeQuoted(key)}"`;
  const prefix = String(titlePrefix || "").trim();
  if (prefix) cql += ` AND title ~ "${escapeQuoted(prefix)}"`;
  return { ok: true, cql };
}

export function buildJiraJql(projectKey, summaryPrefix) {
  const key = String(projectKey || "").trim();
  if (ISSUE_KEY_PATTERN.test(key.toUpperCase())) {
    return {
      ok: false,
      detail: `Invalid Jira project key: ${projectKey}. "${key.toUpperCase()}" is an issue key, not a project key; searching it as a project would swallow every ${key.toUpperCase().split("-")[0]} issue. Pass it in issueKeysJson instead.`,
    };
  }
  if (!PROJECT_KEY_PATTERN.test(key.toUpperCase())) {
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

// Kept for existing callers; normalizeScopeInputs is the full entry point
// (it also reclassifies selector fields). Error details name the misparse.
export function validateExplicitScopeIds(pageIds, issueKeys) {
  const normalized = normalizeScopeInputs({ pageIds: pageIds || [], issueKeys: issueKeys || [] });
  if (!normalized.ok) return { ok: false, detail: normalized.detail };
  return { ok: true, pageIds: normalized.pageIds, issueKeys: normalized.issueKeys };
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


// Declare explicitly named documents into a run's expected scope. Every
// ingest path that names a document — batch or single — must go through
// here, so expected scope is the union of everything declared, across
// products and across split calls. Mutates and returns the run.
export function declareExplicitDocuments(run, documents) {
  const docs = mergeExpectedDocuments([], documents || []);
  if (!docs.length) return run;
  const priorExpectedDocIds = [...(run.expectedDocIds || [])];
  run.expectedDocuments = mergeExpectedDocuments(run.expectedDocuments || [], docs);
  run.expectedDocIds = run.expectedDocuments.map((d) => d.docId);
  run.scopeIntegrity = recordScopeIntegrity(run.scopeIntegrity, {
    explicitDocIds: docs.map((d) => d.docId),
    selectorDiscoveredDocIds: [],
    priorExpectedDocIds,
  });
  return run;
}

export function assessExpectedScope({
  expectedDocIds,
  expectedDocuments,
  ingestedDocIds,
  failures,
  scopeFailures,
  explicitDocIds,
  selectorDiscoveredDocIds,
  scopeIntegrity,
} = {}) {
  const rawExpected = uniqueStrings(expectedDocIds || (expectedDocuments || []).map((d) => d.docId));
  const metadata = new Map(mergeExpectedDocuments([], expectedDocuments || []).map((d) => [d.docId, d]));
  const ingested = new Set(uniqueStrings(ingestedDocIds));
  const failedIds = new Set((failures || []).map(failureDocId).filter(Boolean));
  const integrity = scopeIntegrity || {};
  const explicit = uniqueStrings(explicitDocIds || integrity.explicitDocIds || []);
  // Invariant: explicitly named documents ARE declared scope, whichever
  // action named them (batch ingest-scope, or a single page/issue ingest
  // in a split call — live Scene A: 6 pages batched + PTP-3 single).
  // Expected therefore always includes explicit; only ingested documents
  // named by NEITHER are outside scope.
  const expected = uniqueStrings([...rawExpected, ...explicit]);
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
  // Integrity: selector expansion beyond a named scope, documents
  // ingested outside the expected set, and expectedDocIds disagreeing
  // with expectedDocuments are named incompleteness, never silent.
  const selectorDiscovered = uniqueStrings(
    selectorDiscoveredDocIds || integrity.selectorDiscoveredDocIds || []
  );
  const explicitSet = new Set(explicit);
  const expandedDocIds = uniqueStrings([
    ...(integrity.expandedDocIds || []),
    ...(explicit.length
      ? selectorDiscovered.filter((docId) => !explicitSet.has(docId))
      : []),
  ]).filter((docId) => !explicitSet.has(docId));
  const expectedSet = new Set(expected);
  const unexpectedIngestedDocIds = expected.length
    ? [...ingested].filter((docId) => !expectedSet.has(docId))
    : [];
  const documentIds = uniqueStrings((expectedDocuments || []).map((d) => d.docId));
  // expectedDocuments metadata may lag explicit declarations (single
  // ingest declares before its title is known); that is not a mismatch.
  // Metadata naming a document outside expected+explicit is.
  const accountingMismatch =
    expected.length > 0 &&
    documentIds.length > 0 &&
    documentIds.some((docId) => !expectedSet.has(docId));
  const integrityDetails = [...(integrity.details || [])];
  if (expandedDocIds.length && !integrityDetails.length) {
    integrityDetails.push(
      `A space/project selector discovered ${expandedDocIds.length} document(s) beyond the explicitly named scope (${expandedDocIds.slice(0, 10).join(", ")}${expandedDocIds.length > 10 ? ", …" : ""}); coverage is incomplete (selector_expanded_scope) until they are named explicitly or the scope is re-run as a selector-only review.`
    );
  }
  if (unexpectedIngestedDocIds.length) {
    integrityDetails.push(
      `${unexpectedIngestedDocIds.length} ingested document(s) are outside the expected scope (${unexpectedIngestedDocIds.slice(0, 10).join(", ")}${unexpectedIngestedDocIds.length > 10 ? ", …" : ""}); coverage is incomplete (scope_mismatch) until the expected scope names them.`
    );
  }
  if (accountingMismatch) {
    integrityDetails.push(
      "Expected-scope accounting disagrees: expectedDocIds and expectedDocuments name different document sets (scope_mismatch)."
    );
  }
  const reasons = [];
  if (missingExpectedDocuments.length) reasons.push("expected_documents_missing");
  if ((scopeFailures || []).length) reasons.push("scope_discovery_failed");
  if (expandedDocIds.length) reasons.push("selector_expanded_scope");
  if (unexpectedIngestedDocIds.length || accountingMismatch) reasons.push("scope_mismatch");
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
    explicitDocIds: explicit,
    selectorDiscoveredDocIds: selectorDiscovered,
    selectorDiscoveredCount: selectorDiscovered.length,
    expandedDocIds,
    unexpectedIngestedDocIds,
    scopeMismatchDocIds: unexpectedIngestedDocIds,
    integrityDetails,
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
  if (
    !assessment ||
    (!assessment.hasExpectedScope &&
      !(assessment.scopeFailures || []).length &&
      !(assessment.integrityDetails || []).length &&
      !(assessment.nonCurrentDocuments || []).length)
  ) {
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
  for (const detail of assessment.integrityDetails || []) {
    lines.push(`Scope integrity: ${detail}`);
  }
  if ((assessment.selectorDiscoveredCount || 0) > 0) {
    lines.push(
      `Selector-discovered documents: ${assessment.selectorDiscoveredCount} (space/project search).`
    );
  }
  if ((assessment.nonCurrentDocuments || []).length) {
    lines.push(
      "Non-current documents excluded from checks: " +
        assessment.nonCurrentDocuments
          .map((d) => `${d.title || d.docId} (${d.docId}, ${d.docStatus})`)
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

// ---------------------------------------------------------------------------
// Expected-scope integrity. A selector (space/project search) may define
// the scope on its own, but it must never silently EXPAND a scope the
// caller already named: explicit ids in the same call, or expectedDocIds
// recorded by an earlier ingest. Expansion is recorded at ingest time
// (recordScopeIntegrity) and surfaces in coverage as
// selector_expanded_scope; documents ingested outside the expected set,
// or expectedDocIds/expectedDocuments disagreeing, surface as
// scope_mismatch. Naming the expanded documents explicitly in a later
// ingest clears the expansion flag — the caller has then owned them.
// ---------------------------------------------------------------------------
export function recordScopeIntegrity(previous, {
  explicitDocIds,
  selectorDiscoveredDocIds,
  priorExpectedDocIds,
} = {}) {
  const prev = previous || {};
  const explicit = uniqueStrings([...(prev.explicitDocIds || []), ...(explicitDocIds || [])]);
  const selectorDiscovered = uniqueStrings([
    ...(prev.selectorDiscoveredDocIds || []),
    ...(selectorDiscoveredDocIds || []),
  ]);
  const priorExpected = uniqueStrings(priorExpectedDocIds || []);
  const baseline = new Set([...explicit, ...priorExpected]);
  const selectorThisCall = uniqueStrings(selectorDiscoveredDocIds || []);
  const expandedThisCall =
    explicit.length || priorExpected.length
      ? selectorThisCall.filter((docId) => !baseline.has(docId))
      : [];
  const explicitSet = new Set(explicit);
  const expandedDocIds = uniqueStrings([
    ...(prev.expandedDocIds || []),
    ...expandedThisCall,
  ]).filter((docId) => !explicitSet.has(docId));
  return {
    explicitDocIds: explicit,
    selectorDiscoveredDocIds: selectorDiscovered,
    selectorDiscoveredCount: selectorDiscovered.length,
    expandedDocIds,
    reasons: expandedDocIds.length ? ["selector_expanded_scope"] : [],
    details: expandedDocIds.length
      ? [
          `A space/project selector discovered ${expandedDocIds.length} document(s) beyond the explicitly named / previously expected scope (${expandedDocIds.slice(0, 10).join(", ")}${expandedDocIds.length > 10 ? ", …" : ""}). They were ingested, but coverage stays incomplete (selector_expanded_scope) until they are named explicitly or the scope is re-run as a selector-only review.`,
        ]
      : [],
  };
}

// ---------------------------------------------------------------------------
// Document currency. docStatus was hardcoded "current", so a superseded or
// archived page's claims checked as if live (core excludes any claim whose
// docStatus is not "current"). Derive it from the fetch response instead:
// Confluence page status (current/archived/draft/trashed/historical/…),
// an explicit "Status: superseded|archived|…" header line in the body, and
// Jira archived/superseded signals (labels / status name). Jira workflow
// status (Done, To Do, …) is NOT currency and never excludes an issue.
// Unknown stays "current" but the source is recorded, never silent.
// Any non-current signal wins over a "current" one; both are recorded.
// ---------------------------------------------------------------------------
const NON_CURRENT_STATUSES = new Set([
  "superseded", "archived", "archive", "obsolete", "retired", "withdrawn",
  "draft", "trashed", "deleted", "historical", "deprecated", "replaced",
]);
const CURRENT_STATUSES = new Set(["current", "approved", "published", "active", "live"]);

function classifyStatusWord(word) {
  const w = String(word || "").trim().toLowerCase().replace(/[^a-z-]/g, "");
  if (!w) return null;
  if (NON_CURRENT_STATUSES.has(w)) return { docStatus: w, raw: w };
  if (CURRENT_STATUSES.has(w)) return { docStatus: "current", raw: w };
  return { docStatus: "current", raw: w, unknown: true };
}

export function deriveDocStatus({ kind, page, issue, text } = {}) {
  const signals = [];
  if (kind === "page" || page) {
    const apiStatus = page?.status || page?.version?.status || null;
    if (apiStatus) signals.push({ source: "confluence-status", ...classifyStatusWord(apiStatus) });
    // Explicit header line only ("Status: superseded · Owner: …"). A prose
    // mention such as "v2 was superseded on …" must not condemn the
    // current page that replaced it.
    const header = String(text || "").match(/(?:^|\n)\s*(?:Version:[^\n·|]*[·|]\s*)?Status:\s*([A-Za-z][A-Za-z-]*)/i)
      || String(text || "").match(/Status:\s*([A-Za-z][A-Za-z-]*)\s*(?:[·|]|$)/im);
    if (header) signals.push({ source: "body-status-header", ...classifyStatusWord(header[1]) });
  }
  if (kind === "issue" || issue) {
    const fields = issue?.fields || {};
    if (issue?.archived === true || fields.archived === true || issue?.isArchived === true) {
      signals.push({ source: "jira-archived-flag", docStatus: "archived", raw: "archived" });
    }
    for (const label of fields.labels || []) {
      const classified = classifyStatusWord(label);
      if (classified && NON_CURRENT_STATUSES.has(classified.raw)) {
        signals.push({ source: "jira-label", ...classified });
      }
    }
    const statusName = fields.status?.name || null;
    const classified = statusName ? classifyStatusWord(statusName) : null;
    if (classified && NON_CURRENT_STATUSES.has(classified.raw)) {
      signals.push({ source: "jira-status-name", ...classified });
    } else if (statusName) {
      // Workflow state recorded for provenance; it does not decide currency.
      signals.push({ source: "jira-workflow-status", docStatus: "current", raw: String(statusName), unknown: true });
    }
  }
  const nonCurrent = signals.find((s) => s.docStatus !== "current");
  if (nonCurrent) {
    return {
      docStatus: nonCurrent.docStatus,
      docStatusSource: nonCurrent.source,
      docStatusDetail: `Marked ${nonCurrent.docStatus} from ${nonCurrent.source} ("${nonCurrent.raw}"); its claims are excluded from checks. Signals: ${signals.map((s) => `${s.source}=${s.raw}`).join(", ")}.`,
    };
  }
  const known = signals.find((s) => !s.unknown);
  if (known) {
    return {
      docStatus: "current",
      docStatusSource: known.source,
      docStatusDetail: `Current per ${known.source} ("${known.raw}").`,
    };
  }
  return {
    docStatus: "current",
    docStatusSource: "unknown-default-current",
    docStatusDetail: signals.length
      ? `No currency signal decided this document (saw ${signals.map((s) => `${s.source}=${s.raw}`).join(", ")}); treated as current.`
      : "No status/version currency signal was present in the fetch response; treated as current.",
  };
}

// ---------------------------------------------------------------------------
// Server-scan merge for runChecks: scanner candidates for EVERY ingested
// document merge with model-submitted claims, deduped by
// docId + normalized quote (case/whitespace/punctuation-insensitive), each
// accepted claim marked source="server-scan" and passed through the same
// verbatim quote gate (buildClaimFn) as model claims. Pure given the
// scanner and builder functions, so it is unit-testable with stubs.
// ---------------------------------------------------------------------------
export function normalizeQuoteForDedupe(quote) {
  return String(quote || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[“”"']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function mergeServerScanCandidates({ docs, claims, scanners, buildClaimFn } = {}) {
  const existing = claims || [];
  // Dedupe by document + quote + type + entity, NOT quote alone: a model
  // claim quoting the right sentence under the wrong entity ("Community
  // Room" for the projection kit's service window) must not suppress the
  // server-scan leg that names the entity correctly — that suppression
  // is what kept the B chain at needs-human live while the scanner alone
  // proved the gap.
  const scanKey = (docId, c) =>
    `${docId}|${normalizeQuoteForDedupe(c.quote)}|${c.type || ""}|${normalizeQuoteForDedupe(c.entity || "")}`;
  const seen = new Set(existing.map((c) => scanKey(c.docId, c)));
  const usedIds = new Set(existing.map((c) => c.claimId).filter(Boolean));
  const added = [];
  let candidates = 0;
  let duplicates = 0;
  let rejected = 0;
  let errors = 0;
  for (const doc of docs || []) {
    for (const scanner of scanners || []) {
      if (typeof scanner !== "function") continue;
      let found;
      try {
        found = scanner(doc.text);
        if (!Array.isArray(found)) found = scanner(doc);
      } catch (e) {
        // A scanner failure is coverage loss, not silence: count it so
        // the caller can mark the review incomplete instead of letting
        // coverage read complete over a partially scanned corpus.
        errors += 1;
        continue;
      }
      for (const cand of found || []) {
        if (!cand || typeof cand !== "object" || !cand.quote) continue;
        candidates += 1;
        const key = scanKey(doc.docId, cand);
        if (seen.has(key)) {
          duplicates += 1;
          continue;
        }
        let claimId = `S-${existing.length + added.length + 1}`;
        while (usedIds.has(claimId)) claimId = `${claimId}-b`;
        const r = buildClaimFn(
          { docId: doc.docId, title: doc.title, version: doc.version, text: doc.text },
          { ...cand, claimId }
        );
        if (!r || !r.ok) {
          rejected += 1;
          continue;
        }
        seen.add(key);
        usedIds.add(claimId);
        r.claim.docStatus = doc.docStatus || "current";
        r.claim.source = "server-scan";
        added.push(r.claim);
      }
    }
  }
  return { added, candidates, duplicates, rejected, errors };
}
