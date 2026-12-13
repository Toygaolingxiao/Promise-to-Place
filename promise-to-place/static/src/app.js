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
    feasibleWindow: "No feasible setup window",
    deliveriesOnly: "deliveries only",
    versus: "vs",
    moreQuotes: (n, roles) => `+${n} more quote${n === 1 ? "" : "s"}${roles ? ` — ${roles}` : ""}`,
    roles: {
      promise: "Promise", staffUse: "Staff-only use", rule: "Rule", use: "Scheduled use",
      booking: "Booking", move: "Move / dependency", setup: "Setup need",
      service: "Service window", callOut: "Call-out", assumption: "Assumption",
      decision: "Decision", onlyAccess: "Only step-free entrance",
      deliveriesElsewhere: "Deliveries elsewhere", keyHolder: "Key holder",
      namedHolder: "Named holder", keyRole: "Key role", verification: "Verification",
      evidence: "Evidence",
    },
    legs: {
      decision: "Decision", roomBooked: "Room booked", technician: "Technician hours",
      callOut: "Call-out booked", setupBasis: "Setup basis",
      onlyStepFree: "Only step-free entrance", deliveriesElsewhere: "Deliveries routed elsewhere",
      promised: "Promised open", lockedRule: "Locked by default",
      keyHolder: "Key holder", namedHolder: "Named key holder",
      guidesHoldKeys: "Guides hold keys", routeVerified: "Route verified",
    },
    legStatus: {
      documented: "✓ documented", negated: "✗ not booked", assumed: "— assumption",
      missing: "? not documented", absent: "✗ absent",
    },
    nextLabel: "Next",
    nextByState: {
      closed: "No action needed — keep the edited sources as the record.",
      pending_close: "Confirm the closure in Rovo Chat; the finding does not close itself.",
      needs_recheck: "Run a fresh review of the edited sources, then re-check this finding.",
    },
    nextConfirmed: "Choose which source changes, then approve a remediation issue in Rovo Chat.",
    nextGap: "Book or document the missing arrangement — or change the plan so it no longer assumes it.",
    nextNeedsHuman: (leg) => leg
      ? `Supply the missing leg — ${leg} — in the source documents, then re-run the review.`
      : "Supply the missing evidence in the source documents, then re-run the review.",
    nextUnknown: "Extraction was too thin to confirm — re-run the review or narrow the scope.",
    nextPending: "Ask the agent to finish the review, or wait — this board refreshes itself once.",
    nextIncomplete: (what) => what
      ? `Supply or fix ${what}, then re-run the review.`
      : "Supply the missing documents or retry the review.",
    nextNoFindings: "Try the rain-plan scope next — a different shape of problem, checked the same way.",
    nextEmpty: "Send the demo review prompt in Rovo Chat — about two minutes to the first finding.",
    nextEmptyPath: "Board path: Jira or Confluence top bar → Apps → Promise to Place. Runs stay in the product they were run from.",
    retry: "Retry",
    refresh: "Refresh",
    unknownGateTick: "20% gate",
    coverageTicks: (read, attempted) => `${read}/${attempted} documents`,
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
    feasibleWindow: "設営可能な時間帯がありません",
    deliveriesOnly: "配送時のみ",
    versus: "対",
    moreQuotes: (n, roles) => `引用をあと ${n} 件表示${roles ? ` — ${roles}` : ""}`,
    roles: {
      promise: "公表内容", staffUse: "スタッフのみの利用", rule: "規則", use: "予定利用",
      booking: "予約", move: "移動・依存関係", setup: "設営の必要性",
      service: "契約時間帯", callOut: "時間外対応", assumption: "前提",
      decision: "判断", onlyAccess: "唯一の段差なし入口",
      deliveriesElsewhere: "配送は別経路", keyHolder: "鍵の保持者",
      namedHolder: "記名された保持者", keyRole: "鍵を持つ役割", verification: "実地確認",
      evidence: "証拠",
    },
    legs: {
      decision: "判断", roomBooked: "会場予約", technician: "技術者の契約時間",
      callOut: "時間外対応の予約", setupBasis: "設営の根拠",
      onlyStepFree: "唯一の段差なし入口", deliveriesElsewhere: "配送は別経路",
      promised: "常時開放の公表", lockedRule: "原則施錠",
      keyHolder: "鍵の保持者", namedHolder: "記名された保持者",
      guidesHoldKeys: "案内係が鍵を保持", routeVerified: "経路の実地確認",
    },
    legStatus: {
      documented: "✓ 記録あり", negated: "✗ 予約なし", assumed: "— 前提のみ",
      missing: "? 記録なし", absent: "✗ なし",
    },
    nextLabel: "次の一手",
    nextByState: {
      closed: "対応は不要です。修正後の出典を記録として残してください。",
      pending_close: "Rovo Chat でクローズを確認してください。自動では閉じません。",
      needs_recheck: "修正後の出典を新たにレビューし、この指摘を再照合してください。",
    },
    nextConfirmed: "どちらの出典を変えるか決め、Rovo Chat で対応課題を承認してください。",
    nextGap: "不足している手配を予約・記録するか、前提に依存しない計画へ変更してください。",
    nextNeedsHuman: (leg) => leg
      ? `不足している根拠（${leg}）を出典文書に補い、レビューを再実行してください。`
      : "不足している根拠を出典文書に補い、レビューを再実行してください。",
    nextUnknown: "抽出が薄く確定できません。レビューを再実行するか、範囲を絞ってください。",
    nextPending: "エージェントにレビューの完了を依頼するか、そのままお待ちください。このボードは一度自動更新します。",
    nextIncomplete: (what) => what
      ? `${what} を補うか修正し、レビューを再実行してください。`
      : "不足している文書を補うか、レビューを再試行してください。",
    nextNoFindings: "次に雨天代替案の範囲も試してください。別の形の問題を同じ方法で照合します。",
    nextEmpty: "Rovo Chat でデモレビューのプロンプトを送ってください。最初の指摘まで約2分です。",
    nextEmptyPath: "ボードの場所：Jira または Confluence 上部バー → Apps → Promise to Place。実行結果は実行した製品側に残ります。",
    retry: "再試行",
    refresh: "再読み込み",
    unknownGateTick: "20% の基準",
    coverageTicks: (read, attempted) => `文書 ${read}/${attempted} 件`,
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

