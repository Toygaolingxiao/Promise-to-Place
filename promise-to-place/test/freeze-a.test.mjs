// Freeze-A functional hardening (Issue #21, functional dimension).
// Every test here is a probe from the review turned into a regression:
// entity identity must be proved in the quote, modality/counter-evidence
// caps confirmed, and the accepted A/B/C conclusions must survive.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as core from "../src/core.js";
import { mergeServerScanCandidates } from "../src/scope.js";

function mk(claimId, type, entity, quote, extra = {}, docText = null) {
  const r = core.buildClaim(
    { docId: `doc-${claimId}`, title: `Doc ${claimId}`, version: "v1", text: docText || quote },
    { claimId, type, entity, quote, ...extra }
  );
  assert.equal(r.ok, true, `claim ${claimId} passes quote gate`);
  return { ...r.claim, docStatus: "current" };
}
const audienceShape = (pubQuote, staffQuote, ruleQuote, entity = "Main Hall") => [
  mk("P", "public_promise", entity, pubQuote),
  mk("S", "time_use", entity, staffQuote),
  mk("R", "access_rule", entity, ruleQuote),
];
const GOOD_A = audienceShape(
  "The Main Hall opens to the public at 13:00.",
  "Main Hall sound check runs from 12:30 to 13:30 and is restricted to production staff only.",
  "The Main Hall must not be opened to the public until the sound check has finished."
);

// --- P0-1 entity identity ---------------------------------------------------

test("entity-in-quote: three unlabelled halls labelled Main Hall cannot confirm", () => {
  const findings = core.runChecks(audienceShape(
    "Doors open to the public at 13:00.",
    "Sound check runs 12:30-13:30, staff only.",
    "Public admission must not begin until the sound check is complete."
  ));
  const f = findings.find((x) => x.kind === "audience_overlap");
  assert.equal(f.type, "needs_human_judgement");
  assert.equal(f.downgradeReason, "entity_not_in_quote");
  assert.match(f.detail, /entity identity is not proven in the quote/);
  assert.equal(findings.some((x) => x.type === "confirmed_conflict"), false);
});

test("entity-in-quote: naming the entity in every quote still confirms (scene A)", () => {
  const findings = core.runChecks(GOOD_A);
  assert.equal(findings.find((x) => x.kind === "audience_overlap")?.type, "confirmed_conflict");
});

test("parenthetical qualifiers are identity: (North) never exact-joins (South)", () => {
  assert.notEqual(core.normalizeEntity("Main Hall (North)"), core.normalizeEntity("Main Hall (South)"));
  assert.equal(core.entityMatch("Main Hall (North)", "Main Hall (South)"), null);
  const findings = core.runChecks([
    mk("P", "public_promise", "Main Hall (North)", "The Main Hall (North) opens to the public at 13:00."),
    mk("S", "time_use", "Main Hall (South)", "Main Hall (South) sound check runs 12:30-13:30, staff only."),
    mk("R", "access_rule", "Main Hall (North)", "The Main Hall (North) must not be opened to the public until the sound check has finished."),
  ]);
  assert.equal(findings.some((x) => x.type === "confirmed_conflict"), false);
});

test("generic entity 'entrance' cannot assemble a confirmed access conflict", () => {
  assert.equal(core.entityMatch("entrance", "entrance"), "alias");
  assert.equal(core.isGenericEntity("doors"), true);
  const findings = core.runChecks([
    mk("P", "public_promise", "entrance", "The entrance is open throughout the festival."),
    mk("L", "access_rule", "entrance", "The entrance remains locked at all times except during scheduled deliveries."),
    mk("O", "access_rule", "entrance", "The entrance is the only step-free entrance."),
  ]);
  assert.equal(findings.some((x) => x.type === "confirmed_conflict"), false);
  assert.equal(findings.find((x) => x.kind === "access_promise_conflict")?.type, "needs_human_judgement");
});

test("bypass 1: auxiliary fields cannot forge entity-in-quote proof", () => {
  // Quotes never name "Main Hall"; the model points targetEntity /
  // serviceEntity / dependsOn at words that are in the quotes.
  const findings = core.runChecks([
    mk("P", "public_promise", "Main Hall", "Doors open to the public at 13:00.",
      { targetEntity: "Doors" }),
    mk("S", "time_use", "Main Hall", "Sound check runs 12:30-13:30, staff only.",
      { serviceEntity: "Sound check", dependsOn: ["Sound check"] }),
    mk("R", "access_rule", "Main Hall", "Public admission must not begin until the sound check is complete.",
      { targetEntity: "Public admission", dependsOn: ["sound check"] }),
  ]);
  const f = findings.find((x) => x.kind === "audience_overlap");
  assert.equal(f.type, "needs_human_judgement");
  assert.equal(f.downgradeReason, "entity_not_in_quote");
  assert.equal(findings.some((x) => x.type === "confirmed_conflict"), false);
});

