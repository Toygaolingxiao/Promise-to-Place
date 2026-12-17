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
import { mergeServerScanCandidates, normalizeScopeInputs, declareExplicitDocuments, assessExpectedScope, recordScopeIntegrity } from "../src/scope.js";

const DOCS = path.join(path.dirname(fileURLToPath(import.meta.url)),
  "..", "..", "data", "harbor-lights-v1", "docs");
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

// Real-format corpus (2026-12-15 unseen probe): synthetic documents in
// the formats real venue/service pages use — meridiem dotted times,
// hyphen ranges, weekday windows, non-pipe run-sheet rows, Japanese
// manuals. Scanner recall floors; every claim verbatim + classified.
const REAL_FORMAT = [
  ["run sheet rows", 6, [
    "06:00 Site access opens Main gate Site Manager Security on duty",
    "06:30 Stage build begins Stage area Production crew",
    "10:00 Gates open to public Entry points Gate staff",
    "13:00 Main performance Main stage Stage Manager",
    "22:00 Event close All exits Security and Staff",
    "23:00 Site packdown Whole site Contractors",
  ].join("\n")],
  ["service hours weekday", 2,
    "The team of technicians work Monday to Friday: 08:45 - 16:45.\n" +
    "Normal working hours are Monday to Friday, 08:45 - 16:45."],
  ["access meridiem", 3,
    "The venue has step-free access from the street into all areas.\n" +
    "Door opening times are usually around 7.30pm.\n" +
    "The box office is open from 10.00am to 4.00pm, Monday to Friday."],
  ["hire terms", 2,
    "Standard hiring times Monday-Friday 8am - 10.30pm, Saturday 8am - 10.30pm.\n" +
    "Rooms not hired will be locked and may be alarmed."],
  ["venue terms", 2,
    "Access will be restricted outside the nominated times and the Front Doors will be locked.\n" +
    "The Administration Office is open Monday to Friday, from 9:00am-5:00pm."],
  ["campus faq", 3,
    "Campus Hours: 8 am - 5 pm weekdays. Security Guard Hours: 6-9:00 pm weekdays.\n" +
    "Main lobby doors unlocked: 6 am-7 pm weekdays.\n" +
    "Campus spaces are locked 24/7 and require advance notice."],
  ["ja park manual", 3,
    "音を出せる時間は、原則10：00～20：00までとする。\n" +
    "イベント利用時間は原則 6:00～21:00までとする。\n" +
    "車両の搬入・搬出の実施可能時間は、8:00～11:00、21:00～22:00の間となります。\n" +
    "設営中も公園として本施設を封鎖することができません。"],
  ["ja hall manual", 2,
    "基本時間は 9:00~20:00 です。\n" +
    "23:30～翌 7:30 の間、ビルの正面エントランスは施錠されます。\n" +
    "ご利用時間の 10 分前より鍵開けが可能です。"],
];
for (const [name, floor, text] of REAL_FORMAT) {
  test(`real-format ${name}: >=${floor} verbatim classified claims`, () => {
    const d = { docId: name, title: name, version: "v1", text };
    const cands = core.scanLegCandidates(text);
    assert.ok(cands.length >= floor, `${name}: ${cands.length} < ${floor}`);
    for (const [i, cand] of cands.entries()) {
      assert.ok(text.includes(cand.quote), `${name} quote verbatim: ${cand.quote}`);
      const r = core.buildClaim(d, { ...cand, claimId: `U${i}` });
      assert.ok(r.ok, `${name} builds: ${cand.type}`);
      assert.ok(!core.isUnknownClaim(r.claim), `${name} classified: ${cand.type}:${cand.entity}`);
    }
  });
}

