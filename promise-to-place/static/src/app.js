// Promise to Place — read-only evidence board.
// Renders the invoking user's own review runs: verdict first, then
// findings grouped by type, each with its verbatim evidence and
// closure state. No scores, no verdicts — the board shows what the
// documents say and where they disagree; humans decide the fix.
// Layout: left rail (title, numbered run list, coverage summary) +
// editorial main column. Colour is semantic only.
// UI chrome is localized (EN / 日本語); server finding text and
// verbatim quotes stay exactly as returned from the sources.
import { invoke } from "@forge/bridge";

const app = document.getElementById("app");

const STRINGS = {
  en: {
    eyebrow: "Consistency review",
    tagline: "Where the documents disagree, with the quotes to prove it.",
    runs: "Review runs",
    notCheckedYet: "Not checked yet",
    coverage: "Coverage",
    complete: "Complete",
    incomplete: "Incomplete",
    ledePending: "Review started — checks have not run yet.",
    ledePendingLine: "Ask the agent to finish ingesting the documents and run the checks, then reload this page.",
    ledeComplete: "Complete — every named document was read.",
    ledeIncomplete: "Incomplete — do not treat this as evidence that no conflict exists.",
    coverageLine: (read, attempted, claims, unknown, pct) =>
      `${read} of ${attempted} documents read · ${claims} accepted claims · ${unknown} unknown (${pct}%)`,
    reasonFailed: (list) => `Failed reads: ${list}`,
    reasonNoClaims: (list) => `No accepted claims from: ${list}`,
    reasonUnknownGate: "Too many extracted items could not be classified from their quotes, so confirmed conflicts are downgraded to unconfirmed overlaps.",
    groups: {
      confirmed_conflict: ["Confirmed conflicts", "Proven incompatible by the verbatim evidence."],
      evidence_gap: ["Evidence gaps", "No documented arrangement covers what the plan assumes."],
      needs_human: ["Needs human judgement", "Not decidable from the documents alone; a person must rule."],
      unknown: ["Unknown — not decidable from the sources", "The sources do not settle this either way; it is reported, not dropped, and never upgraded into a conflict."],
    },
    groupCount: (n) => `${n} ${n === 1 ? "finding" : "findings"}`,
    types: {
      confirmed_conflict: "Confirmed conflict",
      evidence_gap: "Evidence gap",
      unconfirmed_overlap: "Unconfirmed overlap",
      overlap_needs_rule: "Overlap needing a rule",
      needs_human_judgement: "Needs human judgement",
      unknown: "Unknown",
    },
    states: {
      open: "Open",
      pending_close: "Pending close",
      closed: "Closed",
      needs_recheck: "Needs re-check",
    },
    windows: {
      public: "Public admission",
      staffOnly: "Staff only",
      scheduled: "Scheduled use",
      booked: "Booked",
      setupDeadline: "Setup deadline",
      decisionBy: "Decision by",
      roomBooked: "Room booked",
      serviceWindow: "Service window",
      promised: "Promised",
      rule: "Rule",
    },
    overlap: "Overlap",
    timeline: "Timeline",
    evidence: "Evidence — verbatim from the sources",
    missing: "Missing evidence",
    remediation: (key) => `Remediation ${key}`,
    unknownDocument: "Unknown document",
    noFindingsComplete: "No contradiction of the kinds this engine checks was found in the named documents. That is not a statement that the plan is correct.",
    noFindingsIncomplete: "No finding is reported, but this review is incomplete.",
    emptyLabel: "Evidence board",
    emptyTitle: "Tasks green does not mean the plan holds.",
    emptyIntro: "This board shows the evidence behind each consistency review you run with the Promise to Place agent. To see it in action:",
    emptySteps: [
      "Open <strong>Rovo Chat</strong> and ask the <strong>promise-to-place</strong> agent to seed the Harbor Lights demo data into a Confluence space and a Jira project you choose.",
      "Ask it to run a consistency review of the seeded pages and issues.",
      "Come back here — coverage, findings, verbatim evidence and closure state will be on this board.",
    ],
    emptyProductNote: "Runs are stored per product: a review you run from Jira appears on the Jira board, and a review you run from Confluence appears on the Confluence board. If you ran the review in the other product, open the Promise to Place board there — this board cannot see the other product's runs.",
    emptyNote: "Every task can be done and the plan can still not hold together. This board is where the disagreements between documents are laid out with their evidence.",
    verdictLabel: "Verdict",
    verdictConfirmed: (n) => `${n} confirmed ${n === 1 ? "conflict" : "conflicts"}`,
    verdictParts: {
      confirmed_conflict: (n) => `${n} confirmed ${n === 1 ? "conflict" : "conflicts"}`,
      evidence_gap: (n) => `${n} evidence ${n === 1 ? "gap" : "gaps"}`,
      needs_human: (n) => `${n} needs human judgement`,
      unknown: (n) => `${n} unknown`,
    },
    incompletePrefix: "Incomplete — ",
    verdictMore: (n) => `+${n} more below`,
    verdictNone: "No confirmed conflict reported",
    verdictPending: "Review not checked yet",
    countLabels: {
      confirmed_conflict: "confirmed",
      evidence_gap: "evidence gaps",
      needs_human: "needs human",
      unknown: "unknown",
    },
    documentsRead: "Documents read",
    docClaims: (n) => `${n} ${n === 1 ? "claim" : "claims"}`,
    next: "Next",
    nextActions: {
      open: "Approve remediation in Rovo Chat to create the work order.",
      pending_close: "Confirm the close in Rovo Chat — the contradiction no longer reproduces.",
      needs_recheck: "A source changed. Run a fresh review, then re-check this finding.",
      closed: (date) => (date ? `Closed ${date}.` : "Closed."),
    },
    downgradeLabel: "Downgraded",
    downgradeUnknownGate: "Downgraded from a confirmed conflict: too many extracted items could not be classified from their quotes (unknown share above threshold), so this overlap is reported as unconfirmed.",
    evidenceRoles: {
      promise: "Promise",
      conflicting: "Conflicting use",
      rule: "Rule / booking",
      gap: "Gap evidence",
    },
    moreEvidence: (n) => `Show ${n} more ${n === 1 ? "quote" : "quotes"}`,
    refresh: "Refresh",
    copyPrompt: "Copy prompt",
    copied: "Copied",
    copyFailed: "Copy failed — select the text and copy it manually.",
    demoPromptLabel: "Paste this into Rovo Chat",
    emptyMotifLabel: "Sound check 12:30 to 13:30, doors open 13:00 — overlap 13:00 to 13:30.",
    footer: "Read-only. Findings close only when a fresh review of the edited sources no longer reproduces the contradiction and a human confirms — a Done issue never closes a finding by itself.",
    errorTitle: "Your runs could not be loaded.",
  },
  ja: {
    eyebrow: "整合性レビュー",
    tagline: "文書同士の食い違いを、原文の引用とともに示します。",
    runs: "レビュー実行",
    notCheckedYet: "未照合",
    coverage: "照合範囲",
    complete: "照合完了",
    incomplete: "照合未完了",
    ledePending: "レビュー開始済み — 照合はまだ実行されていません。",
    ledePendingLine: "エージェントに文書の取り込みと照合の実行を依頼し、このページを再読み込みしてください。",
    ledeComplete: "照合完了 — 指定された文書はすべて読み取りました。",
    ledeIncomplete: "照合未完了 — 矛盾がないことの根拠にはなりません。",
    coverageLine: (read, attempted, claims, unknown, pct) =>
      `文書 ${attempted} 件中 ${read} 件を読み取り · 採用された主張 ${claims} 件 · 分類不明 ${unknown} 件（${pct}%）`,
    reasonFailed: (list) => `読み取り失敗：${list}`,
    reasonNoClaims: (list) => `主張が採用されなかった文書：${list}`,
    reasonUnknownGate: "引用から分類できない項目が多すぎるため、確認済みの矛盾は未確認の重なりへ格下げされています。",
    groups: {
      confirmed_conflict: ["確認済みの矛盾", "原文の証拠により、両立しないことが確定したもの。"],
      evidence_gap: ["根拠の欠落", "計画の前提を裏付ける記録が文書にないもの。"],
      needs_human: ["人の判断が必要", "文書だけでは確定できず、人の確認を要するもの。"],
      unknown: ["未判定 — 文書からは決められない", "出典文書だけではどちらとも確定できないもの。落とさずに報告し、矛盾へ格上げはしません。"],
    },
    groupCount: (n) => `${n} 件`,
    types: {
      confirmed_conflict: "確認済みの矛盾",
      evidence_gap: "根拠の欠落",
      unconfirmed_overlap: "未確認の重なり",
      overlap_needs_rule: "ルール確認が必要な重なり",
      needs_human_judgement: "人の判断が必要",
      unknown: "未判定",
    },
    states: {
      open: "未対応",
      pending_close: "クローズ待ち",
      closed: "クローズ済み",
      needs_recheck: "再照合が必要",
    },
    windows: {
      public: "一般入場",
      staffOnly: "スタッフのみ",
      scheduled: "予定利用",
      booked: "予約済み",
      setupDeadline: "設営期限",
      decisionBy: "判断期限",
      roomBooked: "会場予約",
      serviceWindow: "契約時間帯",
      promised: "公表内容",
      rule: "規則",
    },
    overlap: "重なり",
    timeline: "時間帯",
    evidence: "原文の証拠 — 出典文書からの逐語引用",
    missing: "不足している根拠",
    remediation: (key) => `対応課題 ${key}`,
    unknownDocument: "不明な文書",
    noFindingsComplete: "指定された文書の中で、このエンジンが照合する種類の矛盾は見つかりませんでした。計画が正しいことを示すものではありません。",
    noFindingsIncomplete: "指摘事項はありませんが、このレビューは照合未完了です。",
    emptyLabel: "証拠ボード",
    emptyTitle: "タスクが全部グリーンでも、計画が成り立つとは限りません。",
    emptyIntro: "このボードには、Promise to Place エージェントで実行した整合性レビューの証拠が表示されます。試す手順は次のとおりです。",
    emptySteps: [
      "<strong>Rovo Chat</strong> を開き、<strong>promise-to-place</strong> エージェントに、選択した Confluence スペースと Jira プロジェクトへ Harbor Lights のデモデータを投入するよう依頼します。",
      "投入したページと課題について、整合性レビューを実行するよう依頼します。",
      "このページに戻ると、照合範囲、指摘事項、原文の証拠、クローズ状態が表示されます。",
    ],
    emptyProductNote: "レビュー実行は製品ごとに保存されます。Jira から実行したレビューは Jira のボードに、Confluence から実行したレビューは Confluence のボードに表示されます。もう一方の製品で実行した場合は、そちらの Promise to Place ボードを開いてください。このボードからは他製品の実行は見えません。",
    emptyNote: "すべてのタスクが完了していても、計画全体が成り立つとは限りません。このボードでは、文書同士の食い違いを証拠とともに並べます。",
    verdictLabel: "判定",
    verdictConfirmed: (n) => `確認済みの矛盾 ${n} 件`,
    verdictParts: {
      confirmed_conflict: (n) => `確認済みの矛盾 ${n} 件`,
      evidence_gap: (n) => `根拠の欠落 ${n} 件`,
      needs_human: (n) => `人の判断が必要 ${n} 件`,
      unknown: (n) => `未判定 ${n} 件`,
    },
    incompletePrefix: "照合未完了 — ",
    verdictMore: (n) => `他 ${n} 件は下記`,
    verdictNone: "確認済みの矛盾は報告されていません",
    verdictPending: "レビューはまだ照合されていません",
    countLabels: {
      confirmed_conflict: "確認済み",
      evidence_gap: "根拠の欠落",
      needs_human: "人の判断が必要",
      unknown: "未判定",
    },
    documentsRead: "読み取った文書",
    docClaims: (n) => `主張 ${n} 件`,
    next: "次の対応",
    nextActions: {
      open: "Rovo Chat で対応を承認し、作業課題を作成してください。",
      pending_close: "Rovo Chat でクローズを確認してください — 矛盾は再現しなくなっています。",
      needs_recheck: "出典が変更されました。新たにレビューを実行し、この指摘を再照合してください。",
      closed: (date) => (date ? `${date} にクローズ済み。` : "クローズ済み。"),
    },
    downgradeLabel: "格下げ",
    downgradeUnknownGate: "確認済みの矛盾から格下げされています。引用から分類できない項目が多すぎる（分類不明の割合が閾値超過）ため、この重なりは未確認として報告されます。",
    evidenceRoles: {
      promise: "公表内容",
      conflicting: "競合する利用",
      rule: "規則 / 予約",
      gap: "欠落の根拠",
    },
    moreEvidence: (n) => `引用をあと ${n} 件表示`,
    refresh: "再読み込み",
    copyPrompt: "プロンプトをコピー",
    copied: "コピーしました",
    copyFailed: "コピーできませんでした — テキストを選択して手動でコピーしてください。",
    demoPromptLabel: "Rovo Chat に貼り付けてください",
    emptyMotifLabel: "サウンドチェック 12:30–13:30、開場 13:00 — 重なり 13:00–13:30。",
    footer: "読み取り専用です。指摘事項は、修正後の出典を新たにレビューして矛盾が再現しなくなり、人が確認した場合にのみクローズします。課題が完了になっても、それだけでクローズすることはありません。",
    errorTitle: "レビュー実行を読み取れませんでした。",
  },
};