test("bypass 2: article does not defeat generic check ('the entrance')", () => {
  assert.equal(core.isGenericEntity("the entrance"), true);
  assert.equal(core.isGenericEntity("a door"), true);
  assert.equal(core.entityMatch("the entrance", "the entrance"), "alias");
  const findings = core.runChecks([
    mk("P", "public_promise", "the entrance", "The entrance is open throughout the festival."),
    mk("L", "access_rule", "the entrance", "The entrance remains locked at all times except during scheduled deliveries."),
    mk("O", "access_rule", "the entrance", "The entrance is the only step-free entrance."),
  ]);
  assert.equal(findings.some((x) => x.type === "confirmed_conflict"), false);
  assert.equal(findings.find((x) => x.kind === "access_promise_conflict")?.type, "needs_human_judgement");
});

test("fragment quote dropping 'not' is capped by surrounding-sentence negation", () => {
  const doc = "The east entrance is not open throughout the festival.";
  const promise = mk("P", "public_promise", "east entrance", "open throughout the festival", {}, doc);
  assert.ok(promise.contextMarkers.some((m) => /negation/.test(m)));
  const findings = core.runChecks([
    promise,
    mk("L", "access_rule", "east entrance", "The east entrance remains locked at all times except during scheduled deliveries."),
    mk("O", "access_rule", "east entrance", "The east entrance is the only step-free entrance."),
  ]);
  assert.equal(findings.some((x) => x.type === "confirmed_conflict"), false);
});

// --- P0-2 modality / counter-evidence ----------------------------------------

test("modality: 'only if' leg caps confirmed and names the marker", () => {
  const findings = core.runChecks(audienceShape(
    "The Main Hall opens to the public at 13:00 only if the check ends early.",
    "Main Hall sound check runs from 12:30 to 13:30 and is restricted to production staff only.",
    "The Main Hall must not be opened to the public until the sound check has finished."
  ));
  const f = findings.find((x) => x.kind === "audience_overlap");
  assert.equal(f.type, "needs_human_judgement");
  assert.equal(f.downgradeReason, "modality_or_counter_evidence");
  assert.match(f.detail, /only if/);
});

test("modality: cancelled and last-year legs cannot confirm", () => {
  for (const pub of [
    "Cancelled: the Main Hall opens to the public at 13:00.",
    "Last year, the Main Hall opened to the public at 13:00.",
  ]) {
    const findings = core.runChecks(audienceShape(
      pub,
      "Main Hall sound check runs from 12:30 to 13:30 and is restricted to production staff only.",
      "The Main Hall must not be opened to the public until the sound check has finished."
    ));
    assert.equal(findings.some((x) => x.type === "confirmed_conflict"), false, pub);
  }
});

test("counter-evidence: exception-approved claim elsewhere caps confirmed", () => {
  const findings = core.runChecks([
    ...GOOD_A,
    mk("X", "access_rule", "Main Hall",
      "Exception approved: the public may be admitted to the Main Hall at 13:00 during the sound check."),
  ]);
  const f = findings.find((x) => x.kind === "audience_overlap");
  assert.equal(f.type, "needs_human_judgement");
  assert.match(f.detail, /counter-evidence/);
  assert.match(f.detail, /exception approved/);
});

test("booked semantics: 'booked but released' and 'not unavailable' are not bookings", () => {
  assert.equal(core.parseClaimSemantics("availability",
    "The Community Room is booked from 12:00 to 16:00 but released.").booked, false);
  assert.equal(core.parseClaimSemantics("availability",
    "The Community Room is not unavailable from 12:00 to 16:00.").booked, false);
  assert.equal(core.parseClaimSemantics("availability",
    "The Community Room is booked from 12:00 to 16:00.").booked, true);
});

// --- P0-6 gap window / weekday / no-key binding ------------------------------

const B_CHAIN = (windowQuote) => [
  mk("B1", "availability", "Community Room", "The Community Room is booked by the Harbor Choir Society from 12:00 to 16:00."),
  mk("B3", "dependency", "Backup projection kit", "The backup projection kit must be set up and tested in the Community Room before 15:30.",
    { targetEntity: "Community Room", serviceEntity: "Backup projection kit" }),
  mk("B4", "service_window", "Backup projection kit", windowQuote),
  mk("B5", "service_window", "Backup projection kit", "Outside those hours, call-out cover is not currently booked and is available by separate arrangement only."),
  mk("B6", "dependency", "Backup projection kit", "We assume the supplier will set up the backup projection kit on the day."),
];

