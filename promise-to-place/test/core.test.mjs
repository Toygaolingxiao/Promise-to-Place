// Core engine tests — zero dependencies, Node's built-in runner:
//   node --test promise-to-place/test/core.test.mjs
// Claims are built through buildClaim with the quote as its own source
// document, so every claim passes the verbatim quote gate exactly as a
// submitted claim would; all values are parsed from the quote text.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseTimes, parseDate, datesCompatible, fmtTime, buildClaim, runChecks,
  applyUnknownGate, buildReviewReport, decisionTextFor, findingStillHolds,
} from "../src/core.js";

function mk(claimId, type, entity, quote, extra = {}) {
  const r = buildClaim(
    { docId: `doc-${claimId}`, title: `Doc ${claimId}`, version: "v1", text: quote },
    { claimId, type, entity, quote, ...extra }
  );
  assert.equal(r.ok, true, `claim ${claimId} should pass the quote gate`);
  return { ...r.claim, docStatus: "current" };
}
const kinds = (findings) => findings.map((f) => `${f.kind}:${f.type}`);

// --- dates and overnight intervals ----------------------------------------

test("parseTimes: overnight interval keeps textual order, end past midnight", () => {
  const t = parseTimes("Night cover runs 22:00–02:00.");
  assert.equal(t.kind, "interval");
  assert.equal(t.start, 22 * 60);
  assert.equal(t.end, 26 * 60);
  assert.equal(t.overnight, true);
  assert.equal(t.startText, "22:00");
  assert.equal(t.endText, "02:00");
  assert.equal(fmtTime(t.end), "02:00");
});

test("parseTimes: implausible overnight span falls back to min/max", () => {
  const t = parseTimes("The table lists the check as 13:30 to 12:30.");
  // A 23h "overnight" reading is implausible, so the interval falls
  // back to min/max 12:30-13:30 as before.
  assert.equal(t.start, 12 * 60 + 30);
  assert.equal(t.end, 13 * 60 + 30);
  assert.equal(t.overnight, undefined);
});

test("parseDate: ISO and long forms, with and without year", () => {
  assert.equal(parseDate("on 2026-08-01 at noon").dateKey, "2026-08-01");
  assert.equal(parseDate("Saturday 1 August 2026").dateKey, "2026-08-01");
  assert.equal(parseDate("August 1, 2026").dateKey, "2026-08-01");
  assert.equal(parseDate("1 August").dateKey, "--08-01");
  assert.equal(parseDate("August 1").dateKey, "--08-01");
  assert.equal(parseDate("no date here"), null);
});

test("datesCompatible: different days never overlap, unknown date keeps assumption", () => {
  const a = parseTimes("Opens 13:00 on 1 August 2026.");
  const b = parseTimes("Check 12:30 to 13:30 on 2 August 2026.");
  const undated = parseTimes("Check 12:30 to 13:30.");
  const yearless = parseTimes("Check 12:30 to 13:30 on 1 August.");
  assert.equal(datesCompatible(a, b), false);
  assert.equal(datesCompatible(a, undated), true);
  assert.equal(datesCompatible(a, yearless), true);
});

test("cross-day same clock times do not produce a confirmed conflict", () => {
  const claims = [
    mk("P1", "public_promise", "Main Hall", "The Main Hall opens to the public at 13:00 on 1 August 2026."),
    mk("S1", "time_use", "Main Hall", "Main Hall sound check runs from 12:30 to 13:30 on 2 August 2026 and is restricted to production staff only."),
    mk("R1", "access_rule", "Main Hall", "The Main Hall must not be opened to the public until the sound check has finished."),
  ];
  assert.deepEqual(runChecks(claims), []);
});

test("same-day dated claims still confirm, with the date in the overlap", () => {
  const claims = [
    mk("P1", "public_promise", "Main Hall", "The Main Hall opens to the public at 13:00 on 1 August 2026."),
    mk("S1", "time_use", "Main Hall", "Main Hall sound check runs from 12:30 to 13:30 on 1 August 2026 and is restricted to production staff only."),
    mk("R1", "access_rule", "Main Hall", "The Main Hall must not be opened to the public until the sound check has finished."),
  ];
  const findings = runChecks(claims);
  assert.deepEqual(kinds(findings), ["audience_overlap:confirmed_conflict"]);
  assert.match(findings[0].overlap, /13:00–13:30 on 1 August 2026/);
});

// --- generic double-booking -------------------------------------------------

test("generic overlap: two public uses of one hall, needs-human only", () => {
  const claims = [
    mk("U1", "time_use", "Main Hall", "The choir concert runs in the Main Hall from 14:00 to 15:30 and opens to the public."),
    mk("U2", "time_use", "Main Hall", "The dance workshop runs in the Main Hall from 15:00 to 16:00 and opens to the public."),
  ];
  const findings = runChecks(claims);
  assert.deepEqual(kinds(findings), ["generic_overlap:needs_human_judgement"]);
  assert.equal(findings[0].overlap, "15:00–15:30");
});

