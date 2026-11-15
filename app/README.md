# Forge App — Placeholder

Nothing has been created here yet, deliberately.

The Forge app will be scaffolded in milestone **M1** with the official CLI, on the owner's personal Atlassian account and personal development site:

```bash
npm install -g @forge/cli
forge login
forge site provision        # Codegeist dev site: Jira, Confluence, JSM, Rovo Enterprise, 90 days
forge create                # generates manifest.yml with a real app ID
forge install --demo-site
```

The manifest and app ID must come from `forge create` — they are **not** hand-written in advance, so this folder intentionally contains no fake manifest or stub code.

## Planned structure (design target, from plan v0.1)

```text
app/
  manifest.yml          # Forge app definition incl. the rovo:agent module (created by forge create)
  src/
    index.*             # app entry / resolvers
    review/             # review orchestration: scope, extraction, checks, findings lifecycle
    adapters/           # Confluence and Jira access through Forge API / Rovo actions
    checks/             # deterministic checks: time intervals, quantities, versions, citation verification
  static/               # UI assets if a custom UI is used
```

## M1 acceptance checks (from plan v0.1)

- Read one Confluence page and one Jira issue on the personal dev site, through the app, and record the scopes actually required.
- Perform one controlled write: create one remediation issue **only after explicit user approval** of the exact target and text.
- Repeat the same write request and confirm no duplicate issue is created (idempotency).
- Request an inaccessible page and confirm the failure is reported as a failure — never silently treated as "no problem found".
- Record Rovo availability, quotas and any costs observed. Costs are unknown until measured; nothing here is assumed to be zero.
