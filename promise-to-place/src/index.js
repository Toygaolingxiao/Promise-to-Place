import api, { route, storage } from "@forge/api";

// ---------------------------------------------------------------------------
// M1 feasibility build.
// Every action logs the exact payload it received (test data only), because
// pinning down the real payload shape Forge hands to Rovo action functions
// is itself one of the M1 questions.
// ---------------------------------------------------------------------------

export function messageLogger(payload) {
  console.log(`Logging message: ${payload.message}`);
}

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
    console.log(`${actionName} payload: ${JSON.stringify(payload)}`);
  } catch (e) {
    console.log(`${actionName}: payload could not be stringified`);
  }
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

function simpleHash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  }
  return h.toString(36);
}

// ---------------------------------------------------------------------------
// Read one Jira issue by key.
// ---------------------------------------------------------------------------
export async function fetchJiraIssue(payload) {
  logPayload("fetchJiraIssue", payload);
  const issueKey = pickInput(payload, "issueKey");
  if (!issueKey) {
    return { status: "error", detail: "No issueKey input was provided." };
  }
  const res = await api
    .asApp()
    .requestJira(route`/rest/api/3/issue/${issueKey}`);
  if (!res.ok) {
    const body = await res.text();
    console.log(`fetchJiraIssue failed: HTTP ${res.status} ${body}`);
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
  };
}

// ---------------------------------------------------------------------------
// Read one Confluence page by numeric page ID.
// ---------------------------------------------------------------------------
export async function fetchConfluencePage(payload) {
  logPayload("fetchConfluencePage", payload);
  const pageId = pickInput(payload, "pageId");
  if (!pageId) {
    return { status: "error", detail: "No pageId input was provided." };
  }
  const res = await api
    .asApp()
    .requestConfluence(
      route`/wiki/rest/api/content/${pageId}?expand=body.storage,version,space`
    );
  if (!res.ok) {
    const body = await res.text();
    console.log(`fetchConfluencePage failed: HTTP ${res.status} ${body}`);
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
    spaceKey: page.space?.key ?? null,
    version: page.version?.number ?? null,
    bodyText: bodyText.slice(0, 3000),
  };
}

// ---------------------------------------------------------------------------
// Create one remediation Task. Duplicate guard: an app-storage record keyed
// by a hash of (projectKey, summary, description); a repeat submit returns
// the existing issue key instead of creating a second issue.
// ---------------------------------------------------------------------------
export async function createRemediationIssue(payload) {
  logPayload("createRemediationIssue", payload);
  const projectKey = pickInput(payload, "projectKey");
  const summary = pickInput(payload, "summary");
  const description = pickInput(payload, "description") || "";
  if (!projectKey || !summary) {
    return {
      status: "error",
      detail: "projectKey and summary inputs are required.",
    };
  }

  const dedupeKey = `remediation-${simpleHash(
    `${projectKey}|${summary}|${description}`
  )}`;
  const existingKey = await storage.get(dedupeKey);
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

  const res = await api.asApp().requestJira(route`/rest/api/3/issue`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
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
    const body = await res.text();
    console.log(`createRemediationIssue failed: HTTP ${res.status} ${body}`);
    return {
      status: "error",
      httpStatus: res.status,
      detail: `Creating the issue in project ${projectKey} failed with HTTP ${res.status}.`,
    };
  }
  const created = await res.json();
  await storage.set(dedupeKey, created.key);
  console.log(`createRemediationIssue: created ${created.key}`);
  return { status: "created", key: created.key, id: created.id };
}