test("generic overlap: identical window restated is corroboration, not a finding", () => {
  const claims = [
    mk("U1", "time_use", "Main Hall", "Sound check in the Main Hall runs 12:30 to 13:30, production staff only."),
    mk("U2", "time_use", "Main Hall", "| 12:30–13:30 | Main Hall | Sound check (production staff only) | Production |"),
  ];
  assert.deepEqual(runChecks(claims), []);
});

test("generic overlap: two bookings of one room on different days do not pair", () => {
  const claims = [
    mk("B1", "availability", "Community Room", "The Community Room is booked from 12:00 to 16:00 on 1 August 2026."),
    mk("B2", "availability", "Community Room", "The Community Room is booked from 14:00 to 18:00 on 2 August 2026."),
  ];
  assert.deepEqual(runChecks(claims), []);
});

// --- access wording is evidence-derived, not scenario-baked -----------------

test("access conflict without a delivery exception never mentions deliveries", () => {
  const claims = [
    mk("P1", "public_promise", "East entrance", "The east entrance provides a step-free route and is open throughout the conference."),
    mk("A1", "access_rule", "East entrance", "The east entrance is the venue's only step-free entrance."),
    mk("L1", "access_rule", "East entrance", "The east entrance remains locked at all times."),
  ];
  const findings = runChecks(claims);
  assert.deepEqual(kinds(findings), ["access_promise_conflict:confirmed_conflict"]);
  assert.equal(findings[0].overlap, "open throughout the conference");
  assert.doesNotMatch(findings[0].detail, /deliver/i);
  assert.doesNotMatch(findings[0].detail, /festival/i);
});

// --- report honesty ----------------------------------------------------------

test("report header carries finding count and ID list", () => {
  const report = buildReviewReport({
    coverageStatus: "complete",
    coverage: { documents: [], totalDocumentsAttempted: 2, ingestedDocuments: 2, totalClaims: 5, unknownClaims: 0, unknownShare: 0 },
    failures: [],
    findings: [
      { findingId: "F-1", kind: "audience_overlap", type: "confirmed_conflict", entity: "Main Hall", overlap: "13:00–13:30", detail: "d", evidence: [] },
      { findingId: "F-2", kind: "generic_overlap", type: "needs_human_judgement", entity: "Hall B", overlap: "15:00–15:30", detail: "d", evidence: [] },
    ],
  });
  assert.match(report, /Findings: 2 \(F-1, F-2\)\./);
});

test("report: not-run and empty reviews say nothing was reviewed", () => {
  const notRun = buildReviewReport({
    coverageStatus: "not_run",
    coverage: { documents: [], totalClaims: 0, coverageReasons: ["checks_not_run"] },
    failures: [], findings: [],
  });
  assert.match(notRun, /NOT RUN/);
  assert.match(notRun, /nothing has been reviewed/);
  assert.doesNotMatch(notRun, /No contradiction/);

  const empty = buildReviewReport({
    coverageStatus: "incomplete",
    coverage: { documents: [], totalDocumentsAttempted: 0, ingestedDocuments: 0, totalClaims: 0, coverageReasons: ["no_documents_ingested", "no_accepted_claims"] },
    failures: [], findings: [],
  });
  assert.match(empty, /INCOMPLETE/);
  assert.match(empty, /nothing was reviewed/);
  assert.match(empty, /Findings: 0\./);
});

test("report: rejected claims are named as uncovered", () => {
  const report = buildReviewReport({
    coverageStatus: "incomplete",
    coverage: { documents: [], totalDocumentsAttempted: 1, ingestedDocuments: 1, totalClaims: 3, rejectedClaims: 2, coverageReasons: ["claims_rejected_by_quote_gate"] },
    failures: [], findings: [],
  });
  assert.match(report, /2 submitted claim\(s\) were rejected by the verbatim quote gate/);
});

test("decision sentences are specific per finding kind", () => {
  assert.match(decisionTextFor({ kind: "audience_overlap" }), /move the public admission/);
  assert.match(decisionTextFor({ kind: "access_promise_conflict" }), /change the public promise/);
  assert.match(decisionTextFor({ kind: "access_operability_gap" }), /name the key holder/);
  assert.match(decisionTextFor({ kind: "generic_overlap" }), /shared use is intended/);
  for (const kind of ["audience_overlap", "booked_space_conflict", "dependency_evidence_gap", "generic_overlap"]) {
    assert.match(decisionTextFor({ kind }), /The agent does not choose the fix\./);
  }
});

// --- closure window matching stays overnight-correct -------------------------

test("findingStillHolds: overnight window does not swallow the next morning", () => {
  const card = { kind: "generic_overlap", entity: "Night Hall", overlap: "22:00–02:00" };
  const same = [{ kind: "generic_overlap", type: "needs_human_judgement", entity: "Night Hall", overlap: "22:00–02:00" }];
  const morning = [{ kind: "generic_overlap", type: "needs_human_judgement", entity: "Night Hall", overlap: "03:00–04:00" }];
  assert.equal(findingStillHolds(same, card), true);
  assert.equal(findingStillHolds(morning, card), false);
});