// One exact, copyable prompt for the empty state: seed + review in a
// single ask, so a first-time judge does not have to compose it.
const DEMO_PROMPT =
  "Seed the Harbor Lights demo data into a Confluence space and a Jira " +
  "project I choose, then run a consistency review of the seeded pages " +
  "and issues. Report every finding with its verbatim evidence, and " +
  "tell me when the evidence board is ready to open.";

function initialLang() {
  try {
    const saved = window.localStorage.getItem("ptp-lang");
    if (saved === "en" || saved === "ja") return saved;
  } catch (e) { /* storage unavailable; fall through */ }
  return (navigator.language || "").toLowerCase().startsWith("ja") ? "ja" : "en";
}
let lang = initialLang();
function t(key, ...args) {
  const v = STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
  return typeof v === "function" ? v(...args) : v;
}
function tMap(map, key) {
  return (STRINGS[lang][map] || {})[key] || (STRINGS.en[map] || {})[key] || key;
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso
    : d.toLocaleString(lang === "ja" ? "ja-JP" : undefined);
}
function fmtMin(min) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}
function pad2(n) { return String(n).padStart(2, "0"); }
// Parse every HH:MM in a window string ("12:30–13:30", "before 15:30", "13:00").
function parseWindow(value) {
  if (typeof value !== "string") return null;
  const hits = [...value.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)]
    .map((m) => Number(m[1]) * 60 + Number(m[2]));
  if (!hits.length) return null;
  if (hits.length === 1) return { kind: "point", at: hits[0] };
  return { kind: "interval", start: Math.min(...hits), end: Math.max(...hits) };
}

