// Final-audit P0-2 regression: a generic noun labelled as the entity
// must never assemble a confirmed conflict, even when the word
// appears in every evidence quote. The original probe labelled three
// quotes that name no hall at all "public" / "festival" /
// "programme" and got confirmed_conflict, because the generic list
// was finite and every quote contained the word.
import test from "node:test";
import assert from "node:assert/strict";
import * as core from "../src/core.js";

function mk(claimId, type, entity, quote, extra = {}) {
  const r = core.buildClaim(
    { docId: `doc-${claimId}`, title: `Doc ${claimId}`, version: "v1", text: quote },
    { claimId, type, entity, quote, ...extra }
  );
  assert.equal(r.ok, true, `claim ${claimId} passes quote gate`);
  return { ...r.claim, docStatus: "current" };
}
const audienceShape = (entity, pubQuote, staffQuote, ruleQuote) => [
  mk("P", "public_promise", entity, pubQuote),
  mk("S", "time_use", entity, staffQuote),
  mk("R", "access_rule", entity, ruleQuote),
];

test("probe: entity=public in three hall-less quotes caps at needs-human", () => {
  const findings = core.runChecks(audienceShape(
    "public",
    "Doors open to the public at 13:00.",
    "Sound check runs from 12:30 to 13:30, restricted to production staff only and closed to the public.",
    "The hall must not be opened to the public until the sound check has finished."
  ));
  const f = findings.find((x) => x.kind === "audience_overlap");
  assert.equal(f.type, "needs_human_judgement");
  assert.equal(f.downgradeReason, "generic_entity");
  assert.match(f.detail, /generic noun, not a proved identity/);
  assert.equal(findings.some((x) => x.type === "confirmed_conflict"), false);
});

test("probe: entity=festival / programme / sound check cap at needs-human", () => {
  for (const [entity, pub, staff, rule] of [
    ["festival",
      "The festival doors open to the public at 13:00.",
      "Festival sound check runs from 12:30 to 13:30 and is restricted to production staff only.",
      "The festival hall must not be opened to the public until the sound check has finished."],
    ["programme",
      "The programme promises doors open to the public at 13:00.",
      "Programme sound check runs from 12:30 to 13:30 and is restricted to production staff only.",
      "The programme hall must not be opened to the public until the sound check has finished."],
    ["sound check",
      "Doors open to the public at 13:00, after the sound check.",
      "The sound check runs from 12:30 to 13:30 and is restricted to production staff only.",
      "Public admission must not begin until the sound check is complete."],
  ]) {
    const findings = core.runChecks(audienceShape(entity, pub, staff, rule));
    const f = findings.find((x) => x.kind === "audience_overlap");
    assert.equal(f?.type, "needs_human_judgement", entity);
    assert.equal(f?.downgradeReason, "generic_entity", entity);
    assert.equal(findings.some((x) => x.type === "confirmed_conflict"), false, entity);
  }
});

test("generic access/building nouns cap: entrance, door, front door, lobby, corridor, building", () => {
  for (const entity of ["entrance", "door", "front door", "lobby", "corridor", "building"]) {
    assert.equal(core.isGenericEntity(entity), true, entity);
    assert.equal(core.entityMatch(entity, entity), "alias", entity);
    const findings = core.runChecks(audienceShape(
      entity,
      `The ${entity} opens to the public at 13:00.`,
      `${entity[0].toUpperCase()}${entity.slice(1)} sound check runs from 12:30 to 13:30 and is restricted to production staff only.`,
      `The ${entity} must not be opened to the public until the sound check has finished.`
    ));
    assert.equal(findings.some((x) => x.type === "confirmed_conflict"), false, entity);
    assert.equal(
      findings.find((x) => x.kind === "audience_overlap")?.downgradeReason,
      "generic_entity", entity);
  }
});

test("unknown single-token common noun caps via quote form; proper name does not", () => {
  // "atrium" is on no list: lower-case in every quote is not identity.
  const capped = core.runChecks(audienceShape(
    "atrium",
    "The atrium opens to the public at 13:00.",
    "Atrium sound check runs from 12:30 to 13:30 and is restricted to production staff only.",
    "The atrium must not be opened to the public until the sound check has finished."
  ));
  assert.equal(capped.some((x) => x.type === "confirmed_conflict"), false);
  assert.equal(
    capped.find((x) => x.kind === "audience_overlap")?.type,
    "needs_human_judgement");
  // A single-token proper name, capitalised mid-sentence in the
  // quotes, is identity evidence and still confirms.
  const named = core.runChecks(audienceShape(
    "Harbor",
    "The Harbor opens to the public at 13:00.",
    "The Harbor sound check runs from 12:30 to 13:30 and is restricted to production staff only.",
    "The Harbor must not be opened to the public until the sound check has finished."
  ));
  assert.equal(
    named.find((x) => x.kind === "audience_overlap")?.type,
    "confirmed_conflict");
});

test("legitimate entities are not generic", () => {
  for (const entity of [
    "Main Hall", "Community Room", "Harbor Park", "east entrance",
    "backup projection kit", "east entrance key", "Night Hall",
    "west entrance", "main entrance", "step-free east entrance",
    "Hall B", "東入口", "西入口", "メインホール",
  ]) {
    assert.equal(core.isGenericEntity(entity), false, entity);
    assert.equal(core.entityMatch(entity, entity), "exact", entity);
  }
  for (const entity of [
    "public", "festival", "programme", "sound check", "the entrance",
    "step-free entrance", "public programme", "production staff",
    "rain plan", "入口", "玄関", "正面入口", "ロビー",
  ]) {
    assert.equal(core.isGenericEntity(entity), true, entity);
  }
});