// ---------- one-second figures + evidence relations (UX spec 2026-12-13) ----------
// B: feasible-window axis + leg ledger. C: promise/rule facing bars.
// Facing evidence pair. All pure-frontend over the existing windows /
// evidence / missing contract; no core change. Red stays confirmed-only.
const FIG_AMBER = "#855a14";
const FIG_RED = "#b33a1f";
const FIG_SLATE = "#5b6470";
const FIG_INK = "#1c1b18";
const FIG_BAR = "#857a63";
const FIG_SANS = "font-family:-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const FIG_MONO = "font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace";

function dedupeEvidence(f) {
  const seen = new Set();
  return (f.evidence || []).filter((e) => {
    const key = `${e.quote || ""}|${e.docTitle || ""}|${e.docVersion || ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const ROLE_KEYS = {
  audience_overlap: ["promise", "staffUse", "rule"],
  booked_space_conflict: ["use", "booking", "move"],
  dependency_evidence_gap: ["setup", "booking", "service", "callOut", "assumption", "decision"],
  dependency_chain_incomplete: ["setup", "booking", "service", "callOut", "assumption", "decision"],
  access_promise_conflict: ["promise", "rule", "onlyAccess", "deliveriesElsewhere"],
  access_promise_chain_incomplete: ["promise", "rule", "onlyAccess", "deliveriesElsewhere"],
  access_operability_gap: ["keyHolder", "namedHolder", "keyRole", "verification"],
  access_operability_chain_incomplete: ["keyHolder", "namedHolder", "keyRole", "verification"],
};
function roleLabel(f, i) {
  const key = (ROLE_KEYS[f.kind] || [])[i] || "evidence";
  return tMap("roles", key);
}
// Facing pair indices [left, right]; right is the deciding sentence.
const FACING_PAIRS = {
  audience_overlap: [0, 2],
  booked_space_conflict: [0, 1],
  access_promise_conflict: [0, 1],
  access_promise_chain_incomplete: [0, 1],
};

function evidenceQuoteHtml(f, e, i, extraClass) {
  return `<blockquote class="${extraClass || ""}">` +
    `<div class="evidence-role">${esc(roleLabel(f, i))}</div>` +
    `<div class="quote">“${esc(String(e.quote || "").replace(/\s+/g, " ").trim())}”</div>` +
    `<div class="source">${esc(e.docTitle || t("unknownDocument"))}${e.docVersion ? ` · ${esc(e.docVersion)}` : ""}</div></blockquote>`;
}

function evidenceHtml(f) {
  const evidence = dedupeEvidence(f);
  if (!evidence.length) return "";
  const group = groupOf(f);
  const pair = FACING_PAIRS[f.kind];
  let inner = "";
  if (pair && evidence[pair[0]] && evidence[pair[1]]) {
    const used = new Set(pair);
    inner += `<div class="facing-pair ${group}">` +
      `<div class="facing-side">${evidenceQuoteHtml(f, evidence[pair[0]], pair[0], "facing-left")}</div>` +
      `<div class="facing-vs" aria-hidden="true">${esc(t("versus"))}</div>` +
      `<div class="facing-side">${evidenceQuoteHtml(f, evidence[pair[1]], pair[1], "facing-right fatal")}</div></div>`;
    const rest = evidence.map((e, i) => [e, i]).filter(([, i]) => !used.has(i));
    if (rest.length) {
      const roles = rest.map(([, i]) => roleLabel(f, i)).join(", ");
      inner += `<details class="evidence-more"><summary>${esc(t("moreQuotes", rest.length, roles))}</summary>` +
        rest.map(([e, i]) => evidenceQuoteHtml(f, e, i)).join("") + `</details>`;
    }
  } else {
    inner = evidence.map((e, i) => evidenceQuoteHtml(f, e, i)).join("");
  }
  return `<div class="evidence sub-block"><p class="sub-label"><span>${esc(t("evidence"))}</span></p>${inner}</div>`;
}

function legCell(labelKey, status) {
  return `<div class="leg-cell leg-${status}"><span class="leg-label">${esc(tMap("legs", labelKey))}</span>` +
    `<span class="leg-status">${esc(tMap("legStatus", status))}</span></div>`;
}
function legLedgerHtml(cells) {
  if (!cells.length) return "";
  return `<div class="leg-ledger" role="list">${cells.join("")}</div>`;
}
function missingHas(f, re) {
  return (f.missing || []).some((m) => re.test(String(m)));
}
function evidenceHas(f, re) {
  return dedupeEvidence(f).some((e) => re.test(String(e.quote || "")));
}

function dependencyLegsHtml(f) {
  const w = f.windows || {};
  const callOutMissing = missingHas(f, /call-out/i);
  const callOutNegated = !callOutMissing &&
    (f.kind === "dependency_evidence_gap" ||
     evidenceHas(f, /outside those hours|not currently booked|separate arrangement/i));
  const basisMissing = missingHas(f, /basis/i);
  return legLedgerHtml([
    legCell("decision", w.decisionBy ? "documented" : "missing"),
    legCell("roomBooked", w.roomBooked ? "documented" : "missing"),
    legCell("technician", w.serviceWindow ? "documented" : "missing"),
    legCell("callOut", callOutNegated ? "negated" : "missing"),
    legCell("setupBasis", basisMissing ? "missing" : "assumed"),
  ]);
}

function accessLegsHtml(f) {
  const evidence = dedupeEvidence(f);
  if (f.kind === "access_operability_gap" || f.kind === "access_operability_chain_incomplete") {
    const namedAbsent = evidenceHas(f, /name a key holder|record the named person/i) ||
      f.kind === "access_operability_gap";
    const guidesNoKeys = evidenceHas(f, /does not cover[^.]*keys|no key role|key holding is/i) ||
      f.kind === "access_operability_gap";
    return legLedgerHtml([
      legCell("keyHolder", evidence.length ? "documented" : "missing"),
      legCell("namedHolder", namedAbsent ? "absent" : "missing"),
      legCell("guidesHoldKeys", guidesNoKeys ? "absent" : "missing"),
      legCell("routeVerified", "missing"),
    ]);
  }
  return legLedgerHtml([
    legCell("onlyStepFree", evidence[2] ? "documented" : "missing"),
    legCell("deliveriesElsewhere", evidence[3] ? "documented" : "missing"),
    legCell("promised", evidence[0] ? "documented" : "missing"),
    legCell("lockedRule", evidence[1] ? "documented" : "missing"),
  ]);
}

// B figure: room booking and technician window on one axis; the empty
// intersection is the conclusion. Amber only — never red (evidence gap).
function dependencyFigureHtml(f) {
  const w = f.windows || {};
  const room = parseWindow(w.roomBooked);
  const service = parseWindow(w.serviceWindow);
  const deadline = parseWindow(w.setupDeadline);
  if (!room || room.kind !== "interval" || !service || service.kind !== "interval" ||
      !deadline || deadline.kind !== "point") return "";
  const lo = Math.max(0, Math.min(room.start, service.start) - 30);
  const hi = Math.min(24 * 60, Math.max(room.end, deadline.at) + 30);
  const X0 = 174, X1 = 500;
  const x = (min) => +(X0 + ((min - lo) / (hi - lo)) * (X1 - X0)).toFixed(1);
  const pid = `hatch-${String(f.findingId || "b").replace(/[^a-z0-9]/gi, "")}`;
  const rows = [
    { label: tMap("windows", "roomBooked"), value: w.roomBooked, iv: room },
    { label: tMap("windows", "serviceWindow"), value: w.serviceWindow, iv: service },
  ];
  let svg = `<defs><pattern id="${pid}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
    `<rect width="5" height="5" fill="none"/><line x1="0" y1="0" x2="0" y2="5" stroke="${FIG_AMBER}" stroke-width="1"/></pattern></defs>`;
  rows.forEach((r, i) => {
    const cy = 24 + i * 36;
    svg += `<text x="158" y="${cy + 4}" text-anchor="end" font-size="12" letter-spacing="1.2" fill="#57534a" style="${FIG_SANS};text-transform:uppercase">${esc(r.label)}</text>`;
    svg += `<line x1="${X0}" y1="${cy}" x2="${X1}" y2="${cy}" stroke="#e4ded2"/>`;
    svg += `<rect x="${x(r.iv.start)}" y="${cy - 4.5}" width="${Math.max(2, x(r.iv.end) - x(r.iv.start))}" height="9" fill="${FIG_BAR}"/>`;
    svg += `<text x="512" y="${cy + 4}" font-size="12" fill="#57534a" style="${FIG_MONO}">${esc(r.value)}</text>`;
  });
  // Deadline row: vertical line + diamond.
  const dy = 24 + 2 * 36, dx = x(deadline.at);
  svg += `<text x="158" y="${dy + 4}" text-anchor="end" font-size="12" letter-spacing="1.2" fill="#57534a" style="${FIG_SANS};text-transform:uppercase">${esc(tMap("windows", "setupDeadline"))}</text>`;
  svg += `<line x1="${X0}" y1="${dy}" x2="${X1}" y2="${dy}" stroke="#e4ded2"/>`;
  svg += `<line x1="${dx}" y1="12" x2="${dx}" y2="${dy + 10}" stroke="${FIG_INK}" stroke-width="1" stroke-dasharray="3 3"/>`;
  svg += `<rect x="${dx - 3.5}" y="${dy - 14.5}" width="7" height="7" fill="${FIG_INK}" transform="rotate(45 ${dx} ${dy - 11})"/>`;
  svg += `<text x="512" y="${dy + 4}" font-size="12" fill="#57534a" style="${FIG_MONO}">${esc(w.setupDeadline)}</text>`;
  // The empty feasible window: from service end to the deadline the room
  // is booked and the technician is gone; hatched, unfilled, labelled.
  const boxX1 = x(Math.min(service.end, deadline.at));
  const boxX2 = x(deadline.at);
  const boxY = dy + 24;
  if (boxX2 > boxX1 + 8) {
    svg += `<rect x="${boxX1}" y="${boxY}" width="${boxX2 - boxX1}" height="18" fill="url(#${pid})" stroke="${FIG_AMBER}"/>`;
  }
  svg += `<text x="${Math.max(X0 + 4, boxX1)}" y="${boxY + 36}" font-size="13" font-weight="600" fill="${FIG_AMBER}" style="${FIG_SANS}">${esc(t("feasibleWindow"))}</text>`;
  const axisY = boxY + 52;
  for (let tt = Math.ceil(lo / 60) * 60; tt <= hi; tt += 60) {
    svg += `<line x1="${x(tt)}" y1="${axisY}" x2="${x(tt)}" y2="${axisY + 5}" stroke="#c9c0ae"/>`;
    if (tt > lo + 20 && tt < hi - 20) {
      svg += `<text x="${x(tt)}" y="${axisY + 19}" text-anchor="middle" font-size="11" fill="#6f695d" style="${FIG_MONO}">${fmtMin(tt)}</text>`;
    }
  }
  svg += `<text x="${X0}" y="${axisY + 19}" font-size="11" fill="#6f695d" style="${FIG_MONO}">${fmtMin(lo)}</text>`;
  svg += `<text x="${X1}" y="${axisY + 19}" text-anchor="end" font-size="11" fill="#6f695d" style="${FIG_MONO}">${fmtMin(hi)}</text>`;
  const H = axisY + 26;
  const aria = `${tMap("windows", "roomBooked")} ${w.roomBooked}; ${tMap("windows", "serviceWindow")} ${w.serviceWindow}; ` +
    `${tMap("windows", "setupDeadline")} ${w.setupDeadline}; ${t("feasibleWindow")}`;
  return `<div class="sub-block figure-block"><p class="sub-label"><span>${esc(t("timeline"))}</span></p>` +
    `<div class="figure-wrap"><svg class="figure-svg" viewBox="0 0 640 ${H}" width="100%" role="img" aria-label="${esc(aria)}">${svg}</svg></div>` +
    dependencyLegsHtml(f) + `</div>`;
}

// C figure: promise bar vs locked rule bar, facing across the full width.
// Red bracket only when confirmed; slate when the chain is incomplete.
function accessFigureHtml(f) {
  const w = f.windows || {};
  const promised = w.promised || "open throughout";
  const rule = w.rule || "locked except during scheduled deliveries";
  const confirmed = f.type === "confirmed_conflict";
  const sem = confirmed ? FIG_RED : FIG_SLATE;
  const pid = `lock-${String(f.findingId || "c").replace(/[^a-z0-9]/gi, "")}`;
  const X0 = 174, X1 = 500, W = X1 - X0;
  const gapX = X0 + W * 0.62, gapW = 26;
  let svg = `<defs><pattern id="${pid}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
    `<rect width="5" height="5" fill="none"/><line x1="0" y1="0" x2="0" y2="5" stroke="${FIG_INK}" stroke-width="1"/></pattern></defs>`;
  // Promised: hollow, unbroken.
  svg += `<text x="158" y="28" text-anchor="end" font-size="12" letter-spacing="1.2" fill="#57534a" style="${FIG_SANS};text-transform:uppercase">${esc(tMap("windows", "promised"))}</text>`;
  svg += `<rect x="${X0}" y="17" width="${W}" height="14" fill="none" stroke="${FIG_INK}" stroke-width="1.5"/>`;
  svg += `<text x="512" y="28" font-size="12" fill="#57534a" style="${FIG_MONO}">${esc(promised)}</text>`;
  // Rule: hatched (locked), one narrow deliveries gap.
  svg += `<text x="158" y="64" text-anchor="end" font-size="12" letter-spacing="1.2" fill="#57534a" style="${FIG_SANS};text-transform:uppercase">${esc(tMap("windows", "rule"))}</text>`;
  svg += `<rect x="${X0}" y="53" width="${gapX - X0}" height="14" fill="url(#${pid})" stroke="${FIG_INK}"/>`;
  svg += `<rect x="${gapX + gapW}" y="53" width="${X1 - gapX - gapW}" height="14" fill="url(#${pid})" stroke="${FIG_INK}"/>`;
  svg += `<text x="${gapX + gapW / 2}" y="82" text-anchor="middle" font-size="11" fill="#57534a" style="${FIG_SANS}">${esc(t("deliveriesOnly"))}</text>`;
  svg += `<text x="512" y="64" font-size="12" fill="#57534a" style="${FIG_MONO}">${esc(rule)}</text>`;
  // Bracket across the full width: the collision itself.
  const by = 96;
  svg += `<path d="M ${X0} ${by} L ${X0} ${by + 7} L ${X1} ${by + 7} L ${X1} ${by}" fill="none" stroke="${sem}" stroke-width="1.5"/>`;
  svg += `<text x="${(X0 + X1) / 2}" y="${by + 26}" text-anchor="middle" font-size="13" font-weight="600" fill="${sem}" style="${FIG_SANS}">${esc(f.overlap || promised)}</text>`;
  const aria = `${tMap("windows", "promised")}: ${promised}; ${tMap("windows", "rule")}: ${rule}; ${f.overlap || ""}`;
  return `<div class="sub-block figure-block"><p class="sub-label"><span>${esc(t("timeline"))}</span></p>` +
    `<div class="figure-wrap"><svg class="figure-svg" viewBox="0 0 640 132" width="100%" role="img" aria-label="${esc(aria)}">${svg}</svg></div>` +
    accessLegsHtml(f) + `</div>`;
}

function figureHtml(f) {
  if (f.kind === "dependency_evidence_gap") {
    return dependencyFigureHtml(f) || timelineHtml(f);
  }
  if (f.kind === "dependency_chain_incomplete") {
    return (timelineHtml(f) || "") +
      `<div class="sub-block figure-block">${dependencyLegsHtml(f)}</div>`;
  }
  if (f.kind === "access_promise_conflict" || f.kind === "access_promise_chain_incomplete") {
    return accessFigureHtml(f);
  }
  if (f.kind === "access_operability_gap" || f.kind === "access_operability_chain_incomplete") {
    return `<div class="sub-block figure-block">${accessLegsHtml(f)}</div>`;
  }
  return timelineHtml(f);
}

function nextStepHtml(f) {
  const state = f.closureState || "open";
  let text = null;
  if (state !== "open" && STRINGS[lang].nextByState[state]) {
    text = STRINGS[lang].nextByState[state];
  } else if (f.type === "confirmed_conflict") text = t("nextConfirmed");
  else if (f.type === "evidence_gap") text = t("nextGap");
  else if (f.type === "unconfirmed_overlap" || f.type === "unknown") text = t("nextUnknown");
  else text = t("nextNeedsHuman", (f.missing || [])[0] || "");
  return `<p class="next-step"><span class="next-label">${esc(t("nextLabel"))}</span>${esc(text)}</p>`;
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
      if (r.label === tMap("windows", "public")) {
        svg += `<text x="${px}" y="${cy - 20}" text-anchor="middle" font-size="11" fill="#57534a" style="${mono}">doors ${fmtMin(r.parsed.at)}</text>`;
      }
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
    svg += `<text x="${mid}" y="${by + 26}" text-anchor="middle" font-size="13" font-weight="600" fill="${sem}" style="${mono}">${esc(finding.overlap)}</text>`;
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
      ${f.detail ? `<p class="detail">${esc(f.detail)}</p>` : ""}
      ${figureHtml(f)}
      ${downgradeHtml(f)}
      ${missing}
      ${nextStepHtml(f)}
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

// Denominator ticks: one block per attempted document — solid = read
// with claims, hollow = read with none, amber hatch = failed read.
// Unknown share is a footnote bar with the 20% gate tick, never a score.
function coverageTicksHtml(run) {
  const cov = run.coverage || {};
  const docs = cov.documents || [];
  const failed = cov.failedDocuments ?? (run.failures || []).length;
  const attempted = cov.totalDocumentsAttempted ?? (docs.length + failed);
  if (!attempted) return "";
  let blocks = "";
  if (docs.length) {
    blocks = docs.map((d) =>
      `<span class="tick ${d.claims > 0 ? "tick-read" : "tick-empty"}" title="${esc(d.title || d.docId || "")}"></span>`).join("");
  } else {
    const ingested = cov.ingestedDocuments ?? Math.max(0, attempted - failed);
    blocks = Array.from({ length: ingested }, () => `<span class="tick tick-read"></span>`).join("");
  }
  blocks += Array.from({ length: failed }, () => `<span class="tick tick-failed"></span>`).join("");
  const share = Math.max(0, Math.min(1, cov.unknownShare || 0));
  const pct = Math.round(share * 100);
  const gate = cov.unknownGateFired ? " gate-fired" : "";
  return `<div class="coverage-ticks${gate}" role="img" aria-label="${esc(t("coverageTicks", cov.ingestedDocuments ?? docs.length, attempted))}">` +
    `<span class="tick-row">${blocks}</span>` +
    `<span class="tick-caption">${esc(t("coverageTicks", cov.ingestedDocuments ?? docs.length, attempted))}` +
    ` · ${cov.totalClaims ?? 0} claims · ${pct}% unknown</span>` +
    `<span class="unknown-bar" title="${esc(t("unknownGateTick"))}"><span class="unknown-fill" style="width:${Math.round(share * 100)}%"></span><span class="unknown-gate"></span></span></div>`;
}

function incompleteWhat(run) {
  const cov = run.coverage || {};
  const names = [
    ...(run.failures || []).map((x) => x.detail || `${x.kind} ${x.ref}`),
    ...(cov.documentsWithNoClaims || []).map((d) => d.title || d.docId),
  ].filter(Boolean);
  return names.length ? names.join("; ") : "";
}

function verdictStrip(run) {
  if (!run.coverageStatus) {
    return `<section class="verdict"><p class="section-label"><span>${esc(t("verdictLabel"))}</span></p>` +
      `<p class="verdict-headline"><span class="dot pending"></span>${esc(t("verdictPending"))}</p>` +
      `<p class="lede-line">${esc(t("ledePendingLine"))}</p>` +
      `<p class="next-step"><span class="next-label">${esc(t("nextLabel"))}</span>${esc(t("nextPending"))}</p>` +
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
    `${esc(complete ? t("complete") : t("incomplete"))} · ${esc(line)}</p>${coverageTicksHtml(run)}` +
    (!complete && reasons.length
      ? `<ul class="lede-reasons">${reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : "") +
    (!complete ? `<p class="next-step"><span class="next-label">${esc(t("nextLabel"))}</span>${esc(t("nextIncomplete", incompleteWhat(run)))}</p>` : "") +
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
  const cov = run.coverage || {};
  const complete = run.coverageStatus === "complete";
  const frac = t("coverageTicks", cov.ingestedDocuments ?? (cov.documents || []).length,
    cov.totalDocumentsAttempted ?? (cov.documents || []).length);
  return `<div class="rail-coverage"><p class="rail-head"><span>${esc(t("coverage"))}</span></p>` +
    `<div class="cov-status"><span class="dot ${complete ? "complete" : "incomplete"}"></span>${esc(frac)}</div></div>`;
}

function runHtml(run) {
  let body = verdictStrip(run) + coverageBlock(run);
  if (!run.findings.length && run.coverageStatus) {
    body += run.coverageStatus === "complete"
      ? `<p class="no-findings">${esc(t("noFindingsComplete"))}</p>` +
        `<p class="next-step"><span class="next-label">${esc(t("nextLabel"))}</span>${esc(t("nextNoFindings"))}</p>`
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
    `<p class="next-step"><span class="next-label">${esc(t("nextLabel"))}</span>${esc(t("nextEmpty"))}</p>` +
    `<p class="empty-path">${esc(t("nextEmptyPath"))}</p>` +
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
      `<p>${esc(loadError)}</p>` +
      `<p class="next-step"><span class="next-label">${esc(t("nextLabel"))}</span>` +
      `<button class="text-action" data-action="refresh">${esc(t("retry"))}</button></p></div></div>`
    : `<div class="main">` +
      (selected ? runHtml(selected) : emptyStateHtml()) +
      `<p class="footer-note">${esc(t("footer"))}</p></div>`;
  app.innerHTML = `<div class="shell">${railHtml(runs, selected)}${main}</div>`;
  app.querySelectorAll(".run-entry").forEach((entry) => {
    entry.addEventListener("click", () => { selectedRunId = entry.dataset.run; render(); });
  });
  app.querySelectorAll("[data-action='refresh']").forEach((btn) => {
    btn.addEventListener("click", () => loadDashboard());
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

const polledPending = new Set();
function loadDashboard() {
  return invoke("getDashboard")
    .then((data) => {
      dashboard = data; loadError = null; render();
      const runs = (data && data.runs) || [];
      const pending = runs.find((r) => !r.coverageStatus);
      if (pending && !polledPending.has(pending.runId)) {
        polledPending.add(pending.runId);
        setTimeout(loadDashboard, 15000);
      }
    })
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