test("time formats: dotted meridiem, noon, bare-hour inheritance, fullwidth", () => {
  assert.equal(core.parseTimes("doors around 7.30pm").at, 19 * 60 + 30);
  assert.equal(core.parseTimes("open 10.00am to 4.00pm").end, 16 * 60);
  assert.equal(core.parseTimes("closes 12 noon").at, 720);
  assert.equal(core.parseTimes("security 6-9:00 pm").start, 18 * 60);
  assert.equal(core.parseTimes("11-1pm").start, 11 * 60);
  assert.equal(core.parseTimes("10：00～20：00").end, 20 * 60);
  assert.deepEqual(core.parseTimes("Monday to Friday 08:45 - 16:45").weekdays, [0, 1, 2, 3, 4]);
  assert.equal(core.weekdayRelation({ weekdays: [0, 1, 2, 3, 4] }, { weekdays: [5] }), "disjoint");
  assert.equal(core.weekdayRelation({ weekdays: [0, 1, 2, 3, 4] }, {}), "partial");
});


// Live breakage 2026-12-17 (v8.15 Scene A, run rmxrofw06i4): prompt
// scope was 6 Confluence pages + Jira issue PTP-3, but the model split
// the calls — pages via batch ingest-scope, issue via single ingest.
// Expected stayed 6/6 and issue-PTP-3 was flagged outside declared
// scope, so coverage read Incomplete over a fully-read scope.
test("live corpus: split-call mixed page+issue scope is 7/7 complete", () => {
  const pages = ["5570561", "5603329", "5636097", "5668865", "5537814", "5701633"];
  const run = { expectedDocIds: [], expectedDocuments: [], scopeIntegrity: null };
  // Batch call declares the six pages.
  declareExplicitDocuments(run, pages.map((id) => ({ docId: `page-${id}`, kind: "page", ref: id, title: null })));
  run.scopeIntegrity = recordScopeIntegrity(run.scopeIntegrity, {
    explicitDocIds: pages.map((id) => `page-${id}`),
    selectorDiscoveredDocIds: [],
    priorExpectedDocIds: [],
  });
  // Single-issue call declares PTP-3 into the same expected scope.
  declareExplicitDocuments(run, [{ docId: "issue-PTP-3", kind: "issue", ref: "PTP-3", title: null }]);
  const ingested = [...pages.map((id) => `page-${id}`), "issue-PTP-3"];
  const a = assessExpectedScope({
    expectedDocIds: run.expectedDocIds,
    expectedDocuments: run.expectedDocuments,
    ingestedDocIds: ingested,
    scopeIntegrity: run.scopeIntegrity,
  });
  assert.equal(a.expectedDocumentCount, 7);
  assert.equal(a.ingestedExpectedCount, 7);
  assert.deepEqual(a.unexpectedIngestedDocIds, []);
  assert.deepEqual(a.coverageReasons, []);
  assert.equal(a.complete, true);
});

test("live corpus: explicit issue missing from expected still counts declared; undeclared still flags", () => {
  // Accounting lag replay: expected recorded only the 6 pages, explicit
  // names the issue too — assess must not call it outside scope.
  const pages = ["5570561", "5603329", "5636097", "5668865", "5537814", "5701633"];
  const a = assessExpectedScope({
    expectedDocIds: pages.map((id) => `page-${id}`),
    expectedDocuments: pages.map((id) => ({ docId: `page-${id}`, kind: "page", ref: id })),
    ingestedDocIds: [...pages.map((id) => `page-${id}`), "issue-PTP-3"],
    scopeIntegrity: { explicitDocIds: [...pages.map((id) => `page-${id}`), "issue-PTP-3"] },
  });
  assert.equal(a.expectedDocumentCount, 7);
  assert.equal(a.complete, true);
  // A document named by neither expected nor explicit is still mismatch.
  const b = assessExpectedScope({
    expectedDocIds: pages.map((id) => `page-${id}`),
    ingestedDocIds: [...pages.map((id) => `page-${id}`), "issue-PTP-99"],
    scopeIntegrity: { explicitDocIds: pages.map((id) => `page-${id}`) },
  });
  assert.equal(b.complete, false);
  assert.deepEqual(b.unexpectedIngestedDocIds, ["issue-PTP-99"]);
  assert.ok(b.coverageReasons.includes("scope_mismatch"));
});
