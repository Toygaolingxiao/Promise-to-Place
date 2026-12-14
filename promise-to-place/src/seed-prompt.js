// Ready-to-paste review prompts for seed-demo-data.
//
// The judge should never have to type (or even see) a Confluence page
// ID. seed-demo-data returns these prompts with the seeded scope named
// in human terms (space, project, document titles) and the returned
// page IDs / issue keys embedded machine-side, so pasting the prompt
// into Rovo Chat — or the agent running it straight after seeding —
// ingests exactly the seeded documents, never a search-index guess.
//
// Scene subsets are by demo document key / issue label (title mapping):
//   A — Main Hall doors vs sound check (public promise, run-of-show,
//       sound-check plan, security manual, change record, HL-101)
//   B — Rain-plan dependency chain (venue notes, supplier summary,
//       rain plan, budget)
//   C — Step-free east entrance (public programme, venue notes,
//       security manual, volunteer guide, change record, HL-102/104)
// A scene prompt is only built when every document in its subset was
// seeded successfully; a partial seed never yields a prompt that
// silently reviews less than the scene names.

export const DEMO_SCENES = {
  A: {
    name: "Scene A — Main Hall doors vs sound check",
    pageKeys: ["02", "04", "05", "06", "11"],
    issueLabels: ["HL-101"],
  },
  B: {
    name: "Scene B — rain-plan dependency chain",
    pageKeys: ["03", "08", "09", "10"],
    issueLabels: [],
  },
  C: {
    name: "Scene C — step-free east entrance",
    pageKeys: ["02", "03", "06", "07", "11"],
    issueLabels: ["HL-102", "HL-104"],
  },
};

function promptFor({ spaceKey, projectKey, scopeName, pages, issues }) {
  const pageIds = pages.map((p) => String(p.pageId));
  const issueKeys = issues.map((i) => i.key);
  const titles = pages.map((p) => `"${p.title}"`).join(", ");
  const issuePart = issues.length
    ? ` and the Jira issues ${issues.map((i) => i.key).join(", ")} in project ${projectKey}`
    : "";
  const ingestParts = [];
  if (pageIds.length) ingestParts.push(`pageIdsJson=${JSON.stringify(pageIds)}`);
  if (issueKeys.length) ingestParts.push(`issueKeysJson=${JSON.stringify(issueKeys)}`);
  return (
    `Run a Promise to Place consistency review of ${scopeName}: ` +
    `the Harbor Lights demo pages ${titles} in Confluence space ${spaceKey}${issuePart}. ` +
    `Ingest exactly this seeded scope in one ingest-scope call ` +
    `(${ingestParts.join(", ")}) — do not search for the documents and ` +
    `do not ask me for page IDs. Then extract claims, run the checks, ` +
    `report every finding with its verbatim evidence, and tell me when ` +
    `the evidence board is ready to open.`
  );
}

// pages: [{key, title, pageId}], issues: [{label, key}] as returned by
// seed-demo-data (pageId/key null when creation failed).
export function buildSeedPrompts({ spaceKey, projectKey, pages, issues }) {
  const seededPages = (pages || []).filter((p) => p && p.pageId);
  const seededIssues = (issues || []).filter((i) => i && i.key);
  const readyToPastePrompt =
    seededPages.length || seededIssues.length
      ? promptFor({
          spaceKey,
          projectKey,
          scopeName: "the full seeded Harbor Lights demo",
          pages: seededPages,
          issues: seededIssues,
        })
      : null;
  const scenePrompts = {};
  for (const [scene, def] of Object.entries(DEMO_SCENES)) {
    const scenePages = def.pageKeys.map((k) => seededPages.find((p) => p.key === k));
    const sceneIssues = def.issueLabels.map((l) =>
      seededIssues.find((i) => i.label === l)
    );
    if (scenePages.some((p) => !p) || sceneIssues.some((i) => !i)) continue;
    scenePrompts[scene] = promptFor({
      spaceKey,
      projectKey,
      scopeName: def.name,
      pages: scenePages,
      issues: sceneIssues,
    });
  }
  return { readyToPastePrompt, scenePrompts };
}
