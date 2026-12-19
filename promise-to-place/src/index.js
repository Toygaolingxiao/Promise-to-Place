import api, { route } from "@forge/api";
import { kvs } from "@forge/kvs";
import Resolver from "@forge/resolver";
import { DEMO_PAGES, DEMO_ISSUES } from "./demo-data.js";
import { buildSeedPrompts } from "./seed-prompt.js";
import { normalizeSiteUrl, sourceUrlForDocId } from "./source-links.js";

// ---------------------------------------------------------------------------
// Promise to Place Forge app.
// Actions log only an allowlisted payload summary (run/finding ids, counts
// and status). Document text, claim JSON, quotes, issue text and approval
// tokens never enter Forge logs. Review logic
// lives in ./core.js; this file owns Forge API calls and KVS state.
// ---------------------------------------------------------------------------

function pickInput(payload, name) {
  if (payload == null) return undefined;
  if (payload[name] !== undefined) return payload[name];
  if (payload.inputs && payload.inputs[name] !== undefined) {
    return payload.inputs[name];
  }
  return undefined;
}

function logPayload(actionName, payload) {
  try {
    console.log(`${actionName} ${JSON.stringify(summarizeActionPayloadForLog(payload))}`);
  } catch (e) {
    console.log(`${actionName}: payload summary could not be produced`);
  }
}

// Single-document / selector input guards (scope.js owns the shapes).
// "Jira issue PTP-3" as an issueKey resolves to PTP-3; a bare "PTP"
// never does. An issue-shaped projectKey is an error wherever a real
// project is required, never a silent whole-project expansion.
function normalizeSingleIssueKey(raw) {
  const direct = normalizeScopeInputs({ issueKeys: [raw] });
  if (direct.ok) return { ok: true, issueKey: direct.issueKeys[0] };
  const viaPhrase = normalizeScopeInputs({ projectKey: raw });
  if (viaPhrase.ok && viaPhrase.issueKeys.length === 1) {
    return { ok: true, issueKey: viaPhrase.issueKeys[0], correction: viaPhrase.corrections[0] || null };
  }
  return { ok: false, detail: direct.detail };
}
function normalizeSinglePageId(raw) {
  const direct = normalizeScopeInputs({ pageIds: [raw] });
  if (direct.ok) return { ok: true, pageId: direct.pageIds[0] };
  return { ok: false, detail: direct.detail };
}
function normalizeProjectKeyInput(raw) {
  const n = normalizeScopeInputs({ projectKey: raw });
  if (!n.ok) return { ok: false, detail: n.detail };
  if (n.corrections.length || !n.projectKey) {
    return {
      ok: false,
      detail: `${n.corrections[0]?.detail || `Invalid Jira project key: ${raw}.`} A real project key (for example "PTP") is required here; nothing was created or searched.`,
    };
  }
  return { ok: true, projectKey: n.projectKey };
}
function normalizeSpaceKeyInput(raw) {
  const n = normalizeScopeInputs({ spaceKey: raw });
  if (!n.ok) return { ok: false, detail: n.detail };
  if (n.corrections.length || !n.spaceKey) {
    return {
      ok: false,
      detail: `${n.corrections[0]?.detail || `Invalid Confluence space key: ${raw}.`} A real space key (for example "HL") is required here; nothing was created or searched.`,
    };
  }
  return { ok: true, spaceKey: n.spaceKey };
}

function stripHtml(html) {
  return (html || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function adfToText(node) {
  if (!node) return "";
  if (typeof node === "string") return node;
  let out = "";
  if (node.type === "text") out += node.text || "";
  if (Array.isArray(node.content)) {
    out += node.content.map(adfToText).join("");
  }
  if (node.type === "paragraph" || node.type === "heading") out += "\n";
  return out;
}

function textToAdf(text) {
  const paragraphs = (text || "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (paragraphs.length === 0) paragraphs.push(" ");
  return {
    type: "doc",
    version: 1,
    content: paragraphs.map((line) => ({
      type: "paragraph",
      content: [{ type: "text", text: line }],
    })),
  };
}

// ---------------------------------------------------------------------------
// Read one Jira issue by key.
// ---------------------------------------------------------------------------
export async function fetchJiraIssue(payload) {
  logPayload("fetchJiraIssue", payload);
  const rawIssueKey = pickInput(payload, "issueKey");
  if (!rawIssueKey) {
    return { status: "error", detail: "No issueKey input was provided." };
  }
  const normalizedIssue = normalizeSingleIssueKey(rawIssueKey);
  if (!normalizedIssue.ok) return { status: "error", detail: normalizedIssue.detail };
  const issueKey = normalizedIssue.issueKey;
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${issueKey}`);
  if (!res.ok) {
    console.log(`fetchJiraIssue failed: HTTP ${res.status}`);
    return {
      status: "error",
      httpStatus: res.status,
      detail: `Reading Jira issue ${issueKey} failed with HTTP ${res.status}.`,
    };
  }
  const issue = await res.json();
  const descriptionText = adfToText(issue.fields?.description).trim();
  return {
    status: "ok",
    key: issue.key,
    summary: issue.fields?.summary ?? null,
    issueType: issue.fields?.issuetype?.name ?? null,
    statusName: issue.fields?.status?.name ?? null,
    descriptionText: descriptionText ? descriptionText.slice(0, 2000) : null,
    descriptionTruncated: descriptionText.length > 2000,
    descriptionChars: descriptionText.length,
  };
}

// ---------------------------------------------------------------------------
// Read one Confluence page by numeric page ID.
// ---------------------------------------------------------------------------
export async function fetchConfluencePage(payload) {
  logPayload("fetchConfluencePage", payload);
  const rawPageId = pickInput(payload, "pageId");
  if (!rawPageId) {
    return { status: "error", detail: "No pageId input was provided." };
  }
  const normalizedPage = normalizeSinglePageId(rawPageId);
  if (!normalizedPage.ok) return { status: "error", detail: normalizedPage.detail };
  const pageId = normalizedPage.pageId;
  const res = await api
    .asUser()
    .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`);
  if (!res.ok) {
    console.log(`fetchConfluencePage failed: HTTP ${res.status}`);
    return {
      status: "error",
      httpStatus: res.status,
      detail: `Reading Confluence page ${pageId} failed with HTTP ${res.status}.`,
    };
  }
  const page = await res.json();
  const bodyText = stripHtml(page.body?.storage?.value);
  return {
    status: "ok",
    id: page.id,
    title: page.title,
    spaceId: page.spaceId ?? null,
    pageStatus: page.status ?? null,
    version: page.version?.number ?? null,
    bodyText: bodyText.slice(0, 3000),
    bodyTruncated: bodyText.length > 3000,
    bodyChars: bodyText.length,
  };
}

// ---------------------------------------------------------------------------
// Create one remediation Task. Duplicate guard: a KVS record keyed
// by a hash of (projectKey, summary, description); a repeat submit returns
// the existing issue key instead of creating a second issue.
// ---------------------------------------------------------------------------
export async function createRemediationIssue(payload) {
  logPayload("createRemediationIssue", payload);
  const rawProjectKey = pickInput(payload, "projectKey");
  const summary = pickInput(payload, "summary");
  const description = pickInput(payload, "description") || "";
  if (!rawProjectKey || !summary) {
    return {
      status: "error",
      detail: "projectKey and summary inputs are required.",
    };
  }
  const normalizedProject = normalizeProjectKeyInput(rawProjectKey);
  if (!normalizedProject.ok) return { status: "error", detail: normalizedProject.detail };
  const projectKey = normalizedProject.projectKey;

  // Finding-bound creation (design §11): when runId + findingId +
  // approvalToken are supplied, the token must exist under that run, be
  // unused, and its stored content hash must equal the finding's CURRENT
  // content hash — an approval never carries over to a changed finding.
  const runId = pickInput(payload, "runId");
  const findingId = pickInput(payload, "findingId");
  const approvalToken = pickInput(payload, "approvalToken");
  let tokenKey = null;
  let tokenRecord = null;
  // Finding-bound creation is the only creation path: an unbound call
  // used to create the issue with no approval evidence at all
  // (Issue #21, functional P0-3). The token is still agent-carried —
  // human issuance in the evidence board remains owner/UI work — but
  // creation can no longer bypass the hash-bound approval record.
  if (!runId || !findingId || !approvalToken) {
    return {
      status: "error",
      detail: "runId, findingId and approvalToken are required: remediation issues are created only against a hash-bound approval token for a specific finding. Issue the token first, then retry with all three.",
    };
  }
  {
    const run = await loadRun(payload, runId);
    if (!run) return { status: "error", detail: `Unknown run ${runId}.` };
    const prefix = runPrefix(payload);
    tokenKey = `${prefix}:run:${runId}:token:${approvalToken}`;
    tokenRecord = await kvs.get(tokenKey);
    if (!tokenRecord) return { status: "error", detail: "Approval token not found for this run." };
    if (tokenRecord.used) return { status: "error", detail: "Approval token has already been used." };
    if (tokenRecord.expiresAt && Date.parse(tokenRecord.expiresAt) < Date.now()) {
      return { status: "error", detail: "Approval token has expired. Ask the user to approve the current finding again." };
    }
    const cards = (await kvs.get(`${prefix}:run:${runId}:findings`)) || [];
    const card = cards.find((c) => c.findingId === findingId);
    if (!card) return { status: "error", detail: `Finding ${findingId} not found in run ${runId}.` };
    if (tokenRecord.runId !== runId || tokenRecord.findingId !== findingId) {
      return { status: "error", detail: "Approval token was issued for a different finding. Ask the user to approve the current finding and issue text again." };
    }
    if (findingContentHash(card) !== tokenRecord.contentHash) {
      return { status: "error", detail: "The finding has changed since this approval was issued. Ask the user to approve the current finding." };
    }
    const issueTextHash = remediationIssueTextHash({ projectKey, summary, description });
    if (!tokenRecord.issueTextHash || tokenRecord.issueTextHash !== issueTextHash) {
      return {
        status: "error",
        detail:
          "The remediation issue project, summary or description differs from the exact text bound to this approval token. " +
          "Show the user the exact issue text and ask them to approve it again; do not retry with changed text.",
      };
    }
  }

  // Dedupe is scoped to this user/site: a global key let one user's
  // identical issue text block another user's legitimate creation.
  const dedupeKey = `${runPrefix(payload)}:remediation-${sha256Hex(
    `${projectKey}|${summary}|${description}`
  )}`;
  const existingKey = await kvs.get(dedupeKey);
  if (existingKey) {
    console.log(
      `createRemediationIssue: duplicate blocked, existing issue ${existingKey}`
    );
    return {
      status: "duplicate",
      key: existingKey,
      detail:
        "An issue with the same project, summary and description was already created by this app. Returning the existing issue instead of creating another one.",
    };
  }

  const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: "POST",
    headers: { "Content-Type": ["application/json"] },
    body: JSON.stringify({
      fields: {
        project: { key: projectKey },
        summary,
        issuetype: { name: "Task" },
        description: textToAdf(description),
      },
    }),
  });
  if (!res.ok) {
    console.log(`createRemediationIssue failed: HTTP ${res.status}`);
    return {
      status: "error",
      httpStatus: res.status,
      detail: `Creating the issue in project ${projectKey} failed with HTTP ${res.status}.`,
    };
  }
  const created = await res.json();
  await kvs.set(dedupeKey, created.key);
  console.log(`createRemediationIssue: created ${created.key}`);
  if (tokenKey && tokenRecord) {
    const prefix = runPrefix(payload);
    await kvs.set(tokenKey, { ...tokenRecord, used: true, usedAt: new Date().toISOString(), issueKey: created.key });
    await kvs.set(`${prefix}:run:${runId}:finding:${findingId}:remediation`, {
      issueKey: created.key, contentHash: tokenRecord.contentHash, createdAt: new Date().toISOString(),
    });
    await registerMonitoredFinding(payload, runId, findingId, created.key);
    return { status: "created", key: created.key, id: created.id, findingId, contentHash: tokenRecord.contentHash };
  }
  return { status: "created", key: created.key, id: created.id };
}