test("gap window: deadline inside the service window is not an evidence gap", () => {
  const findings = core.runChecks(B_CHAIN(
    "The backup projection kit is serviced by a projection technician whose contracted hours are 09:00 to 17:00."));
  assert.equal(findings.some((x) => x.type === "evidence_gap"), false);
  const chain = findings.find((x) => x.kind === "dependency_chain_incomplete");
  assert.equal(chain?.type, "needs_human_judgement");
  assert.match(chain.detail, /inside the contracted service window/);
});

test("gap window: deadline outside the service window keeps scene B gap + confirmed", () => {
  const findings = core.runChecks(B_CHAIN(
    "The backup projection kit is serviced by a projection technician whose contracted hours are 09:00 to 13:00."));
  assert.equal(findings.find((x) => x.kind === "dependency_evidence_gap")?.type, "evidence_gap");
  assert.equal(findings.find((x) => x.kind === "booked_space_conflict")?.type, "confirmed_conflict");
});

test("access weekday: Saturday promise vs weekday lock does not confirm", () => {
  const findings = core.runChecks([
    mk("P", "public_promise", "east entrance", "On Saturday the east entrance is open throughout the day."),
    mk("L", "access_rule", "east entrance", "Monday to Friday the east entrance remains locked at all times."),
    mk("O", "access_rule", "east entrance", "The east entrance is the only step-free entrance."),
  ]);
  assert.equal(findings.some((x) => x.type === "confirmed_conflict"), false);
});

test("no-key-role leg binds to the entrance, not to parking volunteers", () => {
  const base = [
    mk("H", "assignment", "east entrance key", "The east entrance key is held by the security team leader on duty."),
    mk("N", "assignment", "east entrance key", "Record the named person for the east entrance key."),
  ];
  const parking = core.runChecks([
    ...base,
    mk("V", "assignment", "parking volunteers", "Parking volunteers hold no keys for the car park."),
  ]);
  assert.equal(parking.some((x) => x.type === "evidence_gap"), false);
  const bound = core.runChecks([
    ...base,
    mk("V", "assignment", "volunteer guide", "The volunteer guide does not cover entrance keys; key holding is a security-team responsibility."),
  ]);
  assert.equal(bound.find((x) => x.kind === "access_operability_gap")?.type, "evidence_gap");
});

// --- P0-4/P0-5 coverage wording + stale claims --------------------------------

test("report: CHECKS COMPLETED over accepted claims, never bare COMPLETE", () => {
  const report = core.buildReviewReport({
    coverageStatus: "complete",
    coverage: {
      documents: [], totalDocumentsAttempted: 2, ingestedDocuments: 2,
      totalClaims: 5, unknownClaims: 0, unknownShare: 0,
      nonCurrentDocuments: [{ docId: "d9", title: "Old programme v2" }],
      staleClaimsRemoved: 2,
    },
    failures: [], findings: [],
  });
  assert.match(report, /CHECKS COMPLETED over accepted claims/);
  assert.doesNotMatch(report, /review — COMPLETE/);
  assert.match(report, /Excluded as non-current/);
  assert.match(report, /invalidated because their source document changed/);
  assert.match(report, /comments, attachments, macros and sub-pages were not read/);
  assert.doesNotMatch(report, /\bcompliant\b|readiness/i);
  assert.match(report, /not a statement that the plan is safe/);
});

test("stale claims: changed document text invalidates its claims", () => {
  const claim = mk("P", "public_promise", "Main Hall", "The Main Hall opens to the public at 13:00.");
  const same = core.partitionStaleClaims([claim],
    [{ docId: claim.docId, text: "The Main Hall opens to the public at 13:00." }]);
  assert.equal(same.kept.length, 1);
  const changed = core.partitionStaleClaims([claim],
    [{ docId: claim.docId, text: "The Main Hall opens to the public at 14:00." }]);
  assert.equal(changed.stale.length, 1);
  const gone = core.partitionStaleClaims([claim], []);
  assert.equal(gone.stale.length, 1);
});

// --- P0-7 recheck relevance ----------------------------------------------------

