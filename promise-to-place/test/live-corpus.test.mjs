// Live-shaped regression corpus (2026-12-14 root-cause fix).
// Local tests used clean fixtures; live runs mix model claims (variant
// entity naming, duplicate legs, wrong-entity quotes) with server-scan
// claims. This corpus replays those mixes for A/B/C and asserts the
// EXACT finding set each time. New live breakage adds a mix here first.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as core from "../src/core.js";
import { mergeServerScanCandidates, normalizeScopeInputs } from "../src/scope.js";

const DOCS = path.join(path.dirname(fileURLToPath(import.meta.url)),
  "..", "..", "harbor-lights-v1", "docs");
const doc = (file) => ({
  docId: file, title: file, version: "v1",
  text: fs.readFileSync(path.join(DOCS, file), "utf8"),
});

function scanClaims(files) {
  const claims = [];
  for (const file of files) {
    const d = doc(file);
    core.scanLegCandidates(d.text).forEach((cand, i) => {
      const r = core.buildClaim(d, { ...cand, claimId: `${file}-S${i}` });
      if (r.ok) { r.claim.docStatus = "current"; r.claim.source = "server-scan"; claims.push(r.claim); }
    });
  }
  return claims;
}
// Model-style variant: same quotes, entities renamed per map, legs
// duplicated, service/target pointers dropped or pointed at the room.
function modelVariant(claims, rename, { duplicate = false } = {}) {
  const out = claims.map((c, i) => ({
    ...c, claimId: `M${i}`,
    entity: rename(c.entity),
    targetEntity: c.targetEntity ? rename(c.targetEntity) : null,
    serviceEntity: c.serviceEntity ? rename(c.serviceEntity) : null,
    source: "model",
  }));
  return duplicate ? [...out, ...out.map((c) => ({ ...c, claimId: `${c.claimId}d` }))] : out;
}
const shape = (findings) =>
  findings.map((f) => `${f.kind}:${f.type}:${core.canonicalEntityKey(f.entity)}:${f.overlap}`).sort();

const A_FILES = ["02-public-programme.md", "03-venue-usage-notes.md", "04-master-run-of-show.md",
  "05-sound-check-plan.md", "06-security-manual.md", "07-volunteer-shifts.md"];
const B_FILES = ["09-rain-plan.md", "03-venue-usage-notes.md", "08-supplier-summary.md", "04-master-run-of-show.md"];
const C_FILES = ["02-public-programme.md", "03-venue-usage-notes.md", "04-master-run-of-show.md",
  "06-security-manual.md", "07-volunteer-shifts.md", "10-budget-summary.md", "12-jira-issues.md"];

const MIXES = [
  ["scan only", (scan) => scan],
  ["model only, clean names", (scan) => modelVariant(scan, (e) => e)],
  ["model+scan, clean names", (scan) => [...modelVariant(scan, (e) => e), ...scan]],
  ["model+scan, article variants", (scan) => [...modelVariant(scan, (e) => `The ${e}`), ...scan]],
  ["model+scan, repeated-phrase names", (scan) => [...modelVariant(scan, (e) => `${e} The ${e}`), ...scan]],
  ["model+scan, duplicated legs", (scan) => [...modelVariant(scan, (e) => e, { duplicate: true }), ...scan]],
  ["model+scan, room-named service legs", (scan) => [
    ...modelVariant(scan, (e) => (/kit|technician|PA/i.test(e) ? "Community Room" : e)), ...scan]],
  ["scan, duplicated", (scan) => [...scan, ...scan.map((c) => ({ ...c, claimId: `${c.claimId}d` }))]],
];

for (const [scene, files, mustContain] of [
  ["A", A_FILES, ["audience_overlap:confirmed_conflict:main hall:13:00–13:30"]],
  ["B", B_FILES, ["booked_space_conflict:confirmed_conflict:community room:15:30–16:00",
                  "dependency_evidence_gap:evidence_gap:backup projection kit:before 15:30"]],
  ["C", C_FILES, ["access_promise_conflict:confirmed_conflict:east entrance:open throughout the festival",
                  "access_operability_gap:evidence_gap:east entrance:promised access period"]],
]) {
  const scan = scanClaims(files);
  const baseline = shape(core.runChecks(scan));
  for (const [mixName, mix] of MIXES) {
    test(`corpus ${scene} / ${mixName}: exact finding set`, () => {
      const got = shape(core.runChecks(mix(scan)));
      for (const want of mustContain) assert.ok(got.includes(want), `${want} in ${got}`);
      assert.deepEqual(got, baseline);
    });
  }
}

// Scan merge under live mix: model claims first (wrong entity), scanner
// second — legs must survive (the B-chain root cause).
test("corpus: scan legs survive wrong-entity model claims", () => {
  const files = B_FILES;
  const docs = files.map((f) => ({ ...doc(f), docStatus: "current" }));
  const scan = scanClaims(files);
  const model = modelVariant(scan, () => "Community Room");
  const merged = mergeServerScanCandidates({
    docs, claims: model,
    scanners: [core.scanLegCandidates, core.scanServiceWindowCandidates],
    buildClaimFn: (d, cand) => core.buildClaim(
      { docId: d.docId, title: d.title, version: d.version, text: d.text }, cand),
  });
  const all = [...model, ...merged.added.map((c) => ({ ...c, docStatus: "current" }))];
  const gaps = core.runChecks(all).filter((f) => f.kind.startsWith("dependency_"));
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].type, "evidence_gap");
});

// Scope contract mixes: explicit always wins; selector-only expands.
test("corpus scope: explicit+selector mixes never expand", () => {
  const cases = [
    { pageIdsJson: '["1","2"]', projectKey: "PTP" },
    { issueKeysJson: '["PTP-3"]', spaceKey: "HL" },
    { pageIdsJson: '["1"]', issueKeysJson: '["PTP-3"]', spaceKey: "HL", projectKey: "PTP" },
    { projectKey: "PTP-3", spaceKey: "HL" },
  ];
  for (const input of cases) {
    const n = normalizeScopeInputs(input);
    assert.equal(n.ok, true, JSON.stringify(input));
    assert.equal(n.hasSelector, false, JSON.stringify(input));
    assert.ok(n.explicitDocIds.length > 0);
  }
  assert.equal(normalizeScopeInputs({ spaceKey: "HL" }).hasSelector, true);
  assert.equal(normalizeScopeInputs({ projectKey: "PTP" }).hasSelector, true);
});
