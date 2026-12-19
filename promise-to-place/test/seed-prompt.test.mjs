// Seed ready-to-paste prompts + evidence backlink URL building +
// manifest shell limits (agent display name, description/starters).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSeedPrompts, DEMO_SCENES } from "../src/seed-prompt.js";
import { DEMO_PAGES, DEMO_ISSUES } from "../src/demo-data.js";
import { normalizeSiteUrl, sourceUrlForDocId } from "../src/source-links.js";

const fullPages = DEMO_PAGES.map((p, i) => ({
  key: p.key, title: p.title, pageId: String(1000 + i), created: true,
}));
const fullIssues = DEMO_ISSUES.map((d, i) => ({
  label: d.label, key: `PTP-${i + 1}`, created: true,
}));

test("ready prompt names scope by space/project/titles, IDs embedded", () => {
  const { readyToPastePrompt } = buildSeedPrompts({
    spaceKey: "HLDEMO", projectKey: "PTP", pages: fullPages, issues: fullIssues,
  });
  assert.match(readyToPastePrompt, /Confluence space HLDEMO/);
  assert.match(readyToPastePrompt, /project PTP/);
  for (const p of fullPages) assert.ok(readyToPastePrompt.includes(`"${p.title}"`), p.title);
  assert.ok(readyToPastePrompt.includes(
    `pageIdsJson=${JSON.stringify(fullPages.map((p) => p.pageId))}`));
  assert.ok(readyToPastePrompt.includes(
    `issueKeysJson=${JSON.stringify(fullIssues.map((i) => i.key))}`));
  assert.match(readyToPastePrompt, /do not ask me for page IDs/);
});

test("scene prompts A/B/C carry only their subset IDs", () => {
  const { scenePrompts } = buildSeedPrompts({
    spaceKey: "HLDEMO", projectKey: "PTP", pages: fullPages, issues: fullIssues,
  });
  assert.deepEqual(Object.keys(scenePrompts).sort(), ["A", "B", "C"]);
  for (const [scene, def] of Object.entries(DEMO_SCENES)) {
    const prompt = scenePrompts[scene];
    assert.ok(prompt.includes(def.name), scene);
    const wantIds = def.pageKeys.map(
      (k) => fullPages.find((p) => p.key === k).pageId);
    assert.ok(prompt.includes(`pageIdsJson=${JSON.stringify(wantIds)}`), scene);
    const wantKeys = def.issueLabels.map(
      (l) => fullIssues.find((i) => i.label === l).key);
    if (wantKeys.length) {
      assert.ok(prompt.includes(`issueKeysJson=${JSON.stringify(wantKeys)}`), scene);
    } else {
      assert.ok(!prompt.includes("issueKeysJson"), scene);
    }
    // No ID from outside the subset leaks in.
    for (const p of fullPages) {
      if (!wantIds.includes(p.pageId)) {
        assert.ok(!prompt.includes(`"${p.pageId}"`), `${scene} leaks ${p.key}`);
      }
    }
  }
});

test("partial seed: ready prompt covers seeded only, broken scenes omitted", () => {
  const pages = fullPages.map((p) =>
    p.key === "09" ? { ...p, pageId: null } : p);
  const { readyToPastePrompt, scenePrompts } = buildSeedPrompts({
    spaceKey: "HLDEMO", projectKey: "PTP", pages, issues: fullIssues,
  });
  assert.ok(!readyToPastePrompt.includes("HL Demo 09"));
  assert.deepEqual(Object.keys(scenePrompts).sort(), ["A", "C"]); // B needs 09
});

test("nothing seeded: no prompt at all", () => {
  const { readyToPastePrompt, scenePrompts } = buildSeedPrompts({
    spaceKey: "HLDEMO", projectKey: "PTP",
    pages: fullPages.map((p) => ({ ...p, pageId: null })),
    issues: fullIssues.map((i) => ({ ...i, key: null })),
  });
  assert.equal(readyToPastePrompt, null);
  assert.deepEqual(scenePrompts, {});
});

test("backlink URLs only from known docId + https siteUrl", () => {
  const site = "https://example.atlassian.net/";
  assert.equal(normalizeSiteUrl(site), "https://example.atlassian.net");
  assert.equal(sourceUrlForDocId(site, "page-5570561"),
    "https://example.atlassian.net/wiki/pages/viewpage.action?pageId=5570561");
  assert.equal(sourceUrlForDocId(site, "issue-PTP-3"),
    "https://example.atlassian.net/browse/PTP-3");
  // Never fabricated:
  for (const [s, d] of [
    [null, "page-1"], ["http://x.example", "page-1"], ["javascript:alert(1)", "page-1"],
    [site, null], [site, ""], [site, "page-abc"], [site, "page-12x"],
    [site, "issue-PTP"], [site, "issue-../PTP-3"], [site, "HL Demo 02"],
    [site, "page-1/../../browse/PTP-3"],
  ]) {
    assert.equal(sourceUrlForDocId(s, d), null, `${s} ${d}`);
  }
});

test("manifest: display name, positioning, length limits", () => {
  const manifest = readFileSync(new URL("../manifest.yml", import.meta.url), "utf8");
  assert.match(manifest, /key: promise-to-place-hello-world-agent\n\s+name: Promise to Place\n/);
  const desc = manifest.match(/^\s+description: (.+)$/m)[1];
  assert.ok(desc.length <= 255, `description ${desc.length}`);
  assert.match(desc, /document-heavy team projects/);
  assert.match(desc, /English documents/);
  const starters = [...manifest.matchAll(/^\s+- "(.+)"$/gm)].map((m) => m[1]);
  assert.ok(starters.length >= 1);
  for (const s of starters) assert.ok(s.length <= 85, `${s.length}: ${s}`);
  assert.match(manifest, /readyToPastePrompt/);
  assert.match(manifest, /[Nn]ever ask the user to\s+type, copy or\s+confirm a Confluence page ID/);
});

test("seed detail agrees with manifest: Scene A default, no full-prompt paste", () => {
  const index = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  const manifest = readFileSync(new URL("../manifest.yml", import.meta.url), "utf8");
  // Manifest side of the contract.
  assert.match(manifest, /the default next step is\s+Scene A/);
  assert.match(manifest, /Do not paste the full-demo readyToPastePrompt\s+as the default/);
  // Seed-result detail must say the same, not push the full prompt.
  assert.match(index, /Default next step is Scene A/);
  assert.match(index, /Run Scene A now\?/);
  assert.match(index, /Do not paste the full-demo readyToPastePrompt as the default/);
  assert.doesNotMatch(index, /Present readyToPastePrompt to the user/);
});