// Timeline as one inline SVG: scales deterministically at any iframe
// width (the CSS-grid version collapsed in the live Forge iframe).
// Literal hex only — SVG presentation attributes do not resolve var().
const TL_SEMANTIC = {
  confirmed_conflict: "#b33a1f",
  evidence_gap: "#855a14",
  needs_human: "#5b6470",
  unknown: "#5b6470",
};

// Narrow-width timeline: label + value on their own line above each
// track, so nothing is hidden behind horizontal scrolling and the
// overlap segment stays visible at phone / narrow-iframe widths.
function timelineCompactHtml(finding, rows, overlap, hasOverlap, lo, hi, sem) {
  const X0 = 8, X1 = 352;
  const x = (min) => +(X0 + ((min - lo) / (hi - lo)) * (X1 - X0)).toFixed(1);
  const ROW = 54, TOP = 4;
  const rowsH = rows.length * ROW;
  const annotateH = hasOverlap ? 40 : 0;
  const axisY = TOP + rowsH + annotateH + 6;
  const H = axisY + 22;
  const sans = "font-family:-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
  const mono = "font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace";
  let svg = "";
  rows.forEach((r, i) => {
    const top = TOP + i * ROW;
    const cy = top + 38;
    svg += `<text x="${X0}" y="${top + 14}" font-size="11" letter-spacing="1.1" fill="#57534a" style="${sans};text-transform:uppercase">${esc(r.label)}</text>`;
    svg += `<text x="${X1}" y="${top + 14}" text-anchor="end" font-size="11.5" fill="#57534a" style="${mono}">${esc(r.value)}</text>`;
    svg += `<line x1="${X0}" y1="${cy}" x2="${X1}" y2="${cy}" stroke="#e4ded2" stroke-width="1"/>`;
    if (r.parsed.kind === "point") {
      const px = x(r.parsed.at);
      svg += `<line x1="${px}" y1="${cy - 9}" x2="${px}" y2="${cy + 9}" stroke="#1c1b18" stroke-width="2"/>`;
      svg += `<rect x="${px - 3.5}" y="${cy - 14.5}" width="7" height="7" fill="#1c1b18" transform="rotate(45 ${px} ${cy - 11})"/>`;
    } else {
      const bx = x(r.parsed.start), bw = Math.max(2, +(x(r.parsed.end) - bx).toFixed(1));
      svg += `<rect x="${bx}" y="${cy - 4.5}" width="${bw}" height="9" fill="#857a63"/>`;
      if (hasOverlap) {
        const os = Math.max(r.parsed.start, overlap.start);
        const oe = Math.min(r.parsed.end, overlap.end);
        if (oe > os) {
          const ox = x(os), ow = Math.max(2, +(x(oe) - ox).toFixed(1));
          svg += `<rect x="${ox}" y="${cy - 6}" width="${ow}" height="12" fill="${sem}"/>`;
        }
      }
    }
  });
  if (hasOverlap) {
    const by = TOP + rowsH + 4;
    const ox1 = x(overlap.start), ox2 = x(overlap.end);
    const mid = Math.min(X1 - 40, Math.max(X0 + 40, (ox1 + ox2) / 2));
    svg += `<path d="M ${ox1} ${by} L ${ox1} ${by + 7} L ${ox2} ${by + 7} L ${ox2} ${by}" fill="none" stroke="${sem}" stroke-width="1"/>`;
    svg += `<text x="${mid}" y="${by + 24}" text-anchor="middle" font-size="11.5" fill="${sem}" style="${mono}">${esc(t("overlap"))} ${esc(finding.overlap)}</text>`;
  }
  svg += `<line x1="${X0}" y1="${axisY}" x2="${X1}" y2="${axisY}" stroke="#e4ded2" stroke-width="1"/>`;
  svg += `<text x="${X0}" y="${axisY + 17}" font-size="11" fill="#6f695d" style="${mono}">${fmtMin(lo)}</text>`;
  svg += `<text x="${X1}" y="${axisY + 17}" text-anchor="end" font-size="11" fill="#6f695d" style="${mono}">${fmtMin(hi)}</text>`;
  const aria = rows.map((r) => `${r.label} ${r.value}`).join("; ") +
    (hasOverlap ? `; ${t("overlap")} ${finding.overlap}` : "");
  return `<div class="sub-block"><p class="sub-label"><span>${esc(t("timeline"))}</span></p>` +
    `<div class="timeline-wrap"><svg class="timeline-svg" viewBox="0 0 360 ${H}" width="100%" role="img" aria-label="${esc(aria)}">${svg}</svg></div></div>`;
}