// ---------------------------------------------------------------------------
// Review engine (design v0.2 + errata + addenda 2/3).
// Deterministic half lives in ./core.js: structural chunking, the verbatim
// quote gate, value parsing from quote text, cross-checks. The agent does
// semantic extraction by reading chunks and submitting claims; no number in
// a stored claim comes from the agent — all values are parsed here from the
// verified quote. Reads default to asUser (addendum 3). Runs are isolated
// per site x Atlassian accountId (POC (b): the engine keeps its own
// registry keys; no keyspace scans).
// ---------------------------------------------------------------------------
import * as core from "./core.js";
const {
  chunkText, buildClaim, runChecks: coreRunChecks, decodeEntities,
  applyUnknownGate, sha256Hex, findingContentHash, findingStillHolds,
  assessFindingRecheck, remediationIssueTextHash,
  summarizeActionPayloadForLog, buildReviewReport, normalizeEntity,
  scanServiceWindowCandidates, partitionStaleClaims,
} = core;
// scanLegCandidates is landing in core.js separately; typeof-guard it so
// this file loads and falls back to the service-window scanner until then.
const scanLegCandidates =
  typeof core.scanLegCandidates === "function" ? core.scanLegCandidates : null;
import {
  MAX_SCOPE_DOCUMENTS,
  SCOPE_SEARCH_PAGE_SIZE,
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
  uniqueStrings,
  normalizeScopeInputs,
  recordScopeIntegrity,
  deriveDocStatus,
  mergeServerScanCandidates,
  declareExplicitDocuments,
} from "./scope.js";

function ctxOf(payload) {
  const c = (payload && payload.context) || {};
  return {
    accountId: c.accountId || (c.user && c.user.accountId) || "unknown",
    cloudId: c.cloudId || "unknown",
  };
}
function runPrefix(payload) {
  const { accountId, cloudId } = ctxOf(payload);
  return `u:${cloudId}:${accountId}`;
}
async function loadRun(payload, runId) {
  if (!runId) return null;
  return (await kvs.get(`${runPrefix(payload)}:run:${runId}`)) || null;
}

// ---------------------------------------------------------------------------
// Per-user run index for the read-only evidence board (Custom UI).
// The board cannot scan KVS, so startReviewRun / runChecks maintain a
// small newest-first index under the same per-user prefix. Index writes
// are best-effort: a failure here must never break a review.
// ---------------------------------------------------------------------------
const RUN_INDEX_CAP = 20;
async function updateRunIndex(payload, entry) {
  try {
    const key = `${runPrefix(payload)}:run-index`;
    const index = (await kvs.get(key)) || [];
    const existing = index.find((e) => e.runId === entry.runId) || {};
    const merged = { ...existing, ...entry };
    const rest = index.filter((e) => e.runId !== entry.runId);
    await kvs.set(key, [merged, ...rest].slice(0, RUN_INDEX_CAP));
  } catch (e) {
    console.log(`updateRunIndex failed (non-fatal): ${e && e.message}`);
  }
}

