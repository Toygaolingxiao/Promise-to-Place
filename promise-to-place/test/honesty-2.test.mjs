import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  assessFindingRecheck,
  buildClaim,
  entityMatch,
  normalizeEntity,
  quoteContainsEntity,
  remediationIssueTextHash,
  runChecks,
  summarizeActionPayloadForLog,
} from "../src/core.js";

function claim(docTitle, proposed) {
  const result = buildClaim(
    { docId: docTitle, title: docTitle, version: 1, text: proposed.quote },
    proposed
  );
  assert.equal(result.ok, true, `claim should pass quote gate: ${proposed.quote}`);
  return { ...result.claim, docStatus: "current" };
}

function scenarioA(staffEntity = "Main Hall") {
  return [
    claim("Programme", {
      claimId: "A1", type: "public_promise", entity: "Main Hall",
      quote: "Doors open to the public at 13:00.",
    }),
    claim("Run sheet", {
      claimId: "A2", type: "time_use", entity: staffEntity,
      quote: "Sound check runs 12:30-13:30, staff only.",
    }),
    claim("Security manual", {
      claimId: "A3", type: "access_rule", entity: "Main Hall",
      quote: "Public admission must not begin until the sound check and handover are complete.",
    }),
  ];
}

function scenarioB(bookingEntity = "Community Room") {
  return [
    claim("Rain plan", {
      claimId: "B1", type: "dependency", entity: "backup projection kit",
      targetEntity: "Community Room", serviceEntity: "backup projection kit",
      quote: "The backup projection kit must be set up and tested in the Community Room before 15:30.",
    }),
    claim("Room bookings", {
      claimId: "B2", type: "availability", entity: bookingEntity,
      quote: "Community Room is booked from 12:00 to 16:00.",
    }),
    claim("Supplier terms", {
      claimId: "B3", type: "service_window", entity: "backup projection kit",
      quote: "Backup projection kit contracted hours are 09:00-13:00.",
    }),
    claim("Supplier terms", {
      claimId: "B4", type: "service_window", entity: "backup projection kit",
      quote: "Outside those hours, call-out is not currently booked and is separate arrangement only.",
    }),
    claim("Rain plan", {
      claimId: "B5", type: "dependency", entity: "backup projection kit",
      quote: "We assume the supplier will set up the backup projection kit.",
    }),
    claim("Rain plan", {
      claimId: "B6", type: "dependency", entity: "rain plan",
      quote: "The rain-plan decision must be made by 11:00.",
    }),
  ];
}

function scenarioC(ruleEntity = "east entrance") {
  return [
    claim("Programme", {
      claimId: "C1", type: "public_promise", entity: "east entrance",
      quote: "The east entrance is open throughout the festival.",
    }),
    claim("Security manual", {
      claimId: "C2", type: "access_rule", entity: ruleEntity,
      quote: "The east entrance remains locked except during scheduled deliveries.",
    }),
    claim("Venue notes", {
      claimId: "C3", type: "availability", entity: "east entrance",
      quote: "The east entrance is the only step-free entrance.",
    }),
    claim("Security manual", {
      claimId: "C4", type: "assignment", entity: "east entrance key",
      quote: "The east entrance key is held by the security team leader on duty.",
    }),
    claim("HL-104", {
      claimId: "C5", type: "assignment", entity: "east entrance",
      quote: "Record the named person for the east entrance key.",
    }),
    claim("Volunteer shifts", {
      claimId: "C6", type: "responsibility", entity: "volunteers",
      quote: "Volunteer duties does not cover keys.",
    }),
    claim("Readiness update", {
      claimId: "C7", type: "dependency", entity: "east entrance",
      quote: "Confirm the east entrance route is usable end to end; not yet done.",
    }),
  ];
}

test("A/B/C exact-entity regression shapes are unchanged", () => {
  // Scenario A's quotes never name the Main Hall, so under the
  // entity-in-quote proof cap (Issue #21 P0-1) this shape is
  // needs-human, not confirmed: the label alone proves nothing.
  const a = runChecks(scenarioA());
  const audience = a.find((f) => f.kind === "audience_overlap");
  assert.equal(audience?.type, "needs_human_judgement");
  assert.equal(audience?.downgradeReason, "entity_not_in_quote");
  assert.match(audience.detail, /entity identity is not proven in the quote/);

  const b = runChecks(scenarioB());
  assert.equal(b.find((f) => f.kind === "booked_space_conflict")?.type, "confirmed_conflict");
  assert.equal(b.find((f) => f.kind === "dependency_evidence_gap")?.type, "evidence_gap");

  const c = runChecks(scenarioC());
  assert.equal(c.find((f) => f.kind === "access_promise_conflict")?.type, "confirmed_conflict");
  assert.equal(c.find((f) => f.kind === "access_operability_gap")?.type, "evidence_gap");
});