test("recheck: renamed entity, same kind+window, cannot pending-close", () => {
  const card = {
    findingId: "F-1", kind: "dependency_evidence_gap", type: "evidence_gap",
    entity: "backup projection kit", overlap: "before 15:30",
    evidence: [{ claimId: "B1", docTitle: "Rain plan", quote: "setup" }],
  };
  const result = core.assessFindingRecheck({
    freshCards: [{
      findingId: "F-9", kind: "dependency_evidence_gap", type: "evidence_gap",
      entity: "projection equipment", overlap: "before 15:30",
    }],
    card,
    freshClaims: B_CHAIN("The backup projection kit contracted hours are 09:00 to 13:00."),
    coverage: { coverageStatus: "complete", coverageReasons: [], documentsWithNoClaims: [] },
  });
  assert.equal(result.state, "needs_recheck");
  assert.match(result.reasons.join(" "), /different entity name/);
});

test("recheck: a fresh run not newer than the original proves nothing", () => {
  const result = core.assessFindingRecheck({
    freshCards: [], card: {
      findingId: "F-1", kind: "audience_overlap", type: "confirmed_conflict",
      entity: "Main Hall", overlap: "13:00–13:30",
      evidence: [{ claimId: "A1", docTitle: "Programme", quote: "q" }],
    },
    freshClaims: GOOD_A,
    coverage: { coverageStatus: "complete", coverageReasons: [], documentsWithNoClaims: [] },
    freshRunCreatedAt: "2026-12-15T00:00:00Z",
    originalRunCreatedAt: "2026-12-15T01:00:00Z",
  });
  assert.equal(result.state, "needs_recheck");
  assert.match(result.reasons.join(" "), /not newer/);
});

// --- P1 unknown gate / generic identical window / hash -------------------------

test("unknown gate: polarity-other access_rule without signal is unknown", () => {
  const nice = mk("U", "access_rule", "Main Hall", "The Main Hall is nice.");
  assert.equal(core.isUnknownClaim(nice), true);
  const only = mk("U2", "access_rule", "east entrance", "The east entrance is the only step-free entrance.");
  assert.equal(core.isUnknownClaim(only), false);
  const gated = core.applyUnknownGate([], [
    mk("K", "time_use", "Main Hall", "Main Hall sound check runs 12:30 to 13:30, staff only."),
    mk("D", "decision_status", "Main Hall", "Decision recorded."),
    nice,
  ]);
  assert.equal(gated.totalClaims, 2); // decision_status excluded from denominator
  assert.equal(gated.unknownClaims, 1);
});

test("generic overlap: identical window, different activities, needs-human", () => {
  const findings = core.runChecks([
    mk("U1", "time_use", "Main Hall", "The choir concert runs in the Main Hall from 14:00 to 16:00."),
    mk("U2", "time_use", "Main Hall", "The dance workshop runs in the Main Hall from 14:00 to 16:00."),
  ]);
  assert.deepEqual(findings.map((f) => `${f.kind}:${f.type}`),
    ["generic_overlap:needs_human_judgement"]);
});

test("finding hash binds type and kind, not only evidence", () => {
  const base = { entity: "Main Hall", overlap: "13:00–13:30", evidence: [] };
  assert.notEqual(
    core.findingContentHash({ ...base, type: "confirmed_conflict", kind: "audience_overlap" }),
    core.findingContentHash({ ...base, type: "needs_human_judgement", kind: "audience_overlap" }));
  assert.notEqual(
    core.findingContentHash({ ...base, type: "confirmed_conflict", kind: "audience_overlap" }),
    core.findingContentHash({ ...base, type: "confirmed_conflict", kind: "generic_overlap" }));
});

test("scanner failure is counted, not silently swallowed", () => {
  const merged = mergeServerScanCandidates({
    docs: [{ docId: "d1", title: "D", version: "v1", text: "hello", docStatus: "current" }],
    claims: [],
    scanners: [() => { throw new Error("boom"); }],
    buildClaimFn: core.buildClaim,
  });
  assert.equal(merged.errors, 1);
  assert.equal(merged.added.length, 0);
});

// --- index wiring (Forge layer cannot run locally; pin the contracts) ---------

test("index wiring: token-mandatory creation, scoped dedupe, stale + non-current coverage", () => {
  const index = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(index, /remediation issues are created only against a hash-bound approval token/);
  assert.match(index, /runPrefix\(payload\)\}:remediation-/);
  assert.match(index, /partitionStaleClaims\(claims, fullDocs\)/);
  assert.match(index, /non_current_documents_excluded/);
  assert.match(index, /server_scan_errors/);
  assert.match(index, /invalidatedClaims/);
  assert.match(index, /descriptionTruncated/);
  assert.match(index, /bodyTruncated/);
  assert.match(index, /freshRunCreatedAt: recheckRun\.createdAt/);
});
