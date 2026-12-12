# Closure rehearsal + evidence board UI — live record (2026-12-12)

## Closure conversational rehearsal — PASS (HLSEED/HLST copies only)

Run rmxjvu8if1x, scope HLSEED docs 02–07 + HLST-1. COMPLETE 7/7,
23 claims, 4 unknown (17%). F-2 confirmed Main Hall 13:00–13:30
(F-1 east-entrance confirmed also legitimately in scope; runbook
expected only A — runbook scope error, recorded).

1. Approval → exactly one remediation issue HLST-5, native card.
2. Counterexample: HLST-5 → Done, no document edited, re-check
   state=open. Issue Done does not close a finding, conversationally.
3. Edited HLSEED doc02 copy 13:00→13:30; ~6 min later monitor had
   marked needs_recheck (first live scheduledTrigger observation).
   changedDocs also listed unedited issue-HLST-1 — hash-calibre
   anomaly, does not affect closure decision, to investigate.
4. Fresh review still reproduced conflict from doc04 13:00 doors row;
   re-check stayed open; forced confirm-close refused
   ("not pending close"). Runbook had only planned the doc02 edit —
   product correct, runbook wrong.
5. Edited HLSEED doc04 copy doors row 13:00→13:30. Fresh run
   rmxjx4rw9dt COMPLETE 7/7, 40 claims, 5 unknown (13%); Main Hall
   conflict gone, only east-entrance needs-human remains.
6. Re-check → pending_close, agent asked, did not self-close.
   Human confirm → closed (closedAt 2026-12-12T04:46:26Z), re-read
   still closed.

Anomalies: confirm-close tool called 4× in one turn (each native card
approved; state correct, not convergent — watch when filming);
east-entrance finding shape unstable across runs (confirmed → absent
→ needs-human), extraction variance.

Conclusion: full loop conversationally live-proven. Submission pack
may say full loop end to end.

## Evidence board UI — live v8.9.0

Owner direction 2026-12-12: build UI to recover Design score, homepage
standard (cream paper, serif, left rail, numbered sections, hairlines,
no cards/shadows), sections distinct, EN + Japanese.

- jira:globalPage + confluence:globalPage "Promise to Place", Custom
  UI static frontend, @forge/resolver getDashboard (read-only),
  per-user run index in KVS, no new scopes, agent actions untouched.
- Coverage lede, findings grouped confirmed / evidence gap /
  needs-human / unknown (never dropped), SVG timeline with overlap
  segment + bracket, verbatim evidence + source/version, finding
  state + remediation key, EN|日本語 toggle (default by browser
  language), empty state with judge path.
- Tests: action 34/34, core 94/94.
- Deploy: v8.6.0 (confluence route fix after lint), v8.8.0 fixes,
  v8.9.0 SVG timeline. Both products upgraded, dev installs track.

Live verification (Jira board, run rmxjxzpac3d, A scope):
COMPLETE 7/7, 40 claims, 3 unknown (8%); board shows run, coverage,
F-1 confirmed with 5 evidence quotes, F-2 needs-human; bilingual
toggle both ways. SVG timeline verified: staff-only bar grey-brown
12:30–13:00 + red 13:00–13:30, public-admission diamond tick aligned
with red segment start, overlap bracket+label clear, axis
12:00/13:00/14:00 distinct.

Defects found live and fixed: (1) CSS-grid timeline collapsed at live
width → SVG; (2) unknown-type findings had no group → fourth group,
fallback never drops; (3) Confluence board empty — Forge KVS is per
product installation, runs do not cross products; empty state and
agent prompt now say so explicitly (verified live, both languages).

Note: agent prose in that run invented an "F-3 Unknown" finding;
server cards = 2 and board = 2. Board/server report is the record,
agent narrative is not.
