// Evidence backlinks: build a source URL only from a known docId and
// a validated https siteUrl from the invocation context. Anything
// else returns null and the board shows the plain source title — a
// URL is never fabricated from a title or a guess.
//
// docId shapes (see index.js ingest): "page-<numeric page id>" for
// Confluence, "issue-<KEY>" for Jira.

export function normalizeSiteUrl(raw) {
  return typeof raw === "string" && /^https:\/\/[^\s/]+/.test(raw)
    ? raw.replace(/\/+$/, "")
    : null;
}

export function sourceUrlForDocId(siteUrl, docId) {
  const site = normalizeSiteUrl(siteUrl);
  if (!site || typeof docId !== "string") return null;
  const page = docId.match(/^page-(\d+)$/);
  if (page) return `${site}/wiki/pages/viewpage.action?pageId=${page[1]}`;
  const issue = docId.match(/^issue-([A-Za-z][A-Za-z0-9_]*-\d+)$/);
  if (issue) return `${site}/browse/${encodeURIComponent(issue[1])}`;
  return null;
}