test("alias entity joins are capped at needs-human and name the difference", () => {
  const a = runChecks(scenarioA("the Main Hall"));
  const audience = a.find((f) => f.kind === "audience_overlap");
  assert.equal(audience.type, "needs_human_judgement");
  assert.equal(audience.entityMatch, "alias");
  assert.match(audience.detail, /Entity names differ/);
  assert.equal(a.some((f) => f.type === "confirmed_conflict"), false);

  const b = runChecks(scenarioB("the Community Room"));
  assert.equal(b.some((f) => f.type === "confirmed_conflict" || f.type === "evidence_gap"), false);
  assert.equal(b.find((f) => f.kind === "booked_space_conflict")?.type, "needs_human_judgement");
  assert.equal(b.find((f) => f.kind === "dependency_evidence_gap")?.type, "needs_human_judgement");

  const c = runChecks(scenarioC("the east entrance"));
  assert.equal(c.find((f) => f.kind === "access_promise_conflict")?.type, "needs_human_judgement");
});

test("Unicode entity names are preserved and distinct Japanese entities do not join", () => {
  assert.equal(normalizeEntity("東入口"), "東入口");
  assert.equal(normalizeEntity("会議室Ａ"), "会議室a");
  assert.equal(entityMatch("東入口", "西入口"), null);
  assert.equal(entityMatch("the east entrance", "east entrance"), "alias");
  assert.equal(entityMatch("east entrance", "east entrance step-free route"), "alias");
  assert.equal(quoteContainsEntity("Any quote at all", ""), false);

  const exactJapanese = runChecks([
    claim("Programme", {
      claimId: "J1", type: "public_promise", entity: "東入口",
      quote: "Doors open to the public at 13:00.",
    }),
    claim("Run sheet", {
      claimId: "J2", type: "time_use", entity: "東入口",
      quote: "Sound check runs 12:30-13:30, staff only.",
    }),
    claim("Security manual", {
      claimId: "J3", type: "access_rule", entity: "東入口",
      quote: "Public admission must not begin until the sound check and handover are complete.",
    }),
  ]);
  // Same proof cap: quotes that never name 東入口 cannot confirm it.
  assert.equal(exactJapanese.find((f) => f.kind === "audience_overlap")?.type, "needs_human_judgement");

  const distinctJapanese = runChecks([
    claim("Programme", {
      claimId: "J4", type: "public_promise", entity: "東入口",
      quote: "Doors open to the public at 13:00.",
    }),
    claim("Run sheet", {
      claimId: "J5", type: "time_use", entity: "西入口",
      quote: "Sound check runs 12:30-13:30, staff only.",
    }),
  ]);
  assert.equal(distinctJapanese.some((f) => f.kind === "audience_overlap"), false);
});

const originalCard = {
  findingId: "F-1",
  kind: "audience_overlap",
  type: "confirmed_conflict",
  entity: "Main Hall",
  overlap: "13:00–13:30",
  evidence: [
    { claimId: "A1", docTitle: "Programme", quote: "Doors open to the public at 13:00." },
    { claimId: "A2", docTitle: "Run sheet", quote: "Sound check runs 12:30-13:30, staff only." },
    { claimId: "A3", docTitle: "Security manual", quote: "Public admission must not begin until the sound check and handover are complete." },
  ],
};
const completeCoverage = { coverageStatus: "complete", coverageReasons: [], documentsWithNoClaims: [] };

