// Evidence-board rendering tests. Run: node static/board-test.mjs
// Imports the real app.js helpers/renderers (DOM bootstrap is
// guarded, @forge/bridge loads dynamically) — no DOM, no network.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  STRINGS, setLang, versionLabel, fmtRunDate, measureText, wrapSvgText,
  svgText, rankEvidence, accessFigureHtml, dependencyFigureHtml, timelineHtml, evidenceHtml,
  coverageBlock, emptyStateHtml, runHtml, railHtml, DEMO_PROMPT, downgradeHtml,
} from "./src/app.js";

const here = dirname(fileURLToPath(import.meta.url));
const appSrc = readFileSync(join(here, "src", "app.js"), "utf8");
const css = readFileSync(join(here, "styles.css"), "utf8");

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed += 1; }
  else { failed += 1; console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
function eq(name, got, want) {
  check(name, got === want, `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
}

// --- versionLabel: one source of truth ------------------------------
eq("versionLabel number", versionLabel(3), "v3");
eq("versionLabel numeric string", versionLabel("3"), "v3");
eq("versionLabel v-prefixed", versionLabel("v3"), "v3");
eq("versionLabel dotted", versionLabel("v5.1"), "v5.1");
eq("versionLabel page v2", versionLabel("page v2"), "page v2");
eq("versionLabel page bare", versionLabel("page 2"), "page v2");
eq("versionLabel Version: prefix", versionLabel("Version: v3"), "v3");
eq("versionLabel null", versionLabel(null), "");
eq("versionLabel undefined", versionLabel(undefined), "");
eq("versionLabel empty", versionLabel("  "), "");
eq("versionLabel doubled input collapses", versionLabel("vv3"), "v3");
eq("versionLabel unrecognised kept", versionLabel("rev 2"), "rev 2");
for (const v of [3, "3", "v3", "vv3", "page v2", "vpage v2", null, "Version: v5"]) {
  check(`no vv from ${JSON.stringify(v)}`, !/vv|vpage/.test(versionLabel(v)), versionLabel(v));
}
// The only places a "v" is prefixed are inside versionLabel itself.
const versionFn = appSrc.slice(appSrc.indexOf("function versionLabel"),
  appSrc.indexOf("// Parse every HH:MM"));
const outside = appSrc.replace(versionFn, "");
check("no v-prefixing outside versionLabel", !/v\$\{/.test(outside));

// Rendered surfaces never show vv / vpage.
setLang("en");
const covHtml = coverageBlock({
  coverageStatus: "complete",
  coverage: { documents: [
    { title: "A", version: "v3", claims: 2 },
    { title: "B", version: "page v2", claims: 1 },
    { title: "C", version: 5, claims: 0 },
    { title: "D", version: null, claims: 1 },
  ] },
});
check("coverage list has v3", covHtml.includes("v3 ·"));
check("coverage list has page v2", covHtml.includes("page v2 ·"));
check("coverage list has v5", covHtml.includes("v5 ·"));
check("coverage list has no vv/vpage", !/vv|vpage/.test(covHtml));

// --- i18n key parity (recursive) ------------------------------------
function keyPaths(obj, prefix, out) {
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    out.push(path);
    if (v && typeof v === "object" && !Array.isArray(v)) keyPaths(v, path, out);
  }
  return out;
}
const enKeys = keyPaths(STRINGS.en, "", []).sort();
const jaKeys = keyPaths(STRINGS.ja, "", []).sort();
eq("i18n key parity", jaKeys.join(","), enKeys.join(","));
check("i18n has >80 keys", enKeys.length > 80, String(enKeys.length));
// No duplicate keys in either language block (source-level).
for (const langName of ["en", "ja"]) {
  const block = appSrc.slice(appSrc.indexOf(`  ${langName}: {`),
    langName === "en" ? appSrc.indexOf("  ja: {") : appSrc.indexOf("\n};"));
  const keys = [...block.matchAll(/^    (\w+):/gm)].map((m) => m[1]);
  eq(`no duplicate ${langName} keys`, new Set(keys).size, keys.length);
}

// --- SVG text wrap / shrink: truncation class -----------------------
const longC = "locked except during scheduled deliveries";
const wrapped = wrapSvgText(longC, 120, 12, { mono: true });
check("long C label wraps to >1 line", wrapped.length > 1, wrapped.join("|"));
check("every wrapped line fits its column",
  wrapped.every((ln) => measureText(ln, 12, { mono: true }) <= 120),
  wrapped.map((ln) => measureText(ln, 12, { mono: true }).toFixed(0)).join(","));
eq("wrapped lines reconstruct the label", wrapped.join(" "), longC);
const jaWrapped = wrapSvgText("配送時を除き原則として施錠されています", 120, 12, {});
check("spaceless JA label hard-wraps and fits",
  jaWrapped.length > 1 && jaWrapped.every((ln) => measureText(ln, 12, {}) <= 120),
  jaWrapped.join("|"));
const shrunk = svgText({ x: 0, y: 0, text: longC, maxWidth: 120, size: 13, mono: true, maxLines: 2 });
check("svgText shrinks before exceeding maxLines", shrunk.size < 13, String(shrunk.size));
check("svgText never ellipsises", !shrunk.svg.includes("…") && !shrunk.svg.includes("..."));

// Figure C with the real long labels: wrapped tspans, taller figure.
const cFinding = {
  findingId: "F-3", kind: "access_promise_conflict", type: "confirmed_conflict",
  entity: "Step-free entrance", overlap: "open throughout the festival",
  windows: { promised: "open throughout the festival", rule: longC },
  evidence: [
    { quote: "open throughout", docTitle: "Guide", docVersion: "v3" },
    { quote: "locked", docTitle: "Manual", docVersion: "page v2" },
    { quote: "only entrance", docTitle: "Plan", docVersion: 2 },
    { quote: "deliveries elsewhere", docTitle: "Plan", docVersion: null },
  ],
};
const cHtml = accessFigureHtml(cFinding);
const cTspans = [...cHtml.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((m) => m[1]);
check("C figure wraps promised label", cTspans.join(" ").includes("open throughout the festival"));
check("C figure wraps rule label", cTspans.join(" ").includes("locked except during scheduled deliveries"));
check("C figure no single line exceeds value column",
  cTspans.every((ln) => measureText(ln, 13, { mono: true }) <= 326));
const cHeight = Number(cHtml.match(/viewBox="0 0 640 (\d+)"/)[1]);
check("C figure grows instead of clipping", cHeight > 132, String(cHeight));
check("C confirmed bracket is vermillion", cHtml.includes('stroke="#b33a1f"'));
const cIncomplete = accessFigureHtml({ ...cFinding, type: "needs_human_judgement" });
check("C incomplete bracket is slate, not red",
  cIncomplete.includes('stroke="#5b6470"') && !cIncomplete.includes("#b33a1f"));

// Timeline A with a long value wraps too.
const aHtml = timelineHtml({
  findingId: "F-1", kind: "audience_overlap", type: "confirmed_conflict",
  entity: "Main Hall", overlap: "13:00–13:30",
  windows: { staffOnly: "12:30–13:30", public: "13:00" },
}, { narrow: false });
check("timeline A renders overlap", aHtml.includes("13:00–13:30"));
const aNarrow = timelineHtml({
  findingId: "F-1", kind: "audience_overlap", type: "confirmed_conflict",
  entity: "Main Hall", overlap: "13:00–13:30",
  windows: { staffOnly: "12:30–13:30", public: "13:00" },
}, { narrow: true });
check("timeline A narrow uses 320 viewBox", aNarrow.includes('viewBox="0 0 320 '));

// --- Evidence hierarchy + folding -----------------------------------
const fiveQuotes = {
  findingId: "F-9", kind: "dependency_evidence_gap", type: "evidence_gap",
  entity: "Stage", windows: {},
  evidence: [
    { quote: "Setup takes two hours.", docTitle: "Plan", docVersion: "v1" },
    { quote: "The room is booked from 09:00.", docTitle: "Plan", docVersion: "v1" },
    { quote: "Technicians must not work outside contracted hours.", docTitle: "Manual", docVersion: "v2" },
    { quote: "A call-out may be arranged.", docTitle: "Plan", docVersion: "v1" },
    { quote: "Rain plan assumes the stage is ready.", docTitle: "Plan", docVersion: "v1" },
  ],
};
const ranked = rankEvidence(fiveQuotes, fiveQuotes.evidence);
check("prohibiting quote ranks first", ranked[0][1] === 2, JSON.stringify(ranked.map((r) => r[1])));
const evHtml = evidenceHtml(fiveQuotes);
const visiblePart = evHtml.split("<details")[0];
check("prohibiting quote visible first",
  visiblePart.indexOf("must not work") > -1 &&
  visiblePart.indexOf("must not work") < visiblePart.indexOf("Setup takes"));
check(">3 quotes fold behind details", evHtml.includes("<details") && evHtml.includes("+2 more quotes"));
eq("exactly 3 quotes stay visible", (visiblePart.match(/<blockquote/g) || []).length, 3);
const facing = evidenceHtml(cFinding);
check("facing pair present", facing.includes("facing-pair confirmed_conflict"));
check("facing deciding quote emphasised", facing.includes("fatal"));
check("evidence source uses versionLabel", facing.includes("· v3") && facing.includes("· page v2"));
check("evidence has no vv", !/vv|vpage/.test(facing));

// --- Semantic colour audit ------------------------------------------
const redRules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter((m) => /var\(--red\)/.test(m[2]))
  .map((m) => m[1].trim());
check("CSS red only in confirmed contexts",
  redRules.every((sel) => /confirmed|verdict-count|verdict-overlap/.test(sel)),
  redRules.join(" | "));
const greenRules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter((m) => /var\(--green\)/.test(m[2]))
  .map((m) => m[1].trim());
eq("CSS green only on complete dot", greenRules.join(","), ".dot.complete");
check("active run entry is not red",
  !/\.run-entry\.active[^{]*\{[^}]*--red/.test(css));
check("no box-shadow anywhere", !css.includes("box-shadow"));
// app.js: every FIG.red use is a confirmed/overlap context.
const redUses = appSrc.split("\n").filter((ln) => ln.includes("FIG.red"));
check("app.js red uses are confirmed/overlap only",
  redUses.every((ln) => /confirmed_conflict|overlap|13:30|rect x="160"/.test(ln)),
  redUses.join(" | "));

// --- Responsive / contrast / motion / focus --------------------------
check("single-column breakpoint is 920px", css.includes("@media (max-width: 920px)"));
check("old 760px breakpoint gone", !css.includes("760px"));
check("focus-visible styled", css.includes(":focus-visible"));
check("180ms fade present", css.includes("180ms"));
check("prefers-reduced-motion respected", css.includes("prefers-reduced-motion"));
function luminance(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const ink3 = css.match(/--ink-3:\s*(#[0-9a-f]{6})/i)[1];
const paper = css.match(/--paper:\s*(#[0-9a-f]{6})/i)[1];
const contrast = (luminance(paper) + 0.05) / (luminance(ink3) + 0.05);
check(`ink-3 contrast >= 4.5:1 (${contrast.toFixed(2)})`, contrast >= 4.5);
eq("paper identity kept", paper.toLowerCase(), "#faf7f1");

// --- Empty state: judge path, both languages -------------------------
for (const l of ["en", "ja"]) {
  setLang(l);
  const html = emptyStateHtml();
  check(`empty ${l} hook present`, html.includes(STRINGS[l].emptyTitle));
  check(`empty ${l} motif present`, html.includes("empty-motif") && html.includes('fill="#b33a1f"'));
  check(`empty ${l} per-product note prominent`,
    html.includes(STRINGS[l].emptyProductNoteLabel) && html.includes(STRINGS[l].emptyProductNote));
  check(`empty ${l} order hook < prompt < steps < product note`,
    html.indexOf(STRINGS[l].emptyTitle) < html.indexOf('data-copy-prompt') &&
    html.indexOf('data-copy-prompt') < html.indexOf('class="steps"') &&
    html.indexOf('class="steps"') < html.indexOf(STRINGS[l].emptyProductNote));
  check(`empty ${l} copyable prompt present`, html.includes("data-copy-prompt"));
}

// --- Run rail compact dates + full run render ------------------------
setLang("en");
const now = new Date("2026-12-14T23:30:00");
eq("compact date EN", fmtRunDate("2026-12-14T23:28:44", "en", now), "14 Dec 23:28");
eq("compact date JA", fmtRunDate("2026-12-14T23:28:44", "ja", now), "12月14日 23:28");
eq("compact date other year", fmtRunDate("2025-01-02T09:05:00", "en", now), "2025 2 Jan 09:05");
const rail = railHtml(
  [{ runId: "r1", label: "Harbor Lights", lastCheckedAt: new Date().toISOString() }],
  null, "r1");
check("rail date has no seconds/locale string", !/:\d\d:\d\d/.test(rail) && !rail.includes("2026/"));

const run = {
  runId: "r1", label: "Harbor Lights", coverageStatus: "complete",
  findings: [cFinding], failures: [],
  coverage: {
    totalDocumentsAttempted: 4, ingestedDocuments: 4, totalClaims: 9,
    unknownClaims: 1, unknownShare: 0.1, unknownGateFired: false,
    documents: [{ title: "Guide", version: "v3", claims: 3 }],
    documentsWithNoClaims: [],
  },
};
const runRendered = runHtml(run);
check("full run renders verdict first",
  runRendered.indexOf("1 confirmed conflict") < runRendered.indexOf("Step-free entrance"));
check("full run has no vv", !/vv|vpage/.test(runRendered));
check("no score/safe language", !/readiness score|\bsafe\b|compliant/i.test(runRendered));

// --- Evidence backlinks + copy-prompt fallback ----------------------
setLang("en");
const linked = evidenceHtml({
  findingId: "F-1", kind: "audience_overlap", type: "confirmed_conflict",
  entity: "Main Hall", windows: {},
  evidence: [
    { quote: "Doors open at 13:00.", docTitle: "Public Programme", docVersion: "v3",
      sourceUrl: "https://example.atlassian.net/wiki/pages/viewpage.action?pageId=42" },
    { quote: "Check runs 12:30-13:30.", docTitle: "PTP-3 — Sound check", docVersion: null,
      sourceUrl: "https://example.atlassian.net/browse/PTP-3" },
    { quote: "No link known.", docTitle: "Orphan", docVersion: null, sourceUrl: null },
    { quote: "Bad scheme.", docTitle: "Evil", docVersion: null, sourceUrl: "javascript:alert(1)" },
  ],
});
check("evidence source links to Confluence page",
  linked.includes('href="https://example.atlassian.net/wiki/pages/viewpage.action?pageId=42"'));
check("evidence source links to Jira issue",
  linked.includes('href="https://example.atlassian.net/browse/PTP-3"'));
check("backlinks open safely", (linked.match(/rel="noopener noreferrer"/g) || []).length === 2);
check("unknown source stays plain text", linked.includes('<div class="source">Orphan</div>'));
check("non-https sourceUrl never rendered as link", !linked.includes("javascript:"));
for (const l of ["en", "ja"]) {
  setLang(l);
  const html = emptyStateHtml();
  check(`empty ${l} copy button labelled`, html.includes(STRINGS[l].copyPrompt));
  check(`empty ${l} agent named Promise to Place`, html.includes("Promise to Place"));
  check(`empty ${l} no old agent slug`, !html.includes("promise-to-place"));
}
check("copy uses clipboard API with select fallback",
  appSrc.includes("navigator.clipboard.writeText") &&
  appSrc.includes("selectNodeContents") &&
  appSrc.includes('document.execCommand("copy")'));

// --- Freeze-B presentation: hierarchy, coverage once, narrow B/C ---
setLang("en");
{
  const verdictPx = Number(css.match(/\.verdict-headline \{[^}]*font-size: (\d+)px/)[1]);
  const brandPx = Number(css.match(/\nh1 \{[^}]*font-size: (\d+)px/)[1]);
  const groupNoPx = Number(css.match(/\.group-no \{[^}]*font-size: (\d+)px/)[1]);
  check("verdict is the largest type on the board",
    verdictPx > brandPx && verdictPx > groupNoPx, `${verdictPx}/${brandPx}/${groupNoPx}`);
  check("wide figures never shrink below nominal (scroll fallback)",
    css.includes(".figure-svg-wide { min-width: 640px; }"));
  check("entity overlap may wrap", !/\.entity-overlap \{[^}]*nowrap/.test(css));
  const html = runHtml(run);
  check("verdict headline is a heading", html.includes('<h2 class="verdict-headline">'));
  check("coverage numbers stated once",
    (html.match(/4 of 4 documents read/g) || []).length === 1);
  check("no coverage ticks duplicate", !html.includes("coverage-ticks"));
  check("document list folded after findings",
    html.indexOf("Step-free entrance") < html.indexOf('<details class="coverage-docs">'));
  check("evidence before Next",
    html.indexOf("Evidence — verbatim") < html.indexOf('class="next-step"'));
  check("demo prompt defaults to Scene A and asks keys first",
    DEMO_PROMPT.includes("Scene A only") && DEMO_PROMPT.includes("ask me for"));
  // B narrow: stacked 320 viewBox, in-figure text >= 12px nominal.
  const bFinding = {
    findingId: "F-2", kind: "dependency_evidence_gap", type: "evidence_gap",
    entity: "Community Room", overlap: "setup by 15:30",
    windows: { roomBooked: "12:00–16:00", serviceWindow: "09:00–17:00", setupDeadline: "15:30" },
    missing: ["call-out cover"], evidence: [],
  };
  const bNarrow = dependencyFigureHtml(bFinding, { narrow: true });
  check("B narrow uses 320 viewBox", bNarrow.includes('viewBox="0 0 320 '));
  const bSizes = [...bNarrow.matchAll(/font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
  check("B narrow in-figure text >= 12px", bSizes.length > 0 && Math.min(...bSizes) >= 12,
    bSizes.join(","));
  check("B ledger has no pre-judged setup-basis cell", !bNarrow.includes("Setup basis"));
  const bMissing = dependencyFigureHtml({ ...bFinding, windows: {} }, { narrow: true });
  check("B missing data says so, draws no figure",
    bMissing.includes("Figure not drawn") && !bMissing.includes("<svg"));
  // C narrow + missing data: no dead scenario wording.
  const cNarrow = accessFigureHtml(cFinding, { narrow: true });
  check("C narrow uses 320 viewBox", cNarrow.includes('viewBox="0 0 320 '));
  const cSizes = [...cNarrow.matchAll(/font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
  check("C narrow in-figure text >= 12px", cSizes.length > 0 && Math.min(...cSizes) >= 12,
    cSizes.join(","));
  const cMissing = accessFigureHtml({ ...cFinding, windows: {} }, { narrow: false });
  check("C missing data: no invented promised/rule wording",
    cMissing.includes("Figure not drawn") && !cMissing.includes("<svg") &&
    !cMissing.includes("locked except during scheduled deliveries"));
  const cWide = accessFigureHtml(cFinding, { narrow: false });
  check("C wide draws no invented deliveries gap position",
    !cWide.includes("deliveries only"));
  // Empty state isolation copy, both languages.
  for (const l of ["en", "ja"]) {
    setLang(l);
    const empty = emptyStateHtml();
    check(`empty ${l} explains per-product/per-user isolation`,
      empty.includes(STRINGS[l].emptyProductNote) &&
      (l === "en" ? empty.includes("per product and per user") : empty.includes("製品ごと・ユーザーごと")));
    check(`empty ${l} motif labels the overlap directly`,
      empty.includes("13:00–13:30") && empty.includes('viewBox="0 0 320 '));
  }
  setLang("en");
}

// --- downgrade reasons: every server reason renders, EN + JA -------
{
  const cases = [
    ["unconfirmed_overlap", "unknown_share_above_threshold", "downgradeUnknownGate"],
    ["needs_human_judgement", "entity_not_in_quote", "downgradeEntityNotInQuote"],
    ["needs_human_judgement", "modality_or_counter_evidence", "downgradeModality"],
    ["needs_human_judgement", "generic_entity", "downgradeGenericEntity"],
  ];
  for (const l of ["en", "ja"]) {
    setLang(l);
    for (const [type, reason, key] of cases) {
      const html = downgradeHtml({ type, downgradeReason: reason });
      check(`downgrade ${reason} renders (${l})`,
        html.includes("downgrade-note") && html.includes(STRINGS[l][key]), html);
    }
    // Unknown future reasons stay visible as their raw code.
    check(`downgrade unknown reason visible (${l})`,
      downgradeHtml({ type: "needs_human_judgement", downgradeReason: "future_reason" })
        .includes("future_reason"));
    // No reason, or a confirmed finding, shows no downgrade note.
    eq(`downgrade absent (${l})`,
      downgradeHtml({ type: "needs_human_judgement", downgradeReason: null }), "");
    eq(`downgrade not on confirmed (${l})`,
      downgradeHtml({ type: "confirmed_conflict", downgradeReason: "generic_entity" }), "");
  }
  setLang("en");
}

console.log(`board-test: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