function timelineHtml(finding) {
  const rows = [];
  for (const [key, value] of Object.entries(finding.windows || {})) {
    const parsed = parseWindow(value);
    if (parsed) rows.push({ label: tMap("windows", key), value, parsed });
  }
  if (!rows.length) return "";
  const overlap = parseWindow(finding.overlap);
  const hasOverlap = overlap && overlap.kind === "interval";
  let lo = Infinity, hi = -Infinity;
  for (const r of rows) {
    const a = r.parsed.kind === "point" ? r.parsed.at : r.parsed.start;
    const b = r.parsed.kind === "point" ? r.parsed.at : r.parsed.end;
    lo = Math.min(lo, a); hi = Math.max(hi, b);
  }
  if (hasOverlap) { lo = Math.min(lo, overlap.start); hi = Math.max(hi, overlap.end); }
  lo = Math.max(0, lo - 30); hi = Math.min(24 * 60, hi + 30);
  if (hi - lo < 60) hi = lo + 60;
  const group = groupOf(finding);
  const sem = TL_SEMANTIC[group] || TL_SEMANTIC.unknown;
  if (typeof window !== "undefined" && window.innerWidth <= 640) {
    return timelineCompactHtml(finding, rows, overlap, hasOverlap, lo, hi, sem);
  }
  // Geometry: 640-wide viewBox; label column right-aligned to x=158,
  // track x 174..500, value column from x=512.
  const X0 = 174, X1 = 500;
  const x = (min) => +(X0 + ((min - lo) / (hi - lo)) * (X1 - X0)).toFixed(1);
  const ROW = 36, TOP = 6;
  const rowsH = rows.length * ROW;
  const annotateH = hasOverlap ? 42 : 0;
  const axisY = TOP + rowsH + annotateH + 8;
  const H = axisY + 24;
  const sans = "font-family:-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
  const mono = "font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace";
  let svg = "";
  rows.forEach((r, i) => {
    const cy = TOP + i * ROW + ROW / 2;
    svg += `<text x="158" y="${cy + 4}" text-anchor="end" font-size="12" letter-spacing="1.2" fill="#57534a" style="${sans};text-transform:uppercase">${esc(r.label)}</text>`;
    svg += `<line x1="${X0}" y1="${cy}" x2="${X1}" y2="${cy}" stroke="#e4ded2" stroke-width="1"/>`;
    if (r.parsed.kind === "point") {
      const px = x(r.parsed.at);
      svg += `<line x1="${px}" y1="${cy - 9}" x2="${px}" y2="${cy + 9}" stroke="#1c1b18" stroke-width="2"/>`;
      svg += `<rect x="${px - 3.5}" y="${cy - 14.5}" width="7" height="7" fill="#1c1b18" transform="rotate(45 ${px} ${cy - 11})"/>`;
    } else {
      const bx = x(r.parsed.start), bw = Math.max(2, +(x(r.parsed.end) - bx).toFixed(1));
      svg += `<rect x="${bx}" y="${cy - 4.5}" width="${bw}" height="9" fill="#857a63"/>`;
      if (hasOverlap) {
        const os = Math.max(r.parsed.start, overlap.start);
        const oe = Math.min(r.parsed.end, overlap.end);
        if (oe > os) {
          const ox = x(os), ow = Math.max(2, +(x(oe) - ox).toFixed(1));
          svg += `<rect x="${ox}" y="${cy - 6}" width="${ow}" height="12" fill="${sem}"/>`;
        }
      }
    }
    svg += `<text x="512" y="${cy + 4}" font-size="12" fill="#57534a" style="${mono}">${esc(r.value)}</text>`;
  });
  if (hasOverlap) {
    const by = TOP + rowsH + 8;
    const ox1 = x(overlap.start), ox2 = x(overlap.end);
    const mid = Math.min(X1 - 40, Math.max(X0 + 40, (ox1 + ox2) / 2));
    svg += `<text x="158" y="${by + 14}" text-anchor="end" font-size="12" letter-spacing="1.2" fill="#57534a" style="${sans};text-transform:uppercase">${esc(t("overlap"))}</text>`;
    svg += `<path d="M ${ox1} ${by} L ${ox1} ${by + 7} L ${ox2} ${by + 7} L ${ox2} ${by}" fill="none" stroke="${sem}" stroke-width="1"/>`;
    svg += `<text x="${mid}" y="${by + 26}" text-anchor="middle" font-size="12" fill="${sem}" style="${mono}">${esc(finding.overlap)}</text>`;
  }
  // Axis: ticks every 30 minutes; labels at both ends and on the hour.
  for (let tt = Math.ceil(lo / 30) * 30; tt <= hi; tt += 30) {
    svg += `<line x1="${x(tt)}" y1="${axisY}" x2="${x(tt)}" y2="${axisY + 5}" stroke="#c9c0ae" stroke-width="1"/>`;
    if (tt % 60 === 0 && tt > lo + 35 && tt < hi - 35) {
      svg += `<text x="${x(tt)}" y="${axisY + 19}" text-anchor="middle" font-size="11" fill="#6f695d" style="${mono}">${fmtMin(tt)}</text>`;
    }
  }
  svg += `<text x="${X0}" y="${axisY + 19}" text-anchor="start" font-size="11" fill="#6f695d" style="${mono}">${fmtMin(lo)}</text>`;
  svg += `<text x="${X1}" y="${axisY + 19}" text-anchor="end" font-size="11" fill="#6f695d" style="${mono}">${fmtMin(hi)}</text>`;
  const aria = rows.map((r) => `${r.label} ${r.value}`).join("; ") +
    (hasOverlap ? `; ${t("overlap")} ${finding.overlap}` : "");
  return `<div class="sub-block"><p class="sub-label"><span>${esc(t("timeline"))}</span></p>` +
    `<div class="timeline-wrap"><svg class="timeline-svg" viewBox="0 0 640 ${H}" width="100%" role="img" aria-label="${esc(aria)}">${svg}</svg></div></div>`;
}

