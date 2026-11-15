# Codegeist 2026 — Official Rules Check

Checked: 2026-11-13, against the official Devpost pages
(`codegeist2026.devpost.com` — hackathon homepage, Official Rules, Resources).
All times converted and re-verified; JST = Japan Standard Time.

## Verified facts

- **Registration & submission period:** October 27, 2026, 9:00 am PT – December 22, 2026, 12:00 pm PT.
  Submission deadline in Japan: **December 23, 2026, 05:00 JST**.
- **Judging period:** January 5 – February 3, 2027 (PT). Winners announced on or around February 15, 2027.
- **Eligibility:** open to individuals who have reached the age of majority where they reside; teams and organisations also allowed. Excluded locations include Brazil, Quebec, Russia, Belarus, Crimea, Cuba, Iran, North Korea, Syria, Sudan and Myanmar. **Japan is not excluded. Solo entry is fine.**
- **What to build:** an app on **Atlassian Forge** integrating at least one of Jira, Confluence, Jira Service Management, Bitbucket, Teamwork Graph or Rovo.
- **Categories (choose one):** Apps for Software Teams / Apps for Business Teams / Apps for Specialized Industries. There is **no events category**. The sponsor may reassign a project to another category.
- **Bonus prizes ($1,500 × 6 each):** Best Agents (Rovo/assignable agents) / Best app with Atlassian MCP / Best apps with Teamwork Graph integration / Best Marketplace published app. A submission can win at most one Grand Prize and one Bonus Prize.
- **Best Agents qualification:** a Forge app including the `rovo:agent` module, the `rovo:agentConnector` module, **or** reusable `rovo:skill` + `rovo:action` modules that other agents can invoke.
- **Judging criteria:** Technological Implementation, Design, Potential Impact, Innovation/Idea, Presentation — **20% each**. Stage One is pass/fail on theme fit and use of the required platform.
- **Functionality:** the project must be installable in a judge's test environment via an **installation link**, run consistently, and function as depicted in the video and description.
- **Demo video:** under 5 minutes, uploaded to YouTube and **made public** (the Devpost form also accepts unlisted, but the Official Rules say public — follow the Rules), showing the project functioning. No third-party trademarks or copyrighted music without permission.
- **Language:** all submission materials must be in **English**, or accompanied by an English translation (video, description, testing instructions).
- **New & existing:** projects must be newly created and not published before the submission period, or existing projects updated/rebuilt on Forge after October 27, 2026 with a Forge manifest and at least one Forge module.
- **IP:** the submission must be the entrant's original work, solely owned, and must not violate third-party IP. Third-party SDKs/APIs/data must be authorised for use.
- **Dev environment:** the Resources page offers a free, pre-configured development site with Jira, Confluence, Jira Service Management, Rovo Enterprise, Studio and seeded demo data, available for **90 days**. Only one provisioned site can be active at a time. Provisioning in mid-November 2026 expires in mid-February 2027, which covers the judging period (ends February 4, 10:00 JST).

## Points where the plan (v0.1) had to be corrected or completed

1. Deadline, video length/language and judging weights were "to be confirmed" in the plan — they are now fixed as above. Internal feature freeze should be several days before December 23, 05:00 JST.
2. The plan assumed a generic event-project framing; the submission must pick one of the three official categories (see `open-decisions.md`).
3. The plan's worry that Rovo might require a paid site is largely resolved by the free provisioned dev site (includes Rovo Enterprise) — but the app itself must still be installable by judges in their own environment, so demo data must be reproducible outside the author's site (seed/reset scripts, full instructions).
4. The plan deliberately avoids Preview modules such as `rovo:skill` in v1. That is compatible with the main prizes; Best Agents eligibility is preserved as long as the app keeps a `rovo:agent` module. Teamwork Graph and MCP are bonus-only and stay out of scope unless deliberately chosen.
5. Design and Presentation together carry 40% of the score — UI completeness and the demo video cannot be left to the final days.