// ---------------------------------------------------------------------------
// Scheduled source-change monitoring. When a remediation issue is created
// for a finding, the finding's source documents are registered by hash.
// A five-minute scheduled trigger re-reads those sources as the app and,
// if any text changed, marks the finding needs_recheck. It never closes
// or pending-closes a finding by itself: semantic re-extraction still
// happens in a fresh agent review, followed by recheck-finding and human
// confirmation. Registry entries live under their own keys (no keyspace
// scan); the index key holds only entry ids.
// ---------------------------------------------------------------------------
const MONITOR_INDEX_KEY = "monitored-findings:index";
function monitorEntryKey(id) {
  return `monitored-findings:${sha256Hex(id)}`;
}
function monitorId(payload, runId, findingId) {
  const { accountId, cloudId } = ctxOf(payload);
  return `${cloudId}:${accountId}:${runId}:${findingId}`;
}
async function registerMonitoredFinding(payload, runId, findingId, issueKey) {
  const run = await loadRun(payload, runId);
  if (!run) return null;
  const prefix = runPrefix(payload);
  const docs = [];
  for (const docId of run.docIds || []) {
    const doc = await kvs.get(`${prefix}:run:${runId}:doc:${docId}`);
    if (!doc) continue;
    const kind = doc.kind || (docId.startsWith("page-") ? "page" : "issue");
    const ref = docId.startsWith("page-") ? docId.slice(5) : docId.startsWith("issue-") ? docId.slice(6) : docId;
    docs.push({
      docId,
      kind,
      ref,
      title: doc.title,
      version: doc.version || null,
      textHash: sha256Hex(doc.text || ""),
    });
  }
  const entry = {
    id: monitorId(payload, runId, findingId),
    prefix,
    runId,
    findingId,
    issueKey,
    state: "open",
    docs,
    registeredAt: new Date().toISOString(),
    lastCheckedAt: null,
    changedDocs: [],
    fetchErrors: [],
  };
  await kvs.set(monitorEntryKey(entry.id), entry);
  const index = (await kvs.get(MONITOR_INDEX_KEY)) || [];
  if (!index.includes(entry.id)) {
    index.push(entry.id);
    await kvs.set(MONITOR_INDEX_KEY, index);
  }
  return entry;
}
async function updateMonitoredFinding(payload, runId, findingId, patch) {
  const key = monitorEntryKey(monitorId(payload, runId, findingId));
  const entry = await kvs.get(key);
  if (!entry) return null;
  const updated = { ...entry, ...patch, lastCheckedAt: new Date().toISOString() };
  await kvs.set(key, updated);
  return updated;
}
async function fetchMonitoredDocText(doc) {
  if (doc.kind === "page") {
    const res = await api.asApp().requestConfluence(
      route`/wiki/api/v2/pages/${doc.ref}?body-format=storage`
    );
    if (!res.ok) return { error: `HTTP ${res.status}` };
    const page = await res.json();
    return { text: chunkHtml(page.body?.storage?.value || "").text };
  }
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${doc.ref}`);
  if (!res.ok) return { error: `HTTP ${res.status}` };
  const issue = await res.json();
  const desc = adfToText(issue.fields?.description).trim();
  return {
    text: [
      `Summary: ${issue.fields?.summary ?? ""}`,
      `Status: ${issue.fields?.status?.name ?? ""}`,
      `Type: ${issue.fields?.issuetype?.name ?? ""}`,
      desc ? `Description: ${desc}` : "",
    ].filter(Boolean).join("\n"),
  };
}
export async function monitorFindingSources(payload) {
  const index = (await kvs.get(MONITOR_INDEX_KEY)) || [];
  let checked = 0;
  let changed = 0;
  let errors = 0;
  for (const id of index) {
    const entry = await kvs.get(monitorEntryKey(id));
    if (!entry || entry.state === "closed") continue;
    const changedDocs = [];
    const fetchErrors = [];
    for (const doc of entry.docs || []) {
      const fetched = await fetchMonitoredDocText(doc);
      if (fetched.error) {
        fetchErrors.push({ docId: doc.docId, error: fetched.error });
      } else if (sha256Hex(fetched.text || "") !== doc.textHash) {
        changedDocs.push({ docId: doc.docId, title: doc.title });
      }
    }
    checked += 1;
    errors += fetchErrors.length;
    const now = new Date().toISOString();
    if (changedDocs.length > 0 || fetchErrors.length > 0) {
      changed += 1;
      const stateKey = `${entry.prefix}:run:${entry.runId}:finding:${entry.findingId}:state`;
      const existing = await kvs.get(stateKey);
      if (!existing || existing.state !== "closed") {
        await kvs.set(stateKey, {
          findingId: entry.findingId,
          state: "needs_recheck",
          checkedAt: now,
          changedDocs,
          detail:
            changedDocs.length > 0
              ? "A source document changed since the finding was registered. Run a fresh review over the current sources, then re-check this finding."
              : "A source document could not be re-read. Run a fresh review over the current sources, then re-check this finding.",
          fetchErrors,
        });
      }
      await kvs.set(monitorEntryKey(id), {
        ...entry,
        state: "needs_recheck",
        changedDocs,
        fetchErrors,
        lastCheckedAt: now,
      });
      if (fetchErrors.length > 0 && changedDocs.length === 0) changed += 1;
    } else {
      await kvs.set(monitorEntryKey(id), {
        ...entry,
        fetchErrors,
        lastCheckedAt: now,
      });
    }
  }
  console.log(`monitorFindingSources checked=${checked} changed=${changed} errors=${errors}`);
  return { status: "ok", checked, changed, errors };
}

// Split Confluence storage HTML into structural chunks, keeping the full
// text: heading tags open new chunks, table rows stay on one line with
// " | " between cells. Returns { text, chunks } built from the same lines,
// so chunk coverage of the body text is exact by construction.
function chunkHtml(html) {
  const marked = (html || "")
    .replace(/<h([1-4])[^>]*>/gi, "\n@@H@@ ")
    .replace(/<\/h[1-4]>/gi, "\n")
    .replace(/<\/tr>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " | ")
    .replace(/<\/(p|li|div)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n");
  const plain = decodeEntities(marked)
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  const lines = plain
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 0);
  const chunks = [];
  let heading = "(preamble)";
  let buf = [];
  const flush = () => {
    const t = buf.join("\n").trim();
    if (t) chunks.push({ heading, text: t });
    buf = [];
  };
  for (const line of lines) {
    if (line.startsWith("@@H@@")) {
      flush();
      heading = line.replace("@@H@@", "").trim();
      buf.push(heading);
    } else {
      buf.push(line);
    }
  }
  flush();
  return {
    text: lines.map((l) => l.replace("@@H@@ ", "")).join("\n"),
    chunks: chunks.map((c, i) => ({ chunkId: `c${i}`, heading: c.heading, text: c.text })),
  };
}

export async function startReviewRun(payload) {
  logPayload("startReviewRun", payload);
  const label = pickInput(payload, "label") || "review";
  const { accountId, cloudId } = ctxOf(payload);
  const runId = `r${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
  const run = {
    runId, label, accountId, cloudId,
    createdAt: new Date().toISOString(),
    docIds: [], failures: [], rejectedClaims: [], duplicateClaims: 0,
    expectedDocIds: [], expectedDocuments: [], scopeFailures: [], scopeIntegrity: null,
  };
  await kvs.set(`${runPrefix(payload)}:run:${runId}`, run);
  await updateRunIndex(payload, {
    runId, label, createdAt: run.createdAt, lastCheckedAt: null,
    coverageStatus: null, findingCount: null,
  });
  return { status: "ok", runId, label };
}

function docSummary(doc) {
  return {
    status: "ok",
    docId: doc.docId,
    kind: doc.kind,
    ref: doc.ref,
    title: doc.title,
    version: doc.version,
    docStatus: doc.docStatus || "current",
    docStatusSource: doc.docStatusSource || "unknown-default-current",
    chunks: doc.chunks.length,
    bodyChars: doc.text.length,
    chunkChars: doc.chunks.reduce((n, c) => n + c.text.length, 0),
  };
}

async function saveRun(payload, run) {
  await kvs.set(`${runPrefix(payload)}:run:${run.runId}`, run);
}

async function storeDoc(payload, run, doc, { save = true } = {}) {
  const prefix = runPrefix(payload);
  const existingDoc = await kvs.get(`${prefix}:run:${run.runId}:doc:${doc.docId}`);
  let invalidatedClaims = 0;
  if (existingDoc && existingDoc.text !== doc.text) {
    // Re-ingesting changed text invalidates claims verified against the
    // old text, and any findings/coverage computed from them. Without
    // this, a corrected page kept confirming from a quote that no
    // longer exists (Issue #21, functional P0-5).
    const claimsKey = `${prefix}:run:${run.runId}:claims`;
    const claims = (await kvs.get(claimsKey)) || [];
    const kept = claims.filter((c) => c.docId !== doc.docId);
    invalidatedClaims = claims.length - kept.length;
    if (invalidatedClaims) await kvs.set(claimsKey, kept);
    await kvs.set(`${prefix}:run:${run.runId}:findings`, null);
    await kvs.set(`${prefix}:run:${run.runId}:coverage`, null);
    run.staleClaimsRemoved = (run.staleClaimsRemoved || 0) + invalidatedClaims;
    run.lastCheckedAt = null;
  }
  await kvs.set(`${prefix}:run:${run.runId}:doc:${doc.docId}`, doc);
  if (!run.docIds.includes(doc.docId)) run.docIds.push(doc.docId);
  run.failures = (run.failures || []).filter(
    (f) => !(f.kind === doc.kind && String(f.ref) === String(doc.ref))
  );
  if (save) await saveRun(payload, run);
  return { ...docSummary(doc), invalidatedClaims };
}

function recordIngestFailure(run, failure) {
  run.failures = (run.failures || []).filter(
    (f) => !(f.kind === failure.kind && String(f.ref) === String(failure.ref))
  );
  run.failures.push(failure);
}

async function fetchConfluenceDoc(client, pageId) {
  const res = await client.requestConfluence(
    route`/wiki/api/v2/pages/${pageId}?body-format=storage`
  );
  if (!res.ok) {
    const detail = `Reading Confluence page ${pageId} failed with HTTP ${res.status}.`;
    return {
      ok: false,
      httpStatus: res.status,
      failure: { kind: "page", ref: String(pageId), detail },
      detail,
    };
  }
  const page = await res.json();
  const { text, chunks } = chunkHtml(page.body?.storage?.value || "");
  const docVersion = (text.match(/Version:\s*(v[\d.]+)/i) || [])[1];
  const currency = deriveDocStatus({ kind: "page", page, text });
  return {
    ok: true,
    doc: {
      docId: `page-${page.id}`,
      kind: "page",
      ref: String(page.id),
      title: page.title,
      version: docVersion || (page.version?.number ? `page v${page.version.number}` : null),
      ...currency,
      text,
      chunks,
    },
  };
}

export async function ingestConfluencePage(payload) {
  return ingestConfluencePageImpl(api.asUser(), payload);
}

async function ingestConfluencePageImpl(client, payload) {
  logPayload("ingestConfluencePage", payload);
  const runId = pickInput(payload, "runId");
  const rawPageId = pickInput(payload, "pageId");
  const run = await loadRun(payload, runId);
  if (!run) return { status: "error", detail: `Unknown run ${runId}. Start a run first.` };
  if (!rawPageId) return { status: "error", detail: "No pageId input was provided." };
  const normalizedPage = normalizeSinglePageId(rawPageId);
  if (!normalizedPage.ok) return { status: "error", detail: normalizedPage.detail };
  const pageId = normalizedPage.pageId;
  // A single named page is declared scope exactly like a batch-named
  // one; declare before reading so a failed read counts as missing.
  declareExplicitDocuments(run, [{ docId: `page-${pageId}`, kind: "page", ref: pageId, title: null }]);
  await saveRun(payload, run);
  const fetched = await fetchConfluenceDoc(client, pageId);
  if (!fetched.ok) {
    recordIngestFailure(run, fetched.failure);
    await saveRun(payload, run);
    return { status: "error", httpStatus: fetched.httpStatus, detail: fetched.detail };
  }
  return storeDoc(payload, run, fetched.doc);
}

async function fetchJiraDoc(client, issueKey) {
  const res = await client.requestJira(route`/rest/api/3/issue/${issueKey}`);
  if (!res.ok) {
    const detail = `Reading Jira issue ${issueKey} failed with HTTP ${res.status}.`;
    return {
      ok: false,
      httpStatus: res.status,
      failure: { kind: "issue", ref: String(issueKey), detail },
      detail,
    };
  }
  const issue = await res.json();
  const desc = adfToText(issue.fields?.description).trim();
  const text = [
    `Summary: ${issue.fields?.summary ?? ""}`,
    `Status: ${issue.fields?.status?.name ?? ""}`,
    `Type: ${issue.fields?.issuetype?.name ?? ""}`,
    desc ? `Description: ${desc}` : "",
  ].filter(Boolean).join("\n");
  const chunks = chunkText(text);
  const currency = deriveDocStatus({ kind: "issue", issue, text });
  return {
    ok: true,
    doc: {
      docId: `issue-${issue.key}`,
      kind: "issue",
      ref: issue.key,
      title: `${issue.key} — ${issue.fields?.summary ?? ""}`,
      version: null,
      ...currency,
      text,
      chunks,
    },
  };
}

export async function ingestJiraIssue(payload) {
  return ingestJiraIssueImpl(api.asUser(), payload);
}

async function ingestJiraIssueImpl(client, payload) {
  logPayload("ingestJiraIssue", payload);
  const runId = pickInput(payload, "runId");
  const rawIssueKey = pickInput(payload, "issueKey");
  const run = await loadRun(payload, runId);
  if (!run) return { status: "error", detail: `Unknown run ${runId}. Start a run first.` };
  if (!rawIssueKey) return { status: "error", detail: "No issueKey input was provided." };
  const normalizedIssue = normalizeSingleIssueKey(rawIssueKey);
  if (!normalizedIssue.ok) return { status: "error", detail: normalizedIssue.detail };
  const issueKey = normalizedIssue.issueKey;
  // Same for a single named issue: split calls (pages batched, issue
  // single) must not flag the issue as outside the declared scope.
  declareExplicitDocuments(run, [{ docId: `issue-${issueKey}`, kind: "issue", ref: issueKey, title: null }]);
  await saveRun(payload, run);
  const fetched = await fetchJiraDoc(client, issueKey);
  if (!fetched.ok) {
    recordIngestFailure(run, fetched.failure);
    await saveRun(payload, run);
    return { status: "error", httpStatus: fetched.httpStatus, detail: fetched.detail };
  }
  return storeDoc(payload, run, fetched.doc);
}

// ---------------------------------------------------------------------------
// Batch scope ingest: discover the expected documents first (Confluence CQL
// search by space key and/or Jira JQL by project key, plus explicit IDs),
// persist expectedDocIds BEFORE reading bodies, then ingest every expected
// document in this one action. Discovery or per-document failures are
// recorded on the run, so coverage can never silently shrink to whatever
// happened to be ingested.
// ---------------------------------------------------------------------------
async function discoverConfluenceScope(client, spaceKey, titlePrefix) {
  const built = buildConfluenceCql(spaceKey, titlePrefix);
  if (!built.ok) return { documents: [], failures: [{ kind: "scope", source: "confluence-space", ref: String(spaceKey), detail: built.detail }] };
  const documents = [];
  const failures = [];
  let cursor = null;
  for (let page = 0; page < 10; page += 1) {
    const res = cursor
      ? await client.requestConfluence(
          route`/wiki/rest/api/search?cql=${built.cql}&limit=${SCOPE_SEARCH_PAGE_SIZE}&cursor=${cursor}`
        )
      : await client.requestConfluence(
          route`/wiki/rest/api/search?cql=${built.cql}&limit=${SCOPE_SEARCH_PAGE_SIZE}`
        );
    if (!res.ok) {
      failures.push({
        kind: "scope",
        source: "confluence-space",
        ref: String(spaceKey),
        detail: `Searching Confluence space ${spaceKey} failed with HTTP ${res.status}; the expected page scope is unknown.`,
      });
      break;
    }
    const parsed = parseConfluenceSearchPage(await res.json(), { spaceKey, titlePrefix });
    documents.push(...parsed.documents);
    if (!parsed.hasNext) break;
    if (!parsed.nextCursor) {
      failures.push({
        kind: "scope",
        source: "confluence-space",
        ref: String(spaceKey),
        detail: `Searching Confluence space ${spaceKey} returned a next page without a usable cursor; the expected page scope may be truncated.`,
      });
      break;
    }
    if (documents.length >= MAX_SCOPE_DOCUMENTS) {
      failures.push({
        kind: "scope",
        source: "confluence-space",
        ref: String(spaceKey),
        detail: `Confluence space ${spaceKey} scope exceeds ${MAX_SCOPE_DOCUMENTS} documents; only the first ${MAX_SCOPE_DOCUMENTS} discovered pages are expected and the review is incomplete. Narrow the scope with pageTitlePrefix or explicit pageIdsJson.`,
      });
      break;
    }
    cursor = parsed.nextCursor;
    if (page === 9) {
      failures.push({
        kind: "scope",
        source: "confluence-space",
        ref: String(spaceKey),
        detail: `Searching Confluence space ${spaceKey} did not finish within 10 search pages; the expected page scope may be truncated.`,
      });
    }
  }
  return { documents: mergeExpectedDocuments([], documents).slice(0, MAX_SCOPE_DOCUMENTS), failures };
}

async function discoverJiraScope(client, projectKey, summaryPrefix) {
  const built = buildJiraJql(projectKey, summaryPrefix);
  if (!built.ok) return { documents: [], failures: [{ kind: "scope", source: "jira-project", ref: String(projectKey), detail: built.detail }] };
  const documents = [];
  const failures = [];
  let nextPageToken = null;
  for (let page = 0; page < 10; page += 1) {
    const res = nextPageToken
      ? await client.requestJira(
          route`/rest/api/3/search/jql?jql=${built.jql}&fields=summary,status&maxResults=${SCOPE_SEARCH_PAGE_SIZE}&nextPageToken=${nextPageToken}`
        )
      : await client.requestJira(
          route`/rest/api/3/search/jql?jql=${built.jql}&fields=summary,status&maxResults=${SCOPE_SEARCH_PAGE_SIZE}`
        );
    if (!res.ok) {
      failures.push({
        kind: "scope",
        source: "jira-project",
        ref: String(projectKey),
        detail: `Searching Jira project ${projectKey} failed with HTTP ${res.status}; the expected issue scope is unknown.`,
      });
      break;
    }
    const parsed = parseJiraSearchPage(await res.json(), { summaryPrefix });
    documents.push(...parsed.documents);
    if (parsed.isLast) break;
    if (documents.length >= MAX_SCOPE_DOCUMENTS) {
      failures.push({
        kind: "scope",
        source: "jira-project",
        ref: String(projectKey),
        detail: `Jira project ${projectKey} scope exceeds ${MAX_SCOPE_DOCUMENTS} documents; only the first ${MAX_SCOPE_DOCUMENTS} discovered issues are expected and the review is incomplete. Narrow the scope with issueSummaryPrefix or explicit issueKeysJson.`,
      });
      break;
    }
    nextPageToken = parsed.nextPageToken;
    if (page === 9) {
      failures.push({
        kind: "scope",
        source: "jira-project",
        ref: String(projectKey),
        detail: `Searching Jira project ${projectKey} did not finish within 10 search pages; the expected issue scope may be truncated.`,
      });
    }
  }
  return { documents: mergeExpectedDocuments([], documents).slice(0, MAX_SCOPE_DOCUMENTS), failures };
}

export async function ingestScope(payload) {
  logPayload("ingestScope", payload);
  const runId = pickInput(payload, "runId");
  const pageTitlePrefix = pickInput(payload, "pageTitlePrefix") || "";
  const issueSummaryPrefix = pickInput(payload, "issueSummaryPrefix") || "";
  const run = await loadRun(payload, runId);
  if (!run) return { status: "error", detail: `Unknown run ${runId}. Start a run first.` };

  // One normalization gate for every selector/explicit input: an
  // issue-shaped projectKey ("PTP-3", "Jira issue PTP-3") becomes that
  // explicit issue only, a numeric spaceKey becomes that explicit page
  // only, and project-shaped issueKeysJson entries are rejected with the
  // reason. Corrections are returned to the caller, never silent.
  const normalized = normalizeScopeInputs({
    spaceKey: pickInput(payload, "spaceKey"),
    projectKey: pickInput(payload, "projectKey"),
    pageIdsJson: pickInput(payload, "pageIdsJson"),
    issueKeysJson: pickInput(payload, "issueKeysJson"),
  });
  if (!normalized.ok) return { status: "error", detail: normalized.detail, corrections: normalized.corrections || [] };
  const { spaceKey, projectKey } = normalized;
  if (!normalized.hasSelector && !normalized.hasExplicit) {
    return {
      status: "error",
      detail: "ingest-scope needs spaceKey, projectKey, pageIdsJson, or issueKeysJson.",
    };
  }
  const priorExpectedDocIds = [...(run.expectedDocIds || [])];

  const client = api.asUser();
  const discovered = [];
  const selectorDiscovered = [];
  const scopeFailures = [];

  for (const pageId of normalized.pageIds) {
    discovered.push({ docId: `page-${pageId}`, kind: "page", ref: pageId, title: null });
  }
  for (const issueKey of normalized.issueKeys) {
    discovered.push({ docId: `issue-${issueKey}`, kind: "issue", ref: issueKey, title: null });
  }

  if (spaceKey) {
    const found = await discoverConfluenceScope(client, spaceKey, pageTitlePrefix);
    discovered.push(...found.documents);
    selectorDiscovered.push(...found.documents);
    scopeFailures.push(...found.failures);
    if (!found.documents.length && !found.failures.length) {
      scopeFailures.push({
        kind: "scope",
        source: "confluence-space",
        ref: String(spaceKey),
        detail: `No Confluence pages matched space ${spaceKey}${pageTitlePrefix ? ` with title prefix "${pageTitlePrefix}"` : ""}; nothing was reviewed from that scope.`,
      });
    }
  }
  if (projectKey) {
    const found = await discoverJiraScope(client, projectKey, issueSummaryPrefix);
    discovered.push(...found.documents);
    selectorDiscovered.push(...found.documents);
    scopeFailures.push(...found.failures);
    if (!found.documents.length && !found.failures.length) {
      scopeFailures.push({
        kind: "scope",
        source: "jira-project",
        ref: String(projectKey),
        detail: `No Jira issues matched project ${projectKey}${issueSummaryPrefix ? ` with summary prefix "${issueSummaryPrefix}"` : ""}; nothing was reviewed from that scope.`,
      });
    }
  }

  let expectedDocuments = mergeExpectedDocuments(run.expectedDocuments || [], discovered);
  if (expectedDocuments.length > MAX_SCOPE_DOCUMENTS) {
    scopeFailures.push({
      kind: "scope",
      source: "combined-scope",
      ref: runId,
      detail: `Combined expected scope exceeds ${MAX_SCOPE_DOCUMENTS} documents; only the first ${MAX_SCOPE_DOCUMENTS} are expected and the review is incomplete. Narrow the scope before treating it as complete.`,
    });
    expectedDocuments = expectedDocuments.slice(0, MAX_SCOPE_DOCUMENTS);
  }
  run.expectedDocuments = expectedDocuments;
  run.expectedDocIds = expectedDocuments.map((d) => d.docId);
  const attemptedScopeSelectors = [
    ...(spaceKey ? [{ source: "confluence-space", ref: String(spaceKey) }] : []),
    ...(projectKey ? [{ source: "jira-project", ref: String(projectKey) }] : []),
  ];
  run.scopeFailures = mergeScopeFailures(
    run.scopeFailures || [],
    scopeFailures,
    attemptedScopeSelectors
  );
  // Integrity accounting before bodies are read: selector discovery that
  // expands beyond explicit ids / the previously recorded expectation is
  // persisted now, so coverage names it even if this action is cut short.
  run.scopeIntegrity = recordScopeIntegrity(run.scopeIntegrity, {
    explicitDocIds: normalized.explicitDocIds,
    selectorDiscoveredDocIds: selectorDiscovered.map((d) => d.docId),
    priorExpectedDocIds,
  });
  // Persist the expected scope before reading bodies: if this action is
  // interrupted, coverage still knows what should have been read.
  await saveRun(payload, run);

  const toIngest = expectedDocuments.filter(
    (doc) => discovered.some((d) => d.docId === doc.docId)
  );
  const documents = [];
  const failures = [];
  // Bounded concurrency keeps a 16-document demo inside one action without
  // firing every Atlassian request at once. Run state is saved after each
  // small batch; expectedDocIds already covers anything still missing.
  for (let offset = 0; offset < toIngest.length; offset += 4) {
    const slice = toIngest.slice(offset, offset + 4);
    const fetched = await mapWithConcurrency(slice, 4, async (expected) => {
      try {
        return expected.kind === "page"
          ? await fetchConfluenceDoc(client, expected.ref)
          : await fetchJiraDoc(client, expected.ref);
      } catch (e) {
        const detail = `Reading ${expected.docId} failed: ${e && e.message ? e.message : "unknown error"}.`;
        return {
          ok: false,
          failure: { kind: expected.kind, ref: String(expected.ref), detail },
          detail,
        };
      }
    });
    for (let i = 0; i < slice.length; i += 1) {
      const result = fetched[i];
      if (result.ok) {
        documents.push(await storeDoc(payload, run, result.doc, { save: false }));
      } else {
        recordIngestFailure(run, result.failure);
        failures.push({ ...result.failure, docId: slice[i].docId, httpStatus: result.httpStatus || null });
      }
    }
    await saveRun(payload, run);
  }

  const assessment = assessExpectedScope({
    expectedDocIds: run.expectedDocIds,
    expectedDocuments: run.expectedDocuments,
    ingestedDocIds: run.docIds,
    failures: run.failures,
    scopeFailures: run.scopeFailures,
    scopeIntegrity: run.scopeIntegrity,
  });
  const integrityReasons = assessment.coverageReasons.filter(
    (r) => r === "selector_expanded_scope" || r === "scope_mismatch"
  );
  const partial =
    failures.length > 0 || (run.scopeFailures || []).length > 0 || integrityReasons.length > 0;
  const correctionNote = normalized.corrections.length
    ? ` Scope input corrected: ${normalized.corrections.map((c) => c.detail).join(" ")}`
    : "";
  return {
    status: partial ? "partial" : "ok",
    runId,
    corrections: normalized.corrections,
    explicitDocIds: assessment.explicitDocIds,
    selectorDiscoveredCount: assessment.selectorDiscoveredCount,
    selectorDiscoveredDocIds: assessment.selectorDiscoveredDocIds,
    expandedDocIds: assessment.expandedDocIds,
    coverageReasons: assessment.coverageReasons,
    integrityDetails: assessment.integrityDetails,
    expectedDocIds: run.expectedDocIds,
    expectedDocuments: run.expectedDocuments,
    documents,
    failures,
    scopeFailures: run.scopeFailures || [],
    missingExpectedDocuments: assessment.missingExpectedDocuments,
    detail:
      (partial
        ? "Scope ingest finished incomplete. Missing, failed, and selector-expanded documents are named in this result and in coverage; do not treat the review as complete."
        : `Ingested ${documents.length} expected document(s) in one action.`) + correctionNote,
  };
}

export async function getRunChunks(payload) {
  const runId = pickInput(payload, "runId");
  const docId = pickInput(payload, "docId");
  const run = await loadRun(payload, runId);
  if (!run) return { status: "error", detail: `Unknown run ${runId}.` };
  const doc = await kvs.get(`${runPrefix(payload)}:run:${runId}:doc:${docId}`);
  if (!doc) return { status: "error", detail: `Document ${docId} is not part of run ${runId}.` };
  return {
    status: "ok", docId, title: doc.title, version: doc.version,
    docStatus: doc.docStatus || "current",
    docStatusSource: doc.docStatusSource || "unknown-default-current",
    chunks: doc.chunks,
  };
}

export async function getRunChunksBatch(payload) {
  const runId = pickInput(payload, "runId");
  const run = await loadRun(payload, runId);
  if (!run) return { status: "error", detail: `Unknown run ${runId}.` };
  const requested = parseJsonArrayInput(pickInput(payload, "docIdsJson"), "docIdsJson");
  if (!requested.ok) return { status: "error", detail: requested.detail };
  const docIds = requested.values.length
    ? uniqueStrings(requested.values)
    : uniqueStrings(run.expectedDocIds?.length ? run.expectedDocIds : run.docIds || []);
  const documents = [];
  const missingDocIds = [];
  for (const docId of docIds) {
    const doc = await kvs.get(`${runPrefix(payload)}:run:${runId}:doc:${docId}`);
    if (!doc) {
      missingDocIds.push(docId);
      continue;
    }
    documents.push({
      docId, title: doc.title, version: doc.version,
      docStatus: doc.docStatus || "current",
      docStatusSource: doc.docStatusSource || "unknown-default-current",
      chunks: doc.chunks,
    });
  }
  return {
    status: missingDocIds.length ? "partial" : "ok",
    runId,
    expectedDocIds: run.expectedDocIds || [],
    documents,
    missingDocIds,
    totalChars: documents.reduce(
      (sum, doc) => sum + doc.chunks.reduce((n, c) => n + c.text.length, 0),
      0
    ),
    detail: missingDocIds.length
      ? `Chunks are missing for expected document(s): ${missingDocIds.join(", ")}. The review is incomplete until they are ingested.`
      : `Returned chunks for ${documents.length} document(s) in one action.`,
  };
}

function claimDedupeKey(doc, c) {
  return [
    doc.docId,
    c.type || "",
    normalizeEntity(c.entity),
    c.quote || "",
    normalizeEntity(c.targetEntity),
    normalizeEntity(c.serviceEntity),
    [...(Array.isArray(c.dependsOn) ? c.dependsOn : c.dependsOn ? [c.dependsOn] : [])]
      .map(normalizeEntity)
      .sort()
      .join(","),
  ].join("|");
}

function submitClaimsForDoc({ doc, proposed, existing, seenClaims, usedClaimIds }) {
  const accepted = [];
  const rejected = [];
  const duplicates = [];
  for (const p of proposed) {
    if (!p || typeof p !== "object" || Array.isArray(p)) {
      rejected.push({ quote: "", reason: "invalid_claim" });
      continue;
    }
    const key = claimDedupeKey(doc, p);
    if (seenClaims.has(key)) {
      duplicates.push({ quote: String(p.quote || "").slice(0, 80), reason: "duplicate_claim" });
      continue;
    }
    let claimId = p.claimId || `C-${existing.length + 1}`;
    if (usedClaimIds.has(claimId)) claimId = `C-${existing.length + 1}`;
    while (usedClaimIds.has(claimId)) claimId = `${claimId}-b`;
    const r = buildClaim(
      { docId: doc.docId, title: doc.title, version: doc.version, text: doc.text },
      { ...p, claimId }
    );
    if (!r.ok) {
      rejected.push({ quote: String(p.quote || "").slice(0, 80), reason: r.reason });
      continue;
    }
    seenClaims.add(claimDedupeKey(doc, r.claim));
    usedClaimIds.add(claimId);
    r.claim.docStatus = doc.docStatus || "current";
    existing.push(r.claim);
    accepted.push({
      claimId,
      type: r.claim.type,
      entity: r.claim.entity,
      entityKey: r.claim.entityKey,
      times: r.claim.times,
      audience: r.claim.audience,
      semantics: r.claim.semantics,
      quoteGate: r.claim.quoteGate,
    });
  }
  return { accepted, rejected, duplicates };
}

export async function submitClaims(payload) {
  logPayload("submitClaims", payload);
  const runId = pickInput(payload, "runId");
  const docId = pickInput(payload, "docId");
  const claimsJson = pickInput(payload, "claimsJson");
  const run = await loadRun(payload, runId);
  if (!run) return { status: "error", detail: `Unknown run ${runId}.` };
  const doc = await kvs.get(`${runPrefix(payload)}:run:${runId}:doc:${docId}`);
  if (!doc) return { status: "error", detail: `Document ${docId} is not part of run ${runId}.` };
  let proposed;
  try {
    proposed = JSON.parse(claimsJson);
  } catch (e) {
    return { status: "error", detail: "claimsJson is not valid JSON." };
  }
  if (!Array.isArray(proposed)) return { status: "error", detail: "claimsJson must be a JSON array." };
  const claimsKey = `${runPrefix(payload)}:run:${runId}:claims`;
  const existing = (await kvs.get(claimsKey)) || [];
  const seenClaims = new Set(
    existing.map((c) => claimDedupeKey({ docId: c.docId }, c))
  );
  const usedClaimIds = new Set(existing.map((c) => c.claimId).filter(Boolean));
  const { accepted, rejected, duplicates } = submitClaimsForDoc({
    doc,
    proposed,
    existing,
    seenClaims,
    usedClaimIds,
  });
  // A resubmission for a document replaces that document's rejected
  // record: corrected claims must be able to clear the quote-gate
  // coverage block instead of being punished forever for the first
  // attempt (Issue #21, functional P1).
  run.rejectedClaims = [
    ...(run.rejectedClaims || []).filter((r) => r.docId !== docId),
    ...rejected.map((r) => ({ ...r, docId })),
  ].slice(-50);
  run.duplicateClaims = (run.duplicateClaims || 0) + duplicates.length;
  await kvs.set(claimsKey, existing);
  await saveRun(payload, run);
  return { status: "ok", accepted, rejected, duplicates, totalClaimsInRun: existing.length };
}

export async function submitClaimsBatch(payload) {
  logPayload("submitClaimsBatch", payload);
  const runId = pickInput(payload, "runId");
  const run = await loadRun(payload, runId);
  if (!run) return { status: "error", detail: `Unknown run ${runId}.` };
  const normalized = normalizeClaimBatches(pickInput(payload, "batchesJson"));
  if (!normalized.ok) return { status: "error", detail: normalized.detail };
  if (!normalized.batches.length && !normalized.errors.length) {
    return { status: "error", detail: "batchesJson must contain at least one {docId, claims} batch." };
  }

  const claimsKey = `${runPrefix(payload)}:run:${runId}:claims`;
  const existing = (await kvs.get(claimsKey)) || [];
  const seenClaims = new Set(
    existing.map((c) => claimDedupeKey({ docId: c.docId }, c))
  );
  const usedClaimIds = new Set(existing.map((c) => c.claimId).filter(Boolean));
  const docsById = new Map();
  const results = normalized.errors.map((error) => ({
    index: error.index,
    docId: error.docId,
    status: "error",
    detail: error.detail,
    accepted: [],
    rejected: [],
    duplicates: [],
  }));
  const allRejected = [];
  let duplicateCount = 0;

  for (const batch of normalized.batches) {
    if (!docsById.has(batch.docId)) {
      docsById.set(
        batch.docId,
        (await kvs.get(`${runPrefix(payload)}:run:${runId}:doc:${batch.docId}`)) || null
      );
    }
    const doc = docsById.get(batch.docId);
    if (!doc) {
      results.push({
        index: batch.index,
        docId: batch.docId,
        status: "error",
        detail: `Document ${batch.docId} is not part of run ${runId}; its ${batch.claims.length} claim(s) were not submitted.`,
        accepted: [],
        rejected: batch.claims.map((claim) => ({
          quote: String(claim?.quote || "").slice(0, 80),
          reason: "document_not_in_run",
        })),
        duplicates: [],
      });
      allRejected.push(
        ...batch.claims.map((claim) => ({
          quote: String(claim?.quote || "").slice(0, 80),
          reason: "document_not_in_run",
          docId: batch.docId,
        }))
      );
      continue;
    }
    const outcome = submitClaimsForDoc({
      doc,
      proposed: batch.claims,
      existing,
      seenClaims,
      usedClaimIds,
    });
    duplicateCount += outcome.duplicates.length;
    allRejected.push(...outcome.rejected.map((r) => ({ ...r, docId: batch.docId })));
    results.push({ index: batch.index, docId: batch.docId, status: "ok", ...outcome });
  }

  results.sort((a, b) => a.index - b.index);
  const resubmittedDocIds = new Set(results.map((r) => r.docId).filter(Boolean));
  run.rejectedClaims = [
    ...(run.rejectedClaims || []).filter((r) => !resubmittedDocIds.has(r.docId)),
    ...allRejected,
  ].slice(-50);
  run.duplicateClaims = (run.duplicateClaims || 0) + duplicateCount;
  await kvs.set(claimsKey, existing);
  await saveRun(payload, run);

  const totals = results.reduce(
    (sum, result) => ({
      accepted: sum.accepted + result.accepted.length,
      rejected: sum.rejected + result.rejected.length,
      duplicates: sum.duplicates + result.duplicates.length,
      errors: sum.errors + (result.status === "error" ? 1 : 0),
    }),
    { accepted: 0, rejected: 0, duplicates: 0, errors: 0 }
  );
  return {
    status: totals.errors ? (totals.accepted || results.some((r) => r.status === "ok") ? "partial" : "error") : "ok",
    runId,
    results,
    totals,
    totalClaimsInRun: existing.length,
    detail: totals.errors
      ? "Some claim batches failed and are named per document; accepted claims from other documents were stored. Do not treat the failed batches as reviewed."
      : `Submitted claims for ${results.length} document(s) in one action.`,
  };
}

function evidenceCards(claims, findings) {
  const byId = new Map(claims.map((c) => [c.claimId, c]));
  return findings.map((f, i) => ({
    findingId: `F-${i + 1}`,
    kind: f.kind || null,
    type: f.type,
    entity: f.entity,
    overlap: f.overlap,
    detail: f.detail || null,
    missing: f.missing || null,
    windows: f.windows || null,
    downgradeReason: f.downgradeReason || null,
    evidence: f.evidence
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((c) => ({ claimId: c.claimId, docId: c.docId || null, docTitle: c.docTitle, docVersion: c.docVersion, quote: c.quote })),
  }));
}

export async function runChecks(payload) {
  logPayload("runChecks", payload);
  const runId = pickInput(payload, "runId");
  const run = await loadRun(payload, runId);
  if (!run) return { status: "error", detail: `Unknown run ${runId}.` };
  const prefix = runPrefix(payload);
  const claims = (await kvs.get(`${prefix}:run:${runId}:claims`)) || [];
  const docs = [];
  const fullDocs = [];
  for (const docId of run.docIds) {
    const doc = await kvs.get(`${prefix}:run:${runId}:doc:${docId}`);
    if (doc) {
      docs.push({
        docId, title: doc.title, version: doc.version ?? null, claims: 0,
        docStatus: doc.docStatus || "current",
        docStatusSource: doc.docStatusSource || "unknown-default-current",
      });
      fullDocs.push({ docId, ...doc });
    }
  }
  // Deterministic safety net over EVERY ingested document: scanner
  // candidates for legs the extractor dropped become server-scanned
  // claims through the same verbatim quote gate, merged with model
  // claims and deduped by docId + normalized quote, source marked
  // "server-scan". scanLegCandidates (landing in core.js) is preferred
  // when present; the service-window scanner always runs as the fallback
  // safety net, and dedupe absorbs any overlap between them.
  // Claims verified against superseded document text are invalidated
  // before anything checks them, however they got stale (re-ingest,
  // orphaned docId, quote no longer present).
  const stalePartition = partitionStaleClaims(claims, fullDocs);
  let staleClaimsRemoved = stalePartition.stale.length;
  if (staleClaimsRemoved) {
    claims.length = 0;
    claims.push(...stalePartition.kept);
    await kvs.set(`${prefix}:run:${runId}:claims`, claims);
  }
  staleClaimsRemoved += run.staleClaimsRemoved || 0;
  const scanners = [
    ...(scanLegCandidates ? [scanLegCandidates] : []),
    scanServiceWindowCandidates,
  ];
  const scanMerge = mergeServerScanCandidates({
    docs: fullDocs,
    claims,
    scanners,
    buildClaimFn: buildClaim,
  });
  if (scanMerge.added.length) {
    claims.push(...scanMerge.added);
    await kvs.set(`${prefix}:run:${runId}:claims`, claims);
  }
  for (const d of docs) d.claims = claims.filter((c) => c.docId === d.docId).length;
  const gated = applyUnknownGate(coreRunChecks(claims), claims);
  const cards = evidenceCards(claims, gated.findings);
  const documentsWithNoClaims = docs.filter((d) => d.claims === 0);
  const expectedScope = assessExpectedScope({
    expectedDocIds: run.expectedDocIds || [],
    expectedDocuments: run.expectedDocuments || [],
    ingestedDocIds: docs.map((d) => d.docId),
    failures: run.failures || [],
    scopeFailures: run.scopeFailures || [],
    scopeIntegrity: run.scopeIntegrity || null,
  });
  const nonCurrentDocuments = docs.filter((d) => d.docStatus !== "current");
  const usableClaims = claims.filter((c) => c.docStatus === "current" || !c.docStatus);
  const coverageReasons = [...expectedScope.coverageReasons];
  // A review that read nothing, accepted nothing, or had claims rejected
  // by the quote gate is never "complete": reporting no contradiction on
  // an empty or partially rejected claim set would be a false clean.
  if (docs.length === 0) coverageReasons.push("no_documents_ingested");
  if (gated.totalClaims === 0) coverageReasons.push("no_accepted_claims");
  if ((run.rejectedClaims || []).length) coverageReasons.push("claims_rejected_by_quote_gate");
  if ((run.failures || []).length) coverageReasons.push("failed_document_reads");
  if (gated.gateFired) coverageReasons.push("unknown_share_above_threshold");
  if (documentsWithNoClaims.length) coverageReasons.push("documents_with_no_accepted_claims");
  // Non-current documents are excluded from checks; a review that
  // silently skipped superseded pages is not complete.
  if (nonCurrentDocuments.length) coverageReasons.push("non_current_documents_excluded");
  if (scanMerge.errors) coverageReasons.push("server_scan_errors");
  if (staleClaimsRemoved) coverageReasons.push("stale_claims_invalidated");
  // Claims that exist only on superseded/archived documents check
  // nothing: that is incomplete, not a clean review.
  if (docs.length > 0 && claims.length > 0 && usableClaims.length === 0) {
    coverageReasons.push("no_current_document_claims");
  }
  const coverageStatus = coverageReasons.length ? "incomplete" : "complete";
  const coverageBlock = {
    documents: docs,
    // With an expected scope this is ingested/expected (plus any extra
    // documents actually attempted); without one it keeps the legacy
    // ingested-plus-failures denominator.
    totalDocumentsAttempted: expectedScope.hasExpectedScope
      ? expectedScope.totalDocumentsAttempted
      : docs.length + (run.failures || []).length,
    ingestedDocuments: docs.length,
    failedDocuments: (run.failures || []).length,
    expectedDocIds: expectedScope.expectedDocIds,
    expectedDocuments: expectedScope.expectedDocuments,
    expectedDocumentCount: expectedScope.expectedDocumentCount,
    ingestedExpectedCount: expectedScope.ingestedExpectedCount,
    missingExpectedDocuments: expectedScope.missingExpectedDocuments,
    scopeFailures: run.scopeFailures || [],
    explicitDocIds: expectedScope.explicitDocIds,
    selectorDiscoveredCount: expectedScope.selectorDiscoveredCount,
    selectorDiscoveredDocIds: expectedScope.selectorDiscoveredDocIds,
    expandedDocIds: expectedScope.expandedDocIds,
    unexpectedIngestedDocIds: expectedScope.unexpectedIngestedDocIds,
    integrityDetails: expectedScope.integrityDetails,
    nonCurrentDocuments,
    serverScan: {
      scanner: scanLegCandidates ? "scanLegCandidates+scanServiceWindowCandidates" : "scanServiceWindowCandidates",
      candidates: scanMerge.candidates,
      added: scanMerge.added.length,
      duplicates: scanMerge.duplicates,
      rejected: scanMerge.rejected,
      errors: scanMerge.errors || 0,
    },
    staleClaimsRemoved,
    documentsWithNoClaims,
    rejectedClaims: (run.rejectedClaims || []).length,
    duplicateClaims: run.duplicateClaims || 0,
    totalClaims: gated.totalClaims,
    unknownClaims: gated.unknownClaims,
    unknownShare: Math.round(gated.unknownShare * 1000) / 1000,
    unknownGateFired: gated.gateFired,
    coverageReasons,
    coverageStatus,
  };
  if (run.staleClaimsRemoved) {
    run.staleClaimsRemoved = 0;
    await saveRun(payload, run);
  }
  await kvs.set(`${prefix}:run:${runId}:findings`, cards);
  await kvs.set(`${prefix}:run:${runId}:coverage`, coverageBlock);
  await updateRunIndex(payload, {
    runId, label: run.label, createdAt: run.createdAt,
    lastCheckedAt: new Date().toISOString(),
    coverageStatus, findingCount: cards.length,
  });
  return {
    status: "ok",
    coverageStatus,
    failures: run.failures || [],
    coverage: coverageBlock,
    findings: cards,
    reportMarkdown: insertExpectedScopeReport(
      buildReviewReport({
        coverageStatus,
        coverage: coverageBlock,
        failures: run.failures || [],
        findings: cards,
      }),
      { ...expectedScope, nonCurrentDocuments }
    ),
  };
}

export async function getRunFindings(payload) {
  const runId = pickInput(payload, "runId");
  const run = await loadRun(payload, runId);
  if (!run) return { status: "error", detail: `Unknown run ${runId}.` };
  const prefix = runPrefix(payload);
  const cards = (await kvs.get(`${prefix}:run:${runId}:findings`)) || [];
  const claims = (await kvs.get(`${prefix}:run:${runId}:claims`)) || [];
  const storedCoverage = await kvs.get(`${prefix}:run:${runId}:coverage`);
  if (!storedCoverage) {
    // Checks have not run: say so. Never report a not-yet-run review as
    // complete with zero findings.
    return {
      status: "not_run",
      coverageStatus: "incomplete",
      failures: run.failures || [],
      totalClaims: claims.length,
      coverage: null,
      documents: run.docIds,
      findings: [],
      reportMarkdown: buildReviewReport({
        coverageStatus: "not_run",
        coverage: { documents: [], totalClaims: claims.length, coverageReasons: ["checks_not_run"] },
        failures: run.failures || [],
        findings: [],
      }),
    };
  }
  const expectedScope = assessExpectedScope({
    expectedDocIds: run.expectedDocIds || storedCoverage?.expectedDocIds || [],
    expectedDocuments: run.expectedDocuments || storedCoverage?.expectedDocuments || [],
    ingestedDocIds: (storedCoverage?.documents || []).map((d) => d.docId),
    failures: run.failures || [],
    scopeFailures: run.scopeFailures || storedCoverage?.scopeFailures || [],
    scopeIntegrity: run.scopeIntegrity || {
      explicitDocIds: storedCoverage?.explicitDocIds || [],
      selectorDiscoveredDocIds: storedCoverage?.selectorDiscoveredDocIds || [],
      expandedDocIds: storedCoverage?.expandedDocIds || [],
      details: storedCoverage?.integrityDetails || [],
    },
  });
  const coverageStatus =
    (storedCoverage.coverageReasons || []).length > 0 ||
    (run.failures || []).length > 0 ||
    (run.scopeFailures || []).length > 0 ||
    expectedScope.coverageReasons.length > 0 ||
    expectedScope.missingExpectedDocuments.length > 0 ||
    (storedCoverage?.coverageReasons || []).length > 0 ||
    storedCoverage?.unknownGateFired ||
    (storedCoverage?.nonCurrentDocuments || []).length > 0 ||
    (storedCoverage?.documentsWithNoClaims || []).length > 0
      ? "incomplete"
      : "complete";
  return {
    status: "ok",
    coverageStatus,
    failures: run.failures || [],
    scopeFailures: run.scopeFailures || [],
    expectedDocIds: expectedScope.expectedDocIds,
    missingExpectedDocuments: expectedScope.missingExpectedDocuments,
    selectorDiscoveredCount: expectedScope.selectorDiscoveredCount,
    expandedDocIds: expectedScope.expandedDocIds,
    integrityDetails: expectedScope.integrityDetails,
    totalClaims: claims.length,
    coverage: storedCoverage || null,
    documents: run.docIds,
    findings: cards,
    reportMarkdown: insertExpectedScopeReport(
      buildReviewReport({
        coverageStatus,
        coverage: storedCoverage || { documents: [], totalClaims: claims.length },
        failures: run.failures || [],
        findings: cards,
      }),
      { ...expectedScope, nonCurrentDocuments: storedCoverage?.nonCurrentDocuments || [] }
    ),
  };
}


// ---------------------------------------------------------------------------
// Closure flow (design v0.2 §9/§11): approval token -> remediation issue
// bound to the finding -> re-check against a fresh run -> human-confirmed
// close. A finding never closes because an issue is Done; it closes when
// a fresh review of the sources no longer reproduces the contradiction
// (pending-close) AND a human confirms the close.
// ---------------------------------------------------------------------------
export async function issueApprovalToken(payload) {
  logPayload("issueApprovalToken", payload);
  const runId = pickInput(payload, "runId");
  const findingId = pickInput(payload, "findingId");
  const rawProjectKey = pickInput(payload, "projectKey");
  const summary = pickInput(payload, "summary");
  const description = pickInput(payload, "description") || "";
  if (!rawProjectKey || !summary) {
    return {
      status: "error",
      detail: "projectKey and summary are required so the approval token can bind the exact remediation issue text the user approved.",
    };
  }
  const normalizedProject = normalizeProjectKeyInput(rawProjectKey);
  if (!normalizedProject.ok) return { status: "error", detail: normalizedProject.detail };
  const projectKey = normalizedProject.projectKey;
  const run = await loadRun(payload, runId);
  if (!run) return { status: "error", detail: `Unknown run ${runId}.` };
  const prefix = runPrefix(payload);
  const cards = (await kvs.get(`${prefix}:run:${runId}:findings`)) || [];
  const card = cards.find((c) => c.findingId === findingId);
  if (!card) return { status: "error", detail: `Finding ${findingId} not found in run ${runId}. Run the checks first.` };
  const contentHash = findingContentHash(card);
  const issueTextHash = remediationIssueTextHash({ projectKey, summary, description });
  const token = globalThis.crypto?.randomUUID
    ? `at-${globalThis.crypto.randomUUID()}`
    : `at${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 8).toString(36)}${Math.floor(Math.random() * 36 ** 8).toString(36)}`;
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  await kvs.set(`${prefix}:run:${runId}:token:${token}`, {
    runId, findingId, contentHash, issueTextHash, used: false, createdAt: new Date().toISOString(), expiresAt,
  });
  return {
    status: "ok", approvalToken: token, runId, findingId, contentHash, issueTextHash, expiresAt,
    finding: { type: card.type, entity: card.entity, overlap: card.overlap, evidenceCount: (card.evidence || []).length },
    detail: "One-time token bound to this finding's current content and the exact remediation issue project, summary and description. If either changes, the token stops working.",
  };
}

export async function recheckFinding(payload) {
  logPayload("recheckFinding", payload);
  const runId = pickInput(payload, "runId");
  const findingId = pickInput(payload, "findingId");
  const recheckRunId = pickInput(payload, "recheckRunId");
  const run = await loadRun(payload, runId);
  if (!run) return { status: "error", detail: `Unknown run ${runId}.` };
  const recheckRun = await loadRun(payload, recheckRunId);
  if (!recheckRun) return { status: "error", detail: `Unknown recheck run ${recheckRunId}. Run a fresh review first.` };
  const prefix = runPrefix(payload);
  const cards = (await kvs.get(`${prefix}:run:${runId}:findings`)) || [];
  const card = cards.find((c) => c.findingId === findingId);
  if (!card) return { status: "error", detail: `Finding ${findingId} not found in run ${runId}.` };
  const freshCards = await kvs.get(`${prefix}:run:${recheckRunId}:findings`);
  const freshClaims = await kvs.get(`${prefix}:run:${recheckRunId}:claims`);
  const freshCoverage = await kvs.get(`${prefix}:run:${recheckRunId}:coverage`);
  const originalScope = uniqueStrings([
    ...(run.docIds || []),
    ...(run.expectedDocIds || []),
  ]);
  const missingDocs = originalScope.filter((docId) => !(recheckRun.docIds || []).includes(docId));
  if (recheckRunId === runId) {
    return { status: "error", detail: "The recheck run must be a fresh review, not the original run itself." };
  }
  const recheckProblems = [];
  if (!Array.isArray(freshCards) || !freshCoverage) recheckProblems.push("the fresh review has not run its checks");
  if ((recheckRun.failures || []).length) recheckProblems.push("the fresh review has failed document reads");
  if (freshCoverage?.unknownGateFired) recheckProblems.push("the fresh review exceeded the unknown-share threshold");
  if ((freshCoverage?.documentsWithNoClaims || []).length) recheckProblems.push("the fresh review extracted no accepted claims from at least one document");
  if ((freshCoverage?.coverageReasons || []).includes("no_documents_ingested")) recheckProblems.push("the fresh review ingested no documents");
  if ((freshCoverage?.coverageReasons || []).includes("no_accepted_claims")) recheckProblems.push("the fresh review accepted no claims");
  if ((freshCoverage?.missingExpectedDocuments || []).length) recheckProblems.push(`the fresh review is missing expected documents: ${freshCoverage.missingExpectedDocuments.map((d) => d.title || d.docId).join(", ")}`);
  if ((recheckRun.scopeFailures || []).length || (freshCoverage?.scopeFailures || []).length) recheckProblems.push("the fresh review scope discovery was incomplete");
  if ((freshCoverage?.coverageReasons || []).includes("selector_expanded_scope")) recheckProblems.push("the fresh review scope was expanded by a selector beyond the named documents (selector_expanded_scope)");
  if ((freshCoverage?.coverageReasons || []).includes("scope_mismatch")) recheckProblems.push("the fresh review ingested documents outside its expected scope (scope_mismatch)");
  if ((freshCoverage?.coverageReasons || []).includes("no_current_document_claims")) recheckProblems.push("the fresh review has claims only on non-current documents");
  if (missingDocs.length) recheckProblems.push(`the fresh review does not cover the original documents: ${missingDocs.join(", ")}`);
  if (recheckProblems.length) {
    const state = {
      findingId,
      state: "needs_recheck",
      checkedAt: new Date().toISOString(),
      recheckRunId,
      detail: `This re-check cannot close the finding because ${recheckProblems.join("; ")}.`,
    };
    await kvs.set(`${prefix}:run:${runId}:finding:${findingId}:state`, state);
    await updateMonitoredFinding(payload, runId, findingId, { state: "needs_recheck" });
    return { status: "error", ...state };
  }
  const assessment = assessFindingRecheck({
    freshCards,
    card,
    freshClaims,
    coverage: freshCoverage,
    freshRunCreatedAt: recheckRun.createdAt || null,
    originalRunCreatedAt: run.createdAt || null,
  });
  const state = {
    findingId,
    state: assessment.state,
    checkedAt: new Date().toISOString(),
    recheckRunId,
    detail:
      assessment.state === "open"
        ? "The fresh review still reproduces this contradiction from the current sources."
        : assessment.state === "pending_close"
          ? "The fresh review no longer reproduces this contradiction, with complete coverage and the original evidence legs represented. A human must still confirm the close."
          : `This re-check cannot close the finding because ${assessment.reasons.join("; ")}.`,
    ...(assessment.relatedFindingIds ? { relatedFindingIds: assessment.relatedFindingIds } : {}),
    ...(assessment.missingLegs ? { missingLegs: assessment.missingLegs } : {}),
  };
  await kvs.set(`${prefix}:run:${runId}:finding:${findingId}:state`, state);
  await updateMonitoredFinding(
    payload,
    runId,
    findingId,
    assessment.state === "needs_recheck"
      ? { state: state.state }
      : { state: state.state, changedDocs: [] }
  );
  return { status: "ok", ...state };
}

export async function confirmCloseFinding(payload) {
  logPayload("confirmCloseFinding", payload);
  const runId = pickInput(payload, "runId");
  const findingId = pickInput(payload, "findingId");
  const run = await loadRun(payload, runId);
  if (!run) return { status: "error", detail: `Unknown run ${runId}.` };
  const prefix = runPrefix(payload);
  const key = `${prefix}:run:${runId}:finding:${findingId}:state`;
  const state = await kvs.get(key);
  if (!state || state.state !== "pending_close") {
    return { status: "error", detail: "This finding is not pending close. A re-check must first show the contradiction is gone from the sources." };
  }
  const closed = { ...state, state: "closed", closedAt: new Date().toISOString(), closedBy: ctxOf(payload).accountId };
  await kvs.set(key, closed);
  await updateMonitoredFinding(payload, runId, findingId, { state: "closed" });
  return { status: "ok", ...closed };
}

export async function getFindingState(payload) {
  const runId = pickInput(payload, "runId");
  const findingId = pickInput(payload, "findingId");
  const run = await loadRun(payload, runId);
  if (!run) return { status: "error", detail: `Unknown run ${runId}.` };
  const prefix = runPrefix(payload);
  const state = await kvs.get(`${prefix}:run:${runId}:finding:${findingId}:state`);
  const remediation = await kvs.get(`${prefix}:run:${runId}:finding:${findingId}:remediation`);
  return { status: "ok", runId, findingId, state: state || { findingId, state: "open" }, remediation: remediation || null };
}

// ---------------------------------------------------------------------------
// Seed the Harbor Lights demo dataset into a Confluence space and a Jira
// project, as the invoking user. Idempotent: pages/issues that already
// exist (same title / same [HL-10x] label) are reported as skipped, never
// duplicated or overwritten. Returns the created page IDs and issue keys
// so a review can start immediately.
// ---------------------------------------------------------------------------
export async function seedDemoData(payload) {
  logPayload("seedDemoData", payload);
  const rawSpaceKey = pickInput(payload, "spaceKey");
  const rawProjectKey = pickInput(payload, "projectKey");
  if (!rawSpaceKey || !rawProjectKey) {
    return { status: "error", detail: "seed-demo-data needs spaceKey and projectKey inputs." };
  }
  const normalizedSpace = normalizeSpaceKeyInput(rawSpaceKey);
  if (!normalizedSpace.ok) return { status: "error", detail: normalizedSpace.detail };
  const normalizedProject = normalizeProjectKeyInput(rawProjectKey);
  if (!normalizedProject.ok) return { status: "error", detail: normalizedProject.detail };
  const spaceKey = normalizedSpace.spaceKey;
  const projectKey = normalizedProject.projectKey;
  const conf = api.asUser();
  const spaceRes = await conf.requestConfluence(route`/wiki/api/v2/spaces?keys=${spaceKey}`);
  if (!spaceRes.ok) {
    return { status: "error", httpStatus: spaceRes.status, detail: `Looking up Confluence space ${spaceKey} failed with HTTP ${spaceRes.status}.` };
  }
  const spaces = await spaceRes.json();
  const space = spaces.results && spaces.results[0];
  if (!space) {
    return { status: "error", detail: `No Confluence space with key ${spaceKey} was found. Create the space first, then seed again.` };
  }
  const pages = [];
  for (const page of DEMO_PAGES) {
    // Confluence v2 filter params are kebab-case (space-id); spaceId is
    // silently ignored and title search then matches same-titled pages in
    // OTHER spaces (live bug 2026-12-12: seeding a fresh space reported
    // the old space's pages as seeded and created nothing). Filter
    // defensively on the returned spaceId as well.
    const foundRes = await conf.requestConfluence(
      route`/wiki/api/v2/pages?space-id=${space.id}&title=${page.title}`
    );
    const found = foundRes.ok ? await foundRes.json() : null;
    const existing = found && (found.results || []).find(
      (p) => String(p.spaceId) === String(space.id) && p.title === page.title
    );
    if (existing) {
      pages.push({ key: page.key, title: page.title, pageId: String(existing.id), created: false });
      continue;
    }
    const createRes = await conf.requestConfluence(route`/wiki/api/v2/pages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        spaceId: space.id,
        title: page.title,
        status: "current",
        body: { representation: "storage", value: page.html },
      }),
    });
    if (!createRes.ok) {
      pages.push({ key: page.key, title: page.title, pageId: null, created: false, httpStatus: createRes.status });
      continue;
    }
    const created = await createRes.json();
    pages.push({ key: page.key, title: page.title, pageId: String(created.id), created: true });
  }
  const issues = [];
  const categoryFor = { "Done": "done", "In Progress": "indeterminate", "To Do": "new" };
  for (const issue of DEMO_ISSUES) {
    const jql = `project = ${projectKey} AND summary ~ "${issue.label}"`;
    const searchRes = await conf.requestJira(
      route`/rest/api/3/search/jql?jql=${jql}&fields=summary,status`
    );
    const search = searchRes.ok ? await searchRes.json() : null;
    const hit = search && (search.issues || []).find((i) => (i.fields?.summary || "").includes(issue.label));
    let key = hit && hit.key;
    let created = false;
    if (!key) {
      const createRes = await conf.requestJira(route`/rest/api/3/issue`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          fields: {
            project: { key: projectKey },
            summary: issue.summary,
            issuetype: { name: "Task" },
            description: textToAdf(issue.description),
          },
        }),
      });
      if (!createRes.ok) {
        issues.push({ label: issue.label, key: null, created: false, httpStatus: createRes.status });
        continue;
      }
      key = (await createRes.json()).key;
      created = true;
    }
    // Move to the fixture status by status category, so localized
    // workflow names (e.g. Japanese) still land correctly.
    let statusName = hit ? hit.fields?.status?.name : null;
    const wantCategory = categoryFor[issue.targetStatus];
    const haveCategory = hit ? hit.fields?.status?.statusCategory?.key : "new";
    if (key && wantCategory && haveCategory !== wantCategory) {
      const trRes = await conf.requestJira(route`/rest/api/3/issue/${key}/transitions`);
      const tr = trRes.ok ? await trRes.json() : null;
      const t = tr && (tr.transitions || []).find((x) => x.to?.statusCategory?.key === wantCategory);
      if (t) {
        const doneRes = await conf.requestJira(route`/rest/api/3/issue/${key}/transitions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ transition: { id: t.id } }),
        });
        if (doneRes.ok) statusName = t.to.name;
      }
    }
    issues.push({ label: issue.label, key, created, statusName: statusName || issue.targetStatus });
  }
  const failed = pages.filter((p) => !p.pageId).length + issues.filter((i) => !i.key).length;
  // Ready-to-paste prompts: scope named by space/project/titles, the
  // returned IDs embedded machine-side — nobody types a page ID.
  const { readyToPastePrompt, scenePrompts } = buildSeedPrompts({
    spaceKey,
    projectKey,
    pages,
    issues,
  });
  return {
    status: failed ? "partial" : "ok",
    spaceKey,
    spaceId: String(space.id),
    projectKey,
    pages,
    issues,
    readyToPastePrompt,
    scenePrompts,
    // Detail must agree with the manifest instruction: Scene A is
    // the default next step, and the full-demo readyToPastePrompt
    // is never pasted as the default (final-audit P1, seed copy).
    detail: failed
      ? `${failed} demo item(s) could not be created; see httpStatus per item. Re-running seed-demo-data is safe and will only create what is missing. Say which items failed; only complete scenes in scenePrompts can run (Scene A first if it is complete). Do not paste the full-demo readyToPastePrompt as the default; it covers only the items that seeded and is only for when the user explicitly asks for the full demo.`
      : "Harbor Lights demo data is seeded. Default next step is Scene A: say in one line that the demo is seeded and ask \"Run Scene A now?\" — if the user says yes (or already asked for seed + review), run scenePrompts.A yourself in this conversation. Do not paste the full-demo readyToPastePrompt as the default; it covers all 12 pages and four issues and is only for when the user explicitly asks for the full demo. scenePrompts.B and scenePrompts.C are optional follow-ups after Scene A. Nobody needs to type a page ID.",
  };
}