// --- A/B/C conclusions must survive the generic cap ------------------

test("scene A shape still confirms (A-F1)", () => {
  const findings = core.runChecks(audienceShape(
    "Main Hall",
    "The Main Hall opens to the public at 13:00.",
    "Main Hall sound check runs from 12:30 to 13:30 and is restricted to production staff only.",
    "The Main Hall must not be opened to the public until the sound check has finished."
  ));
  assert.equal(
    findings.find((x) => x.kind === "audience_overlap")?.type,
    "confirmed_conflict");
});

test("scene B shape still confirms + gaps (B-F1 confirmed, B-F2 gap)", () => {
  const findings = core.runChecks([
    mk("B1", "availability", "Community Room",
      "The Community Room is booked by the Harbor Choir Society from 12:00 to 16:00."),
    mk("B3", "dependency", "Backup projection kit",
      "The backup projection kit must be set up and tested in the Community Room before 15:30.",
      { targetEntity: "Community Room", serviceEntity: "Backup projection kit" }),
    mk("B4", "service_window", "Backup projection kit",
      "The backup projection kit is serviced by a projection technician whose contracted hours are 09:00 to 13:00."),
    mk("B5", "service_window", "Backup projection kit",
      "Outside those hours, call-out cover is not currently booked and is available by separate arrangement only."),
    mk("B6", "dependency", "Backup projection kit",
      "We assume the supplier will set up the backup projection kit on the day."),
  ]);
  assert.equal(
    findings.find((x) => x.kind === "booked_space_conflict")?.type,
    "confirmed_conflict");
  assert.equal(
    findings.find((x) => x.kind === "dependency_evidence_gap")?.type,
    "evidence_gap");
});

test("scene C shape still confirms + gaps (C-F1 confirmed, C-F2 gap)", () => {
  const findings = core.runChecks([
    mk("C1", "public_promise", "east entrance",
      "The east entrance is open throughout the festival."),
    mk("C2", "access_rule", "east entrance",
      "The east entrance remains locked except during scheduled deliveries."),
    mk("C3", "availability", "east entrance",
      "The east entrance is the only step-free entrance."),
    mk("C4", "assignment", "east entrance key",
      "The east entrance key is held by the security team leader on duty."),
    mk("C5", "assignment", "east entrance",
      "Record the named person for the east entrance key."),
    mk("C6", "responsibility", "volunteers",
      "Volunteer duties does not cover keys."),
    mk("C7", "dependency", "east entrance",
      "Confirm the east entrance route is usable end to end; not yet done."),
  ]);
  assert.equal(
    findings.find((x) => x.kind === "access_promise_conflict")?.type,
    "confirmed_conflict");
  assert.equal(
    findings.find((x) => x.kind === "access_operability_gap")?.type,
    "evidence_gap");
});

test("qualified specific access entities confirm; bare/generic still cap (v8.18 overreach)", () => {
  for (const entity of ["east entrance", "west entrance", "main entrance", "step-free east entrance"]) {
    const findings = core.runChecks([
      mk("Q1", "public_promise", entity,
        `The ${entity.replace("step-free ", "")} is open throughout the festival.`),
      mk("Q2", "access_rule", entity,
        `The ${entity.replace("step-free ", "")} remains locked except during scheduled deliveries.`),
      mk("Q3", "availability", entity,
        `The ${entity.replace("step-free ", "")} is the only step-free entrance.`),
    ]);
    assert.equal(
      findings.find((x) => x.kind === "access_promise_conflict")?.type,
      "confirmed_conflict", entity);
  }
  for (const entity of ["entrance", "door", "public", "festival", "programme", "step-free entrance"]) {
    assert.equal(core.isGenericEntity(entity), true, entity);
  }
});

test("access proof: generic locking rule + delivery-elsewhere legs confirm (live v8.19)", () => {
  const findings = core.runChecks([
    mk("A1", "public_promise", "east entrance",
      "The east entrance provides a step-free route into the Main Hall and is open throughout the festival."),
    mk("A2", "access_rule", "east entrance",
      "Entrance doors remain locked at all times except during scheduled deliveries."),
    mk("A3", "availability", "east entrance",
      "The east entrance is the venue's only step-free entrance."),
    mk("A4", "dependency", "loading dock",
      "Scheduled deliveries use the loading dock."),
  ]);
  assert.equal(
    findings.find((x) => x.kind === "access_promise_conflict")?.type,
    "confirmed_conflict");
});

test("access proof: conflicting qualifier never joins (west rule vs east promise)", () => {
  const findings = core.runChecks([
    mk("W1", "public_promise", "east entrance",
      "The east entrance is open throughout the festival."),
    mk("W2", "access_rule", "east entrance",
      "The west entrance remains locked at all times except during scheduled deliveries."),
    mk("W3", "availability", "east entrance",
      "The east entrance is the venue's only step-free entrance."),
  ]);
  assert.notEqual(
    findings.find((x) => x.kind === "access_promise_conflict")?.type,
    "confirmed_conflict");
});

test("access proof: auxiliary pointer cannot forge identity for a general rule", () => {
  const findings = core.runChecks([
    mk("X1", "public_promise", "east entrance",
      "The east entrance is open throughout the festival."),
    mk("X2", "access_rule", "east entrance",
      "The main entrance remains locked at all times except during scheduled deliveries.",
      { targetEntity: "main entrance" }),
    mk("X3", "availability", "east entrance",
      "The east entrance is the venue's only step-free entrance."),
  ]);
  assert.notEqual(
    findings.find((x) => x.kind === "access_promise_conflict")?.type,
    "confirmed_conflict");
});