// Every finding type core emits lands in exactly one group; anything
// unrecognised (including type "unknown" and unconfirmed_overlap) falls
// into the unknown group — a finding is never silently dropped.
function groupOf(finding) {
  if (finding.type === "confirmed_conflict") return "confirmed_conflict";
  if (finding.type === "evidence_gap") return "evidence_gap";
  if (finding.type === "needs_human_judgement" || finding.type === "overlap_needs_rule") {
    return "needs_human";
  }
  return "unknown";
}

// Evidence roles are derived only from the finding kind and the
// evidence order core.js constructs (see the checkers there); when the
// order does not determine a role, none is shown — never invented.
function evidenceRole(f, index) {
  switch (f.kind) {
    case "audience_overlap":
      return ["promise", "conflicting", "rule"][index] || null;
    case "booked_space_conflict":
      return ["conflicting", "rule"][index] || null;
    case "access_promise_conflict":
    case "access_promise_chain_incomplete":
      return index === 0 ? "promise" : index === 1 ? "rule" : "gap";
    case "dependency_evidence_gap":
    case "dependency_chain_incomplete":
    case "access_operability_gap":
    case "access_operability_chain_incomplete":
      return "gap";
    default:
      return f.type === "evidence_gap" ? "gap" : null;
  }
}

// Same de-duplication the server report applies: identical quote from
// the same document version is shown once.
function dedupeEvidence(f) {
  const seen = new Set();
  return (f.evidence || []).filter((e) => {
    const key = `${e.docTitle || ""}|${e.docVersion || ""}|${String(e.quote || "").replace(/\s+/g, " ").trim()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function evidenceHtml(f) {
  const items = dedupeEvidence(f);
  if (!items.length) return "";
  const quote = (e, i) => {
    const role = evidenceRole(f, i);
    return `<blockquote>` +
      (role ? `<div class="evidence-role role-${role}">${esc(tMap("evidenceRoles", role))}</div>` : "") +
      `<div class="quote">“${esc(String(e.quote || "").replace(/\s+/g, " ").trim())}”</div>` +
      `<div class="source">${esc(e.docTitle || t("unknownDocument"))}${e.docVersion ? ` · ${esc(e.docVersion)}` : ""}</div></blockquote>`;
  };
  const head = items.slice(0, 2).map(quote).join("");
  const rest = items.slice(2);
  const folded = rest.length
    ? `<details class="evidence-more"><summary>${esc(t("moreEvidence", rest.length))}</summary>` +
      rest.map((e, i) => quote(e, i + 2)).join("") + `</details>`
    : "";
  return `<div class="evidence sub-block"><p class="sub-label"><span>${esc(t("evidence"))}</span></p>${head}${folded}</div>`;
}

function nextActionHtml(f, state) {
  const actions = STRINGS[lang].nextActions || STRINGS.en.nextActions;
  const text = state === "closed"
    ? actions.closed(f.closedAt ? fmtDate(f.closedAt) : null)
    : actions[state];
  if (!text) return "";
  return `<p class="next-action"><span class="next-label">${esc(t("next"))}</span> ${esc(text)}</p>`;
}

function downgradeHtml(f) {
  if (f.type !== "unconfirmed_overlap" || !f.downgradeReason) return "";
  const text = f.downgradeReason === "unknown_share_above_threshold"
    ? t("downgradeUnknownGate")
    : `${t("downgradeLabel")}: ${f.downgradeReason}`;
  return `<p class="downgrade-note"><span class="next-label">${esc(t("downgradeLabel"))}</span> ${esc(text)}</p>`;
}

function findingHtml(f) {
  const group = groupOf(f);
  const state = f.closureState || "open";
  const missing = (f.missing || []).length
    ? `<div class="missing"><span class="label">${esc(t("missing"))}</span><ul>` +
      f.missing.map((m) => `<li>${esc(m)}</li>`).join("") + `</ul></div>` : "";
  const issue = f.remediationIssueKey
    ? (f.remediationIssueUrl
        ? `<a class="issue-key" href="${esc(f.remediationIssueUrl)}" target="_blank" rel="noopener noreferrer">${esc(t("remediation", f.remediationIssueKey))}</a>`
        : `<span class="issue-key">${esc(t("remediation", f.remediationIssueKey))}</span>`)
    : "";
  const overlap = f.overlap
    ? ` — <span class="entity-overlap">${esc(f.overlap)}</span>` : "";
  return `<article class="finding ${group}">
    <div class="finding-no">${esc(f.findingId)}</div>
    <div class="finding-body">
      <h3 class="entity">${esc(f.entity)}${overlap}</h3>
      <div class="finding-meta">
        <span class="type ${esc(f.type)}">${esc(tMap("types", f.type))}</span>
        <span class="state-${esc(state)}">${esc(tMap("states", state))}</span>
        ${issue}
      </div>
      ${timelineHtml(f)}
      ${f.detail ? `<p class="detail">${esc(f.detail)}</p>` : ""}
      ${downgradeHtml(f)}
      ${missing}
      ${nextActionHtml(f, state)}
      ${evidenceHtml(f)}
    </div>
  </article>`;
}

// Coverage facts shared by the rail summary and the main-column lede.
function coverageFacts(run) {
  const cov = run.coverage || {};
  const attempted = cov.totalDocumentsAttempted ?? (cov.documents || []).length;
  const ingested = cov.ingestedDocuments ?? (cov.documents || []).length;
  const line = t("coverageLine", ingested, attempted, cov.totalClaims ?? 0,
    cov.unknownClaims ?? 0, Math.round((cov.unknownShare || 0) * 100));
  const reasons = [];
  if ((run.failures || []).length) {
    reasons.push(t("reasonFailed",
      run.failures.map((x) => x.detail || `${x.kind} ${x.ref}`).join("; ")));
  }
  if ((cov.documentsWithNoClaims || []).length) {
    reasons.push(t("reasonNoClaims",
      cov.documentsWithNoClaims.map((d) => d.title || d.docId).join("; ")));
  }
  if (cov.unknownGateFired) reasons.push(t("reasonUnknownGate"));
  return { line, reasons };
}

function groupCounts(run) {
  const counts = { confirmed_conflict: 0, evidence_gap: 0, needs_human: 0, unknown: 0 };
  for (const f of run.findings || []) counts[groupOf(f)] += 1;
  return counts;
}

// First-glance verdict: the answer before the audit trail. Confirmed
// conflicts lead with entity + overlap; coverage is demoted to a
// status line here and a document list below.
function verdictStrip(run) {
  if (!run.coverageStatus) {
    return `<section class="verdict"><p class="section-label"><span>${esc(t("verdictLabel"))}</span></p>` +
      `<p class="verdict-headline"><span class="dot pending"></span>${esc(t("verdictPending"))}</p>` +
      `<p class="lede-line">${esc(t("ledePendingLine"))}</p>` +
      `<p class="verdict-actions"><button type="button" class="text-button" data-refresh>${esc(t("refresh"))}</button></p></section>`;
  }
  const counts = groupCounts(run);
  const confirmed = (run.findings || []).filter((f) => groupOf(f) === "confirmed_conflict");
  const complete = run.coverageStatus === "complete";
  const { line, reasons } = coverageFacts(run);
  // One counting statement, nothing more: no score, and no implication
  // about anything the review did not check.
  const parts = ["confirmed_conflict", "evidence_gap", "needs_human", "unknown"]
    .filter((k) => counts[k] > 0)
    .map((k) => {
      const label = (STRINGS[lang].verdictParts || STRINGS.en.verdictParts)[k](counts[k]);
      return k === "confirmed_conflict"
        ? `<span class="verdict-count">${esc(label)}</span>` : esc(label);
    });
  let headline = parts.length ? parts.join(" · ") : esc(t("verdictNone"));
  if (!complete) headline = `${esc(t("incompletePrefix"))}${headline}`;
  let sub = "";
  if (confirmed.length) {
    const first = confirmed[0];
    sub = `<p class="verdict-sub">${esc(first.entity)}${first.overlap ? ` — <span class="verdict-overlap">${esc(first.overlap)}</span>` : ""}` +
      (confirmed.length > 1 ? ` <span class="verdict-more">${esc(t("verdictMore", confirmed.length - 1))}</span>` : "") + `</p>`;
  } else if (!complete) {
    sub = `<p class="verdict-sub">${esc(t("ledeIncomplete"))}</p>`;
  }
  return `<section class="verdict"><p class="section-label"><span>${esc(t("verdictLabel"))}</span></p>` +
    `<p class="verdict-headline">${headline}</p>${sub}` +
    `<p class="verdict-coverage"><span class="dot ${complete ? "complete" : "incomplete"}"></span>` +
    `${esc(complete ? t("complete") : t("incomplete"))} · ${esc(line)}</p>` +
    (!complete && reasons.length
      ? `<ul class="lede-reasons">${reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : "") +
    `</section>`;
}

// Secondary coverage block: which documents, at which version, with how
// many accepted claims — the denominator behind the verdict.
function coverageBlock(run) {
  if (!run.coverageStatus) return "";
  const docs = (run.coverage && run.coverage.documents) || [];
  if (!docs.length) return "";
  const rows = docs.map((d) =>
    `<li><span class="doc-title">${esc(d.title || d.docId || t("unknownDocument"))}</span>` +
    `<span class="doc-meta">${d.version != null && d.version !== "" ? `v${esc(d.version)} · ` : ""}${esc(t("docClaims", d.claims ?? 0))}</span></li>`
  ).join("");
  return `<section class="coverage-docs"><p class="sub-label"><span>${esc(t("documentsRead"))}</span></p>` +
    `<ul class="doc-list">${rows}</ul></section>`;
}

function railCoverage(run) {
  if (!run) return "";
  if (!run.coverageStatus) {
    return `<div class="rail-coverage"><p class="rail-head"><span>${esc(t("coverage"))}</span></p>` +
      `<div class="cov-status"><span class="dot pending"></span>${esc(t("notCheckedYet"))}</div></div>`;
  }
  const { line } = coverageFacts(run);
  const complete = run.coverageStatus === "complete";
  return `<div class="rail-coverage"><p class="rail-head"><span>${esc(t("coverage"))}</span></p>` +
    `<div class="cov-status"><span class="dot ${complete ? "complete" : "incomplete"}"></span>${esc(complete ? t("complete") : t("incomplete"))}</div>` +
    `<div class="cov-line">${esc(line)}</div></div>`;
}

function runHtml(run) {
  let body = verdictStrip(run) + coverageBlock(run);
  if (!run.findings.length && run.coverageStatus) {
    body += run.coverageStatus === "complete"
      ? `<p class="no-findings">${esc(t("noFindingsComplete"))}</p>`
      : `<p class="no-findings">${esc(t("noFindingsIncomplete"))}</p>`;
  }
  let sectionNo = 0;
  for (const key of ["confirmed_conflict", "evidence_gap", "needs_human", "unknown"]) {
    const items = run.findings.filter((f) => groupOf(f) === key);
    if (!items.length) continue;
    sectionNo += 1;
    const [title, summary] = STRINGS[lang].groups[key];
    body += `<section class="group ${key}"><div class="group-head">` +
      `<span class="group-no">${pad2(sectionNo)}</span>` +
      `<div class="group-heading"><h2 class="group-title">${esc(title)}</h2>` +
      `<p class="group-summary">${esc(summary)}</p></div>` +
      `<span class="group-count">${esc(t("groupCount", items.length))}</span></div>`;
    body += items.map(findingHtml).join("");
    body += `</section>`;
  }
  return body;
}


// Static timeline motif for the empty state: the demo's own shape
// (staff-only bar, red overlap, 13:00 tick) in the board's graphic
// language, so the first screen shows what a finding looks like.
function emptyMotifHtml() {
  const sans = "font-family:-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
  const mono = "font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace";
  // Track 12:00–14:00 across x 8..552; 12:30=144, 13:00=280, 13:30=416.
  return `<div class="empty-motif"><svg viewBox="0 0 560 64" width="100%" role="img" aria-label="${esc(t("emptyMotifLabel"))}">` +
    `<line x1="8" y1="26" x2="552" y2="26" stroke="#e4ded2" stroke-width="1"/>` +
    `<rect x="144" y="21.5" width="136" height="9" fill="#857a63"/>` +
    `<rect x="280" y="20" width="136" height="12" fill="#b33a1f"/>` +
    `<line x1="280" y1="12" x2="280" y2="40" stroke="#1c1b18" stroke-width="2"/>` +
    `<rect x="276.5" y="5.5" width="7" height="7" fill="#1c1b18" transform="rotate(45 280 9)"/>` +
    `<text x="144" y="56" text-anchor="middle" font-size="11" fill="#6f695d" style="${mono}">12:30</text>` +
    `<text x="280" y="56" text-anchor="middle" font-size="11" fill="#1c1b18" style="${mono}">13:00</text>` +
    `<text x="416" y="56" text-anchor="middle" font-size="11" fill="#b33a1f" style="${mono}">13:30</text>` +
    `<text x="8" y="14" font-size="10.5" letter-spacing="1.1" fill="#57534a" style="${sans};text-transform:uppercase">${esc(tMap("windows", "staffOnly"))}</text>` +
    `<text x="552" y="14" text-anchor="end" font-size="10.5" letter-spacing="1.1" fill="#57534a" style="${sans};text-transform:uppercase">${esc(tMap("windows", "public"))}</text>` +
    `</svg></div>`;
}

function emptyStateHtml() {
  return `<section class="empty-lede"><p class="section-label"><span>${esc(t("emptyLabel"))}</span></p>` +
    `<p class="lede-status">${esc(t("emptyTitle"))}</p>` +
    `<p>${esc(t("emptyIntro"))}</p>${emptyMotifHtml()}</section>` +
    `<p class="empty-product-note">${esc(t("emptyProductNote"))}</p>` +
    `<ol class="steps">` +
    t("emptySteps").map((s, i) =>
      `<li><span class="step-no">${i + 1}.</span><span>${s}</span></li>`).join("") +
    `</ol>` +
    `<div class="prompt-block"><p class="sub-label"><span>${esc(t("demoPromptLabel"))}</span></p>` +
    `<p class="prompt-text" data-prompt-text>${esc(DEMO_PROMPT)}</p>` +
    `<p class="prompt-actions"><button type="button" class="text-button" data-copy-prompt>${esc(t("copyPrompt"))}</button>` +
    `<button type="button" class="text-button" data-refresh>${esc(t("refresh"))}</button>` +
    `<span class="copy-feedback" data-copy-feedback role="status"></span></p></div>` +
    `<p class="empty-note">${esc(t("emptyNote"))}</p>`;
}

function langToggleHtml() {
  return `<div class="lang-toggle" role="group" aria-label="Language">` +
    `<button data-lang="en" class="${lang === "en" ? "active" : ""}" aria-pressed="${lang === "en"}">EN</button>` +
    `<span class="lang-sep">|</span>` +
    `<button data-lang="ja" class="${lang === "ja" ? "active" : ""}" aria-pressed="${lang === "ja"}">日本語</button></div>`;
}

let dashboard = null;
let selectedRunId = null;
let loadError = null;

function railHtml(runs, selected) {
  return `<aside class="rail">
      <p class="eyebrow">${esc(t("eyebrow"))}</p>
      <h1>Promise <br />to Place</h1>
      <p class="tagline">${esc(t("tagline"))}</p>
      ${langToggleHtml()}
      <hr class="rail-rule" />
      ${runs.length ? `<nav class="run-list"><p class="rail-head"><span>${esc(t("runs"))}</span></p>${runs.map((r, i) =>
        `<button class="run-entry${r.runId === selectedRunId ? " active" : ""}" data-run="${esc(r.runId)}"${r.runId === selectedRunId ? ' aria-current="true"' : ""}>` +
        `<span class="run-no">${pad2(i + 1)}</span>` +
        `<span><span class="run-label">${esc(r.label)}</span>` +
        `<span class="run-date">${r.lastCheckedAt ? esc(fmtDate(r.lastCheckedAt)) : esc(t("notCheckedYet"))}</span></span></button>`
      ).join("")}</nav>` : ""}
      ${railCoverage(selected)}
    </aside>`;
}

function render() {
  document.documentElement.lang = lang === "ja" ? "ja" : "en";
  const runs = (dashboard && dashboard.runs) || [];
  if (runs.length && !runs.some((r) => r.runId === selectedRunId)) {
    selectedRunId = runs[0].runId;
  }
  const selected = runs.find((r) => r.runId === selectedRunId) || null;
  const main = loadError
    ? `<div class="main"><div class="error-box"><p class="section-label"><span>${esc(t("emptyLabel"))}</span></p>` +
      `<p class="lede-status">${esc(t("errorTitle"))}</p>` +
      `<p>${esc(loadError)}</p></div></div>`
    : `<div class="main">` +
      (selected ? runHtml(selected) : emptyStateHtml()) +
      `<p class="footer-note">${esc(t("footer"))}</p></div>`;
  app.innerHTML = `<div class="shell">${railHtml(runs, selected)}${main}</div>`;
  app.querySelectorAll(".run-entry").forEach((entry) => {
    entry.addEventListener("click", () => { selectedRunId = entry.dataset.run; render(); });
  });
  app.querySelectorAll(".lang-toggle button").forEach((btn) => {
    btn.addEventListener("click", () => {
      lang = btn.dataset.lang;
      try { window.localStorage.setItem("ptp-lang", lang); } catch (e) { /* fail silently */ }
      render();
    });
  });
  app.querySelectorAll("[data-refresh]").forEach((btn) => {
    btn.addEventListener("click", () => { loadDashboard(); });
  });
  app.querySelectorAll("[data-copy-prompt]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const feedback = app.querySelector("[data-copy-feedback]");
      try {
        await navigator.clipboard.writeText(DEMO_PROMPT);
        if (feedback) feedback.textContent = t("copied");
      } catch (e) {
        const text = app.querySelector("[data-prompt-text]");
        if (text && window.getSelection) {
          const range = document.createRange();
          range.selectNodeContents(text);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
        if (feedback) feedback.textContent = t("copyFailed");
      }
    });
  });
}

function loadDashboard() {
  invoke("getDashboard")
    .then((data) => { dashboard = data; loadError = null; render(); })
    .catch((err) => {
      loadError = err && err.message ? err.message : String(err);
      render();
    });
}

// The timeline layout switches at 640px; re-render only when crossing it.
let narrowTimeline = window.innerWidth <= 640;
window.addEventListener("resize", () => {
  const narrow = window.innerWidth <= 640;
  if (narrow !== narrowTimeline) { narrowTimeline = narrow; render(); }
});

loadDashboard();
