# B/C live acceptance — 2026-12-12 (v8.0.0 → v8.2.0)

- C (v8.0.0, run rmxj4v2m7zq): PASS. Coverage COMPLETE 7/7, 25 claims, 1 unknown (4%).
  F-1 confirmed conflict east entrance open-throughout vs locked-except-deliveries
  (delivery exception + deliveries routed to loading dock + no alternative);
  F-3 evidence gap operability (unnamed key holder, HL-104 To Do, volunteers no
  keys, route verification outstanding) — separate types. F-2 also reported the
  scenario A Main Hall 13:00–13:30 conflict (in scope, legitimate); its evidence
  listed the handover quote twice + one east-entrance quote (dedupe fixed v8.2.0).
- B round 1 (v8.0.0, run rmxj4s7ucbk): FAIL. COMPLETE 4/4, 11 claims, 9% unknown,
  only needs-human-judgement. Booking quote truncated (no room name / 12:00 start),
  service-window legs not extracted; agent pre-narrative contradicted server report.
  Fix: prompt whole-row quotes + rain-plan chain legs + report-first (v8.1.0, 082b78b).
- B round 2 (v8.1.0, run rmxj56wew9d): FAIL. COMPLETE 4/4, only 8 claims, 0 unknown,
  needs-human only. Booking row now whole, but setup claim entity named after the
  programme with no targetEntity, so location never joined; service_window claims
  still not extracted. No pre-narrative (report-first held).
  Fix: core resolveLocationKey from quote vs booked entities + report evidence
  dedupe + prompt extraction self-check (v8.2.0, 519cb5e, core 93/93).
- B round 3 (v8.2.0): running.
- B round 3 (v8.2.0, run rmxj5knhs9n): PARTIAL. COMPLETE 4/4, 10 claims.
  F-1 confirmed conflict Community Room 15:30–16:00 (booking 12:00–16:00) — PASS leg.
  F-2 needs-human, not evidence gap: service_window extracted was PA hours
  (correctly not softening), technician window + no-call-out legs still missed.
  Fix: prompt incomplete-chain → one re-extraction pass for named missing legs
  (v8.3.0, 5caa001). B round 4 running.
- B round 4 (v8.3.0, run rmxj5rp8h1b): FAIL same shape; prompt re-extraction
  loop did not trigger. Root fix instead: server-side deterministic scan for
  contracted-hours / call-out sentences at run-checks, through the same quote
  gate, source=server-scan (v8.4.0, 16bc433, core 94/94, stubs 27/27).
- B round 5 (v8.4.0, run rmxj64cddjx): PASS. COMPLETE 4/4, 9 claims, 0 unknown.
  F-1 confirmed conflict Community Room 15:30–16:00; F-2 evidence gap backup
  projection kit before 15:30 (booked 12:00–16:00, service 09:00–13:00, no
  call-out booked, assumption basis, setup duration undocumented) — separate
  types, PA hours not cited. G2 live leg done; PR #6 merge still pending Bao.

## Seed live test — 2026-12-12
- Round 1 (v8.4.0): Jira OK (HLST-1..4, statuses correct, idempotent).
  Confluence FALSE SUCCESS: agent reported 12 pages seeded with the OLD PTP
  space page IDs; fresh HLSEED space had 0. Root cause: Confluence v2 filter
  param is `space-id`; code sent `spaceId`, silently ignored, title matched
  same-titled pages in other spaces. Stub mirrored the bug, so 27/27 missed it.
- Fix (v8.5.0, b0511be): `space-id` param + defensive spaceId/title filter on
  results; stub corrected to real API behaviour.
- Round 2 (v8.5.0): PASS. 12 pages created in HLSEED (IDs 9764865..10092545),
  spot-check doc 09 in HLSEED with 15:30 text; HLST still 4 issues; idempotent
  re-run created nothing. Judge seed path live-proven on same site; second
  clean site still owed.
