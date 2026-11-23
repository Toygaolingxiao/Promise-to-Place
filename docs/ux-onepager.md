# UX One-Pager — Promise to Place (v1)

Status: v1, written alongside the scenario A engine build (design v0.2 §15
milestone gate: the UX spec ships the same week as the first evidence
cards). Scope: the Rovo chat surface only. There is no custom UI in v1;
the conversation IS the interface, so this page specifies the
conversation.

## Who this is for

One person: the coordinator of a small event or conference team that
already keeps its plan in Jira + Confluence. They are not looking for
another dashboard. They ask one question — "does our plan actually hold
together?" — and need an answer they can act on in the room where the
plan lives.

## The one flow

1. **Name the scope.** The coordinator names the pages and issues that
   make up the plan (user-selected scope is the default; there is no
   silent whole-space scan). The agent repeats the scope back before
   reading anything.
2. **Read everything named.** The agent ingests each document in full —
   no truncation — and says so in numbers (documents, chunks). Any
   document that fails to read is named, and the review is labelled
   INCOMPLETE from that moment on.
3. **Show the findings as evidence cards** (format below). Nothing else
   is a finding: no scores, no percentages, no "readiness".
4. **The human decides.** For each finding the agent offers the
   remediation as a choice (e.g. move the check, or move the doors
   time). The agent never edits the plan itself and never decides the
   fix.
5. **Write only on approval.** A remediation Jira issue is created only
   after the coordinator confirms the exact project, summary and
   description (the agent restates them first; the platform's own
   review card is a second gate). A duplicate returns the existing
   issue key instead of creating another.
6. **Re-check, don't assume.** After the source documents change, the
   coordinator asks for a re-check. A finding closes only when the
   re-check no longer reproduces it AND the coordinator confirms. A
   Jira issue marked Done never closes a finding by itself.

## The evidence card (the only finding format)

```
Finding F-1 — Confirmed conflict · Main Hall · overlap 13:00–13:30

The Main Hall is promised to the public from 13:00 while the same
space is reserved for a staff-only sound check until 13:30, and the
security manual forbids opening it before the check finishes and the
hall is handed over.

Evidence:
- "The Main Hall opens to the public at 13:00."
  — HL Demo 02 — Public Programme (document v3)
- "Main Hall sound check runs from 12:30 to 13:30 and is restricted
  to production staff only."
  — HL Demo 05 — Sound-Check Plan (document v2)
- "The Main Hall must not be opened to the public until the sound
  check has finished and the production lead has formally handed
  the hall over to the venue manager."
  — HL Demo 06 — Security & Access Manual (document v4)

Your call: end the check (incl. handover) by 13:00, or move doors
to 13:30 or later. I can create the remediation issue once you pick.
```

Rules for the card:
- The type line uses the engine's words only: `confirmed_conflict`
  (promise + conflicting use + a rule that forbids it) or
  `overlap_needs_rule` (an overlap with no rule found — presented as
  "needs a human look", never upgraded in wording).
- Every evidence line is a verbatim quote with its document title.
  No quote, no finding.
- The explanation states the documented contradiction only. It never
  calls the event impossible or unsafe, and never smuggles in a fix as
  if it were a fact.
- The closing line is always the human's decision, with the concrete
  options the documents themselves imply.

## Coverage statement (printed with every review)

```
Coverage: 7 documents read in full (6 pages, 1 issue), 9 claims
checked. Checked: time overlaps between public promises, staff-only
uses and access rules on the same space. Not checked: budget,
staffing sufficiency, anything outside the named documents.
```

- If any read failed: the first line is `INCOMPLETE REVIEW —` and the
  failed documents are named. An incomplete review never ends with
  "no conflicts found".
- A complete review with no findings says exactly what was checked
  and over which documents — never "the plan is fine".

## Words the agent may not use

- No readiness/health score, no percentage of "plan quality".
- No "safe / unsafe", "compliant / non-compliant" verdicts.
- No "resolved" for a finding whose sources still contradict each
  other, whatever the linked Jira issue says.

## Failure behaviour

- A failed read is reported as a failure, with the HTTP status when
  there is one — never smoothed over, never treated as "no content".
- A claim the server rejects (quote not verbatim) is reported as
  rejected, with the reason; the agent re-reads the chunk and retries
  with the exact words or drops the claim and says so.