// ---------------------------------------------------------------------------
// Read-only evidence board (Forge Custom UI global pages in Jira and
// Confluence). The resolver only reads the invoking user's own runs —
// the same per-user KVS prefix the agent actions write — and performs
// no writes. Closure state and the remediation issue key are joined
// onto each finding card so the board shows the full loop at a glance.
// ---------------------------------------------------------------------------
export async function getDashboardData(payload) {
  const prefix = runPrefix(payload);
  // Issue links for the board: only built from an https siteUrl in the
  // invocation context; absent that, the board shows the bare key.
  const siteUrl = normalizeSiteUrl(
    payload && payload.context && payload.context.siteUrl
  );
  const index = (await kvs.get(`${prefix}:run-index`)) || [];
  const runs = [];
  for (const entry of index.slice(0, 10)) {
    const run = await loadRun(payload, entry.runId);
    if (!run) continue;
    const cards = (await kvs.get(`${prefix}:run:${entry.runId}:findings`)) || [];
    const coverage = (await kvs.get(`${prefix}:run:${entry.runId}:coverage`)) || null;
    const coverageStatus = !coverage
      ? null
      : (run.failures || []).length > 0 ||
          (run.scopeFailures || []).length > 0 ||
          (coverage.coverageReasons || []).length > 0 ||
          (coverage.missingExpectedDocuments || []).length > 0 ||
          coverage.unknownGateFired ||
          (coverage.nonCurrentDocuments || []).length > 0 ||
          (coverage.documentsWithNoClaims || []).length > 0
        ? "incomplete"
        : "complete";
    // Evidence backlinks: sourceUrl only from a known docId + the
    // validated siteUrl. Cards stored before docId was kept on
    // evidence fall back to an unambiguous title -> docId match over
    // this run's own documents; ambiguous/absent stays unlinked.
    const docIdByTitle = new Map();
    if (siteUrl) {
      for (const docId of run.docIds || []) {
        const doc = await kvs.get(`${prefix}:run:${entry.runId}:doc:${docId}`);
        if (!doc || !doc.title) continue;
        docIdByTitle.set(doc.title, docIdByTitle.has(doc.title) ? null : docId);
      }
    }
    const withSourceUrls = (card) => ({
      ...card,
      evidence: (card.evidence || []).map((e) => ({
        ...e,
        sourceUrl: sourceUrlForDocId(
          siteUrl,
          e.docId || (e.docTitle ? docIdByTitle.get(e.docTitle) : null)
        ),
      })),
    });
    const findings = [];
    for (const rawCard of cards) {
      const card = withSourceUrls(rawCard);
      const state = await kvs.get(
        `${prefix}:run:${entry.runId}:finding:${card.findingId}:state`
      );
      const remediation = await kvs.get(
        `${prefix}:run:${entry.runId}:finding:${card.findingId}:remediation`
      );
      const remediationIssueKey =
        (remediation && remediation.issueKey) || null;
      findings.push({
        ...card,
        closureState: (state && state.state) || "open",
        closedAt: (state && state.closedAt) || null,
        remediationIssueKey,
        remediationIssueUrl:
          (remediation && remediation.issueUrl) ||
          (siteUrl && remediationIssueKey
            ? `${siteUrl}/browse/${encodeURIComponent(remediationIssueKey)}`
            : null),
      });
    }
    runs.push({
      runId: entry.runId,
      label: run.label || entry.label || "review",
      createdAt: run.createdAt || entry.createdAt || null,
      lastCheckedAt: entry.lastCheckedAt || null,
      coverageStatus,
      coverage,
      failures: run.failures || [],
      findingCount: entry.findingCount ?? cards.length,
      findings,
    });
  }
  console.log(`getDashboard runs=${runs.length}`);
  return { status: "ok", runs };
}

const resolver = new Resolver();
resolver.define("getDashboard", async (req) =>
  getDashboardData({ context: (req && req.context) || {} })
);
export const handler = resolver.getDefinitions();