test("recheck pending-close requires complete coverage, no related finding, and represented legs", () => {
  const fixedClaims = [
    claim("Programme", {
      claimId: "N1", type: "public_promise", entity: "Main Hall",
      quote: "Doors open to the public at 13:30.",
    }),
    claim("Run sheet", {
      claimId: "N2", type: "time_use", entity: "Main Hall",
      quote: "Sound check runs 12:30-13:30, staff only.",
    }),
    claim("Security manual", {
      claimId: "N3", type: "access_rule", entity: "Main Hall",
      quote: "Public admission must not begin until the sound check and handover are complete.",
    }),
  ];
  assert.equal(assessFindingRecheck({
    freshCards: [], card: originalCard, freshClaims: fixedClaims, coverage: completeCoverage,
  }).state, "pending_close");

  const downgraded = assessFindingRecheck({
    freshCards: [{
      findingId: "F-9", kind: "audience_overlap", type: "needs_human_judgement",
      entity: "Main Hall", overlap: "13:00–13:30",
    }],
    card: originalCard, freshClaims: fixedClaims, coverage: completeCoverage,
  });
  assert.equal(downgraded.state, "needs_recheck");
  assert.match(downgraded.reasons.join(" "), /downgraded or differently shaped/);

  const unknownAlias = assessFindingRecheck({
    freshCards: [{
      findingId: "F-10", kind: "audience_overlap", type: "unknown",
      entity: "the Main Hall", overlap: "13:00–13:30",
    }],
    card: originalCard, freshClaims: fixedClaims, coverage: completeCoverage,
  });
  assert.equal(unknownAlias.state, "needs_recheck");

  const missingStaffLeg = assessFindingRecheck({
    freshCards: [],
    card: originalCard,
    freshClaims: [
      fixedClaims[0],
      claim("Run sheet", {
        claimId: "N4", type: "time_use", entity: "Main Hall",
        quote: "Main Hall rehearsal starts at 14:00.",
      }),
      fixedClaims[2],
    ],
    coverage: completeCoverage,
  });
  assert.equal(missingStaffLeg.state, "needs_recheck");
  assert.match(missingStaffLeg.reasons.join(" "), /evidence legs are incomplete/);

  assert.equal(assessFindingRecheck({
    freshCards: [], card: originalCard, freshClaims: fixedClaims,
    coverage: { coverageStatus: "incomplete", coverageReasons: ["failed_document_reads"] },
  }).state, "needs_recheck");

  assert.equal(assessFindingRecheck({
    freshCards: [{ ...originalCard, findingId: "F-2" }],
    card: originalCard, freshClaims: fixedClaims, coverage: completeCoverage,
  }).state, "open");
});

test("dependency downgrade shape cannot pending-close an evidence gap", () => {
  const card = {
    findingId: "F-2", kind: "dependency_evidence_gap", type: "evidence_gap",
    entity: "backup projection kit", overlap: "before 15:30",
    evidence: [{ claimId: "B1", docTitle: "Rain plan", quote: "setup" }],
  };
  const result = assessFindingRecheck({
    freshCards: [{
      findingId: "F-3", kind: "dependency_chain_incomplete", type: "needs_human_judgement",
      entity: "backup projection kit", overlap: "before 15:30",
    }],
    card,
    freshClaims: scenarioB(),
    coverage: completeCoverage,
  });
  assert.equal(result.state, "needs_recheck");
});

test("remediation issue text hash binds project, summary and description exactly", () => {
  const approved = { projectKey: "PTP", summary: "Fix doors", description: "Move admission to 13:30." };
  const hash = remediationIssueTextHash(approved);
  assert.equal(remediationIssueTextHash({ ...approved }), hash);
  assert.notEqual(remediationIssueTextHash({ ...approved, projectKey: "OPS" }), hash);
  assert.notEqual(remediationIssueTextHash({ ...approved, summary: "Fix doors now" }), hash);
  assert.notEqual(remediationIssueTextHash({ ...approved, description: "Move admission to 14:00." }), hash);
  assert.notEqual(
    remediationIssueTextHash({ projectKey: "PTP", summary: "a|b", description: "c" }),
    remediationIssueTextHash({ projectKey: "PTP", summary: "a", description: "b|c" })
  );
});

test("action log summary is an allowlist and excludes document/issue/token text", () => {
  const summary = summarizeActionPayloadForLog({
    inputs: {
      runId: "run-123",
      findingId: "F-1",
      approvalToken: "secret-token",
      summary: "secret summary",
      description: "secret description",
      claimsJson: JSON.stringify([{ quote: "secret quote", entity: "Main Hall" }]),
      documentText: "secret document",
    },
  });
  assert.deepEqual(summary, { runId: "run-123", findingId: "F-1", counts: { claims: 1 } });
  const rendered = JSON.stringify(summary);
  assert.doesNotMatch(rendered, /secret|approvalToken|claimsJson|documentText/);
  assert.deepEqual(
    summarizeActionPayloadForLog({ inputs: { runId: "run-1", claimsJson: "not json" } }),
    { runId: "run-1", counts: { claimsJsonInvalid: 1 } }
  );
});

test("Forge layer wires token text binding and redacted logging", () => {
  const index = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  const manifest = readFileSync(new URL("../manifest.yml", import.meta.url), "utf8");
  assert.doesNotMatch(index, /JSON\.stringify\(payload\)/);
  assert.doesNotMatch(index, /failed: HTTP \$\{res\.status\} \$\{body\}/);
  assert.match(index, /tokenRecord\.issueTextHash !== issueTextHash/);
  assert.match(index, /assessFindingRecheck\(/);
  assert.match(manifest, /exact remediation issue project key, summary and/);
});