// --- unknown gate unchanged ---------------------------------------------------

test("unknown gate still downgrades confirmed above threshold", () => {
  const claims = [
    mk("K1", "time_use", "Main Hall", "Sound check runs 12:30 to 13:30, staff only."),
    mk("K2", "unknown", "Main Hall", "Something happens at some point."),
    mk("K3", "unknown", "Main Hall", "Another unclear sentence."),
  ];
  const gated = applyUnknownGate(
    [{ kind: "audience_overlap", type: "confirmed_conflict", entity: "Main Hall", overlap: "13:00–13:30", evidence: ["K1"] }],
    claims
  );
  assert.equal(gated.gateFired, true);
  assert.equal(gated.findings[0].type, "unconfirmed_overlap");
});

// --- A/B/C gold-shape regression ----------------------------------------------

test("scenario A shape: one confirmed audience overlap, nothing else", () => {
  const claims = [
    mk("A-G1", "public_promise", "Main Hall", "The Main Hall opens to the public at 13:00."),
    mk("A-G2", "time_use", "Main Hall", "Main Hall sound check runs from 12:30 to 13:30 and is restricted to production staff only."),
    mk("A-G3", "access_rule", "Main Hall", "The Main Hall must not be opened to the public until the sound check has finished and the production lead has formally handed the hall over to the venue manager."),
    mk("A-G4", "public_promise", "Main Hall", "| 13:00 | Main Hall | Doors open to the public | Venue team |"),
    mk("A-G5", "time_use", "Main Hall", "| 12:30–13:30 | Main Hall | Sound check (production staff only) | Production |"),
    mk("A-G8", "time_use", "Outdoor stage", "The outdoor stage sound check runs from 10:00 to 11:00."),
  ];
  const findings = runChecks(claims);
  assert.deepEqual(kinds(findings), ["audience_overlap:confirmed_conflict"]);
  assert.equal(findings[0].overlap, "13:00–13:30");
});

test("scenario B shape: booked-space confirmed + dependency evidence gap", () => {
  const claims = [
    mk("B-G1", "availability", "Community Room", "The Community Room is booked by the Harbor Choir Society from 12:00 to 16:00."),
    mk("B-G2", "dependency", "Community Room", "If the rain plan is triggered, the afternoon programme moves to the Community Room and is scheduled to start at 15:30.", { targetEntity: "Community Room" }),
    mk("B-G3", "dependency", "Backup projection kit", "The backup projection kit must be set up and tested in the Community Room before 15:30.", { targetEntity: "Community Room", serviceEntity: "Backup projection kit" }),
    mk("B-G4", "service_window", "Backup projection kit", "The backup projection kit is serviced by a projection technician whose contracted hours are 09:00 to 13:00."),
    mk("B-G5", "service_window", "Backup projection kit", "Outside those hours, call-out cover is not currently booked and is available by separate arrangement only."),
    mk("B-G6", "dependency", "Backup projection kit", "We assume the supplier will set up the backup projection kit on the day."),
    mk("B-G7", "dependency", "Rain plan", "The event lead decides on switching to the rain plan by 11:00."),
    mk("B-G8", "service_window", "PA system", "PA service hours are 10:00 to 21:00."),
  ];
  const findings = runChecks(claims);
  assert.deepEqual(kinds(findings), [
    "booked_space_conflict:confirmed_conflict",
    "dependency_evidence_gap:evidence_gap",
  ]);
  assert.equal(findings[0].overlap, "15:30–16:00");
});

test("scenario C shape: access promise confirmed + operability evidence gap", () => {
  const claims = [
    mk("C-G1", "public_promise", "East entrance", "The east entrance provides a step-free route into the Main Hall and is open throughout the festival."),
    mk("C-G3", "access_rule", "East entrance", "The east entrance is the venue's only step-free entrance."),
    mk("C-G4", "access_rule", "East entrance", "The east entrance remains locked at all times except during scheduled deliveries."),
    mk("C-G5", "access_rule", "East entrance key", "The key for the east entrance is held by the security team leader on duty."),
    mk("C-G7", "dependency", "Volunteer guide", "The volunteer guide does not cover entrance keys; key holding is a security-team responsibility (see document 06)."),
    mk("C-G8", "dependency", "East entrance key", "The east entrance key sits with the security team leader on duty. Record the named person for festival day here so volunteers can direct visitors."),
    mk("C-G9", "dependency", "East entrance", "| East entrance: confirm the step-free route is usable end to end (surface, width, no stored items) | Not yet done — scheduled for the 2026-07-25 site walk |"),
  ];
  const findings = runChecks(claims);
  assert.deepEqual(kinds(findings), [
    "access_promise_conflict:confirmed_conflict",
    "access_operability_gap:evidence_gap",
  ]);
  // The festival wording here is quoted from the evidence itself.
  assert.equal(findings[0].overlap, "open throughout the festival");
  assert.match(findings[0].detail, /locked except during scheduled deliveries/);
  assert.equal(findings[1].overlap, "promised access period");
});
