# M1 Results — Platform Feasibility (Part 1: setup & smoke tests)

Date: 2026-11-15 (JST). Recorded from live work on the author's personal accounts.
Anything not listed as verified here is still unverified.

## Environment established

- Personal Atlassian account (personal email only; no company account involved).
- Forge CLI **15.1.0**. Note: CLI 15 requires Node.js ^22.23.4 || ^24.22.1 || >=26.12.1 —
  the machine's Node 24.20.0 was rejected; upgrading within the 24.x line (24.22.x, .msi
  installer) fixed it. The CLI reinstall needed
  `npm install -g --allow-scripts=@forge/cli,cloudflared,keytar` because npm blocked
  the packages' install scripts on the first attempt.
- Developer Space: **Toygaolingxiao** (created during `forge create`; Atlassian
  Developer Terms accepted by the author).
- Dev site (Codegeist provisioned): **one-atlas-hqon**,
  https://one-atlas-hqon.atlassian.net — status active, **expires 2027-02-13**,
  which covers the judging period (ends 2027-02-04 10:00 JST).
- App: `promise-to-place`, ID `ari:cloud:ecosystem::app/ea4e90e4-c1c5-46f4-8465-810f4ce8389f`,
  created from the **Rovo → Rovo Agent and action → rovo-agent** template.
  Manifest verified to contain a `rovo:agent` module. Deployed version 2.0.0
  (development environment); installed into **both Jira and Confluence** on the site.
- Local working copy: `C:\code\Promise-to-Place\promise-to-place` on the author's PC.
- Costs so far: none. No payment method involved; Forge free allowance untouched
  at any measurable level.

## Fixtures created on the site

- Jira project **Promise to Place** (key **PTP**), team-managed, Kanban template.
- Issue **PTP-1** — "M1 read test — confirm the doors-open time" (Task, with the
  fixture description from the runbook).
- Confluence space **Promise to Place** with page **"P2P M1 Test — Venue Notes"**
  (fictional Harbor Lights fixture: doors open 13:00 vs staff-only sound check
  12:30–13:30 in the same hall — a deliberate simple overlap for read tests).
- Rovo is present on the site (Rovo Chat entry visible in Jira and Confluence).

### Fixture quirks worth remembering

- The full Jira "Create" dialog fails on this template with
  *"Field 'reporter' cannot be set. It is not on the appropriate screen, or unknown."*
  Reporter is required but absent from the project's create screen. Workaround used:
  board quick-create (reporter is then set automatically to the creator). The app
  itself writes via API later, so this UI quirk does not affect the product.
- A "Confluence only has a 30-day trial" scare turned out to be a **template trial
  prompt**, not the Confluence product. Confluence itself works normally.

## Smoke tests — template agent action (`hello-world-logger`)

The template agent was asked, via its conversation starter, to log a message;
success is judged by the function's own line appearing in `forge logs -e development`.

| # | Context | App installed in | Result | Evidence |
|---|---------|------------------|--------|----------|
| 1 | Confluence page (Venue Notes) | Jira only | **Fail** ×3 — agent replied "I wasn't able to generate a response. Please try again." | `forge logs` completely empty: the function was **never invoked** |
| 2 | Jira board (PTP) | Jira only | **Pass**, first try | `INFO 2026-11-15T07:50:16.570Z … Logging message: M1 smoke test` |
| 3 | Confluence page (Venue Notes) | Jira **and** Confluence | **Pass**, first try | `INFO 2026-11-15T07:53:07.488Z … Logging message: M1 smoke test Confluence` |

### Finding (verified by the three runs above)

**A Forge Rovo agent's actions only dispatch in a product the app is installed
into.** With the app installed in Jira only, invoking the same action from a
Confluence context failed silently at dispatch — zero function invocations, empty
logs — which looks exactly like broken code but is an installation-scope issue.
Consequences:

- Our own testing must exercise the agent from **both** products' contexts.
- The judge installation instructions must say explicitly: install into **both
  Jira and Confluence**, or the agent will appear broken on one side.

## Still open in M1 (Part 2 — real read/write tests, not yet done)

- Add the minimum scopes and prove, through app code (not the UI): read the
  Venue Notes page, read issue PTP-1 — recording the exact scopes actually required.
- One **approved** controlled write through app code (create a remediation-style
  issue), plus a duplicate-submit check.
- Negative test: reading a page the app cannot access must surface as a failure,
  not as "no conflict found".
- Record Rovo behaviour/quotas and any costs observed while doing the above.
