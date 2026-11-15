# M1 Runbook — Platform Feasibility (Personal Account & Dev Site)

Goal of M1: prove the smallest end-to-end loop on a **personal** Atlassian site —
read one Confluence page, read one Jira issue, and later create one remediation
issue only after explicit approval. Record what actually works, including failures.

Hard rules:

- **Personal account and personal email only.** Never the company Atlassian account,
  company email, company site, or any company data.
- The API token is a credential: it is typed only into your own terminal's
  `forge login` prompt. Never paste it into chat, a document, or this repository.
- Only one provisioned Codegeist site can be active at a time. Provisioning starts
  the 90-day clock; a site provisioned in mid-November 2026 expires in mid-February
  2027, which covers the judging period (ends February 4, 2027, 10:00 JST).

## Step 1 — Personal Atlassian account (no separate "Jira account" exists)

One Atlassian account covers Jira, Confluence and Forge. There is nothing
Jira-specific to register.

1. Go to https://id.atlassian.com/signup and sign up with your **personal email**
   (ideally the same address you used for Devpost and GitHub).
2. Verify the email and finish the profile basics.

Report back: "account ready" (no credentials, obviously).

## Step 2 — API token (for the Forge CLI)

1. Go to https://id.atlassian.com/manage-profile/security/api-tokens
2. **Create API token**, name it `codegeist26`.
3. Keep it somewhere safe on your own machine for Step 4 — you will paste it into
   your terminal once, not send it anywhere.

## Step 3 — Node.js and the Forge CLI (your own PC)

Official Codegeist resources require Node.js 20 or later. In PowerShell:

```powershell
node --version
npm --version
npm install -g @forge/cli
forge --version
```

If Node is missing or older than 20, install the current LTS from https://nodejs.org first.

## Step 4 — Log in and provision the Codegeist dev site

```powershell
forge login
```

Enter your personal Atlassian email and the API token from Step 2 when prompted.

```powershell
forge site provision
```

This creates your dedicated development site — Jira, Confluence, Jira Service
Management, **Rovo Enterprise**, Studio and seeded demo data — and displays its
name, URL and expiration date when ready. You can press Ctrl+C while it works;
provisioning continues in the background, and running `forge site provision`
again shows the status or the finished site's URL.

Report back: **site URL** and **expiration date** (a screenshot of the result is fine).

## Step 5 — Verify the site in a browser

Open the site URL and confirm all three:

- Jira loads and you can create an issue.
- Confluence loads at `<site>/wiki` and you can create a page.
- Rovo Chat is available.

Report back anything that is missing — a missing Rovo is a finding, not a surprise we hide.

## Step 6 — Create the M1 test fixtures

### 6a. A Jira project

If the seeded site has no suitable project, create a team-managed project:

- Name: `Promise to Place Dev`
- Key: `PTP`

### 6b. One test issue (in PTP)

- Summary: `M1 read test — confirm the doors-open time`
- Description: `Test fixture for Promise to Place M1. The venue notes page states the doors-open time. This issue exists so the app can prove it can read a Jira work item.`

### 6c. One Confluence page (any space you own on the site)

Title: `P2P M1 Test — Venue Notes`

Body:

> DEMO DATA — fictional test fixture for Promise to Place.
>
> Harbor Lights Festival, main hall. Doors open to the public at 13:00.
> The sound check in the main hall is staff-only and runs 12:30–13:30.
>
> (This page deliberately contains a simple overlap so the first read/check test has something real to find.)

## Step 7 — Hand back to the build

With the site URL, its expiry, the project key and the two fixtures in place, the
next actions are:

1. `forge create` the app into `app/` (the manifest and app ID are generated here, never hand-written).
2. Install the app to the demo site (`forge install --demo-site`).
3. Run the M1 acceptance checks from `app/README.md`: read the page, read the issue,
   one approved write, duplicate-write check, inaccessible-page check.
4. Write the results — including scopes actually required, Rovo behaviour, quotas
   and any costs observed — into `docs/m1-results.md` and push.

## Troubleshooting notes

- `forge login` rejects the token: create a fresh token in Step 2 and retry; do not reuse an old one from another service.
- `forge site provision` shows an existing site: that is your one active site — use it, and note its expiry date instead of provisioning again.
- Forge CLI complains about the Node version: upgrade Node to the current LTS and reinstall the CLI.
