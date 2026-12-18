// Promise to Place — read-only evidence board.
//
// Renders the invoking user's own review runs: verdict first, then
// findings grouped by type, each with its verbatim evidence and
// closure state. No scores, no safe/compliant language — the board
// shows what the documents say and where they disagree; humans
// decide the fix. Layout: left rail (title, numbered run list,
// coverage summary) + editorial main column; at <=920px the rail
// becomes a top bar. Colour is semantic only (see styles.css):
// vermillion = confirmed conflict, amber = evidence gap /
// incomplete, slate = needs human judgement, green = the complete
// dot and nothing else. UI chrome is localized (EN / 日本語);
// server finding text and verbatim quotes stay exactly as returned.
//
// Structure:
//   1. Strings / i18n        4. Domain classification
//   2. Format helpers        5. Components (verdict, coverage,
//   3. SVG text measure/wrap    figures, evidence, empty, rail)
//   6. State, render, bootstrap (DOM-guarded; pure helpers and
//      render functions above are importable under node for tests)
//
// Data contract (unchanged): dashboard payload { runs: [...] };
// each run carries runId, label, lastCheckedAt, coverageStatus,
// findings[], coverage{}, failures[]. Finding/coverage fields are
// consumed exactly as before this refactor.

// ------------------------------------------------------------------
// 1. Strings / i18n — every key exists in both languages (tested).
// ------------------------------------------------------------------
const STRINGS = {
  en: {
    eyebrow: "Consistency review",
    tagline: "Where the documents disagree, with the quotes to prove it.",
    runs: "Review runs",
    notCheckedYet: "Not checked yet",
    coverage: "Coverage",
    complete: "Complete",
    incomplete: "Incomplete",
    ledePendingLine: "Ask the agent to finish ingesting the documents and run the checks, then reload this page.",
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
    doors: "Doors",
    evidence: "Evidence — verbatim from the sources",
    missing: "Missing evidence",
    remediation: (key) => `Remediation ${key}`,
    unknownDocument: "Unknown document",
    openSource: "Open source document",
    noFindingsComplete: "No contradiction of the kinds this engine checks was found in the named documents. That is not a statement that the plan is correct.",
    noFindingsIncomplete: "No finding is reported, but this review is incomplete.",
    emptyLabel: "Evidence board",
    emptyTitle: "Tasks green does not mean the plan holds.",
    emptyIntro: "This board shows the evidence behind each consistency review you run with the Promise to Place agent. To see it in action:",
    emptySteps: [
      "First create one Confluence space and one Jira project (any keys) — seeding needs both, and the agent will ask you to confirm the two keys.",
      "Open <strong>Rovo Chat from Confluence</strong>, choose <strong>Promise to Place</strong>, and send the prompt above. It seeds the demo, then runs <strong>Scene A</strong> by default (5 pages + the HL-101 issue).",
      "Confirm the native review cards as they appear (about six on the seed + Scene A path), then come back here and refresh.",
    ],
    emptyProductNoteLabel: "Ran it in the other product?",
    emptyProductNote: "Runs are stored per product and per user. An empty board usually means no review has been run yet from this product under your account — not that data was lost. A review run from Confluence appears on the Confluence board for the user who ran it; a review run from Jira appears only on the Jira board. To run the first review, open Rovo Chat from Confluence and send the prompt above.",
    emptyNote: "Every task can be done and the plan can still not hold together. This board is where the disagreements between documents are laid out with their evidence.",
    verdictLabel: "Verdict",
    verdictParts: {
      confirmed_conflict: (n) => `${n} confirmed ${n === 1 ? "conflict" : "conflicts"}`,
      evidence_gap: (n) => `${n} evidence ${n === 1 ? "gap" : "gaps"}`,
      needs_human: (n) => `${n} ${n === 1 ? "needs" : "need"} human judgement`,
      unknown: (n) => `${n} unknown`,
    },
    incompletePrefix: "Incomplete — ",
    verdictMore: (n) => `+${n} more below`,
    verdictNone: "No confirmed conflict reported",
    verdictPending: "Review not checked yet",
    documentsRead: "Documents read",
    docClaims: (n) => `${n} ${n === 1 ? "claim" : "claims"}`,
    downgradeLabel: "Downgraded",
    downgradeUnknownGate: "Downgraded from a confirmed conflict: too many extracted items could not be classified from their quotes (unknown share above threshold), so this overlap is reported as unconfirmed.",
    downgradeEntityNotInQuote: "Capped at needs-human judgement: the entity name does not appear in every evidence quote, so entity identity is not proven and no confirmed conflict or evidence gap is claimed.",
    downgradeModality: "Capped at needs-human judgement: modality or counter-evidence markers condition the evidence, so no confirmed conflict or evidence gap is claimed.",
    downgradeGenericEntity: "Capped at needs-human judgement: the entity is a generic noun, not a proved identity — a common word appearing in every quote does not prove the documents name the same place or service.",
    refresh: "Refresh",
    retry: "Retry",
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
    nextEmpty: "Send the demo prompt above in Rovo Chat from Confluence; it asks for your space and project keys first.",
    nextEmptyPath: "Board path: Jira or Confluence top bar → Apps → Promise to Place. Runs stay in the product they were run from.",
    unknownGateTick: "20% gate",
    coverageTicks: (read, attempted) => `${read}/${attempted} documents`,
    tickCaption: (read, attempted, claims, pct) =>
      `${read}/${attempted} documents · ${claims} claims · ${pct}% unknown`,
    figureMissing: (what) => `Figure not drawn — the finding does not carry ${what}. The verbatim evidence below is the record; no scenario wording is substituted for missing data.`,
    missingPromisedRule: "both a promised window and a rule window",
    missingDependencyWindows: "a room booking, a service window and a setup deadline",
    documentsReadCount: (n) => `Documents read (${n}) — coverage denominator`,
    demoPromptLangNote: "The demo documents are in English, so this prompt is in English in both interface languages.",
    errorHint: "Check that the app is installed in this product, then retry. If you ran the review in the other product or under another account, this board will be empty by design — runs are stored per product and per user.",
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
    ledePendingLine: "エージェントに文書の取り込みと照合の実行を依頼し、このページを再読み込みしてください。",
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
    doors: "開場",
    evidence: "原文の証拠 — 出典文書からの逐語引用",
    missing: "不足している根拠",
    remediation: (key) => `対応課題 ${key}`,
    unknownDocument: "不明な文書",
    openSource: "出典文書を開く",
    noFindingsComplete: "指定された文書の中で、このエンジンが照合する種類の矛盾は見つかりませんでした。計画が正しいことを示すものではありません。",
    noFindingsIncomplete: "指摘事項はありませんが、このレビューは照合未完了です。",
    emptyLabel: "証拠ボード",
    emptyTitle: "タスクが全部グリーンでも、計画が成り立つとは限りません。",
    emptyIntro: "このボードには、Promise to Place エージェントで実行した整合性レビューの証拠が表示されます。試す手順は次のとおりです。",
    emptySteps: [
      "まず Confluence スペースと Jira プロジェクトを1つずつ作成してください（キーは任意）。投入には両方が必要で、エージェントが2つのキーの確認を求めます。",
      "<strong>Confluence から Rovo Chat</strong> を開き、<strong>Promise to Place</strong> を選んで、上のプロンプトを送信します。デモを投入し、既定で <strong>Scene A</strong>（ページ5件＋HL-101 課題）を実行します。",
      "表示される確認カードを承認し（投入＋Scene A では約6枚）、このページに戻って再読み込みしてください。",
    ],
    emptyProductNoteLabel: "もう一方の製品で実行しましたか？",
    emptyProductNote: "レビュー実行は製品ごと・ユーザーごとに保存されます。ボードが空の場合、通常はこの製品であなたのアカウントからまだレビューを実行していないという意味で、データが失われたわけではありません。Confluence から実行したレビューは、実行したユーザーの Confluence ボードに表示され、Jira から実行したレビューは Jira ボードにのみ表示されます。最初のレビューは、Confluence から Rovo Chat を開き、上のプロンプトを送信してください。",
    emptyNote: "すべてのタスクが完了していても、計画全体が成り立つとは限りません。このボードでは、文書同士の食い違いを証拠とともに並べます。",
    verdictLabel: "判定",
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
    documentsRead: "読み取った文書",
    docClaims: (n) => `主張 ${n} 件`,
    downgradeLabel: "格下げ",
    downgradeUnknownGate: "確認済みの矛盾から格下げされています。引用から分類できない項目が多すぎる（分類不明の割合が閾値超過）ため、この重なりは未確認として報告されます。",
    downgradeEntityNotInQuote: "人の判断が必要な項目として扱われています。対象名がすべての証拠引用に現れていないため、同一対象であることが証明されず、確認済みの矛盾や根拠の欠落とは主張されません。",
    downgradeModality: "人の判断が必要な項目として扱われています。証拠に条件・例外を示す表現があるため、確認済みの矛盾や根拠の欠落とは主張されません。",
    downgradeGenericEntity: "人の判断が必要な項目として扱われています。対象名が一般名詞であり、同一の場所・サービスを指すことが証明されていません。すべての引用に現れる一般的な語だけでは、文書同士が同じ対象を指すとは言えません。",
    refresh: "再読み込み",
    retry: "再試行",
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
    nextEmpty: "Confluence から Rovo Chat を開き、上のデモ用プロンプトを送信してください。まずスペースとプロジェクトのキーを尋ねます。",
    nextEmptyPath: "ボードの場所：Jira または Confluence 上部バー → Apps → Promise to Place。実行結果は実行した製品側に残ります。",
    unknownGateTick: "20% の基準",
    coverageTicks: (read, attempted) => `文書 ${read}/${attempted} 件`,
    tickCaption: (read, attempted, claims, pct) =>
      `文書 ${read}/${attempted} 件 · 主張 ${claims} 件 · 分類不明 ${pct}%`,
    figureMissing: (what) => `図は描画されていません — この指摘には${what}が含まれていません。下の原文の証拠が記録であり、不足したデータをシナリオの文言で置き換えることはありません。`,
    missingPromisedRule: "公表内容と規則の両方の時間帯",
    missingDependencyWindows: "会場予約・契約時間帯・設営期限",
    documentsReadCount: (n) => `読み取った文書（${n} 件）— 照合範囲の分母`,
    demoPromptLangNote: "デモ文書は英語のため、このプロンプトはどちらの表示言語でも英語です。",
    errorHint: "この製品にアプリがインストールされているか確認し、再試行してください。もう一方の製品、または別のアカウントで実行した場合、このボードは仕様上空になります。実行結果は製品ごと・ユーザーごとに保存されます。",
    footer: "読み取り専用です。指摘事項は、修正後の出典を新たにレビューして矛盾が再現しなくなり、人が確認した場合にのみクローズします。課題が完了になっても、それだけでクローズすることはありません。",
    errorTitle: "レビュー実行を読み取れませんでした。",
  },
};

// One exact, copyable prompt for the empty state: seed + review in a
// single ask, so a first-time judge does not have to compose it.
const DEMO_PROMPT =
  "First ask me for the Confluence space key and Jira project key to " +
  "use, and do not seed anything until I confirm both. Then seed the " +
  "Harbor Lights demo data into that space and project, and run " +
  "Scene A only by default (the 5 Scene A pages plus the HL-101 " +
  "issue). Report every finding with its verbatim evidence, and tell " +
  "me when the Confluence evidence board is ready to open.";

function initialLang() {
  if (typeof window === "undefined") return "en";
  try {
    const saved = window.localStorage.getItem("ptp-lang");
    if (saved === "en" || saved === "ja") return saved;
  } catch (e) { /* storage unavailable; fall through */ }
  const nav = typeof navigator !== "undefined" ? navigator.language || "" : "";
  return nav.toLowerCase().startsWith("ja") ? "ja" : "en";
}
let lang = initialLang();
function setLang(next) { if (next === "en" || next === "ja") lang = next; }
function getLang() { return lang; }
function t(key, ...args) {
  const v = STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
  return typeof v === "function" ? v(...args) : v;
}
function tMap(map, key) {
  return (STRINGS[lang][map] || {})[key] || (STRINGS.en[map] || {})[key] || key;
}

// ------------------------------------------------------------------
// 2. Format helpers — pure, node-testable.
// ------------------------------------------------------------------
function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function pad2(n) { return String(n).padStart(2, "0"); }
function fmtMin(min) { return `${pad2(Math.floor(min / 60))}:${pad2(min % 60)}`; }

// Compact run-rail date: "14 Dec 23:28" / "12月14日 23:28", with the
// year only when it is not the current year. Never a raw locale
// string with seconds. `now` is injectable for tests.
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function fmtRunDate(iso, forLang, now) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const ref = now ? new Date(now) : new Date();
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const year = d.getFullYear() !== ref.getFullYear() ? `${d.getFullYear()} ` : "";
  if ((forLang || lang) === "ja") {
    return `${year}${d.getMonth() + 1}月${d.getDate()}日 ${time}`;
  }
  return `${year}${d.getDate()} ${MONTHS_EN[d.getMonth()]} ${time}`;
}

// THE version label — the single source of truth for every version
// shown on the board (coverage document list, evidence sources).
// Server values arrive as: number 3, "3", "v3", "v5.1", "page v2",
// "Version: v3", or null. All render canonically; a doubled "v"
// ("vv3", "vpage v2") is impossible by construction.
function versionLabel(value) {
  if (value == null) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? `v${value}` : "";
  }
  const s = String(value).trim().replace(/^version\s*:\s*/i, "").trim();
  if (!s) return "";
  const page = s.match(/^v*page\s+v*(\d[\w.-]*)$/i);
  if (page) return `page v${page[1]}`;
  const prefixed = s.match(/^v+(\d[\w.-]*)$/i);
  if (prefixed) return `v${prefixed[1]}`;
  if (/^\d[\w.-]*$/.test(s)) return `v${s}`;
  return s; // unrecognised label (e.g. "rev 2"): show as given, never prefix
}

// Parse every HH:MM in a window string ("12:30–13:30", "before 15:30", "13:00").
function parseWindow(value) {
  if (typeof value !== "string") return null;
  const hits = [...value.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)]
    .map((m) => Number(m[1]) * 60 + Number(m[2]));
  if (!hits.length) return null;
  if (hits.length === 1) return { kind: "point", at: hits[0] };
  return { kind: "interval", start: Math.min(...hits), end: Math.max(...hits) };
}

// ------------------------------------------------------------------
// 3. SVG text measure / wrap — the truncation class dies here.
// Every unbounded SVG label goes through svgText(): it is measured
// with a deliberately conservative width estimate, wrapped to its
// column, and shrunk (to a floor) before it is allowed more lines.
// Lines are never dropped and text is never ellipsised, so a label
// cannot clip at any iframe width — the figure grows instead.
// Literal hex only: SVG presentation attributes do not resolve var().
// ------------------------------------------------------------------
const FIG = {
  red: "#b33a1f",      // confirmed conflict only
  amber: "#855a14",    // evidence gap / incomplete
  slate: "#5b6470",    // needs human judgement / unknown
  ink: "#1c1b18",
  ink2: "#57534a",
  ink3: "#6f695d",     // 5.1:1 on paper — small text stays readable
  bar: "#857a63",
  rule: "#e4ded2",
  tick: "#c9c0ae",
};
const GROUP_SEMANTIC = {
  confirmed_conflict: FIG.red,
  evidence_gap: FIG.amber,
  needs_human: FIG.slate,
  unknown: FIG.slate,
};
const SVG_SANS = "font-family:-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,'Hiragino Kaku Gothic ProN','Yu Gothic','Noto Sans JP',sans-serif";
const SVG_MONO = "font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace";

// Conservative advance-width estimate (fractions of font size).
// Overestimates on purpose: wrapping one line early is invisible,
// clipping one character is the bug this replaces.
function charWidth(ch, mono) {
  if (mono) return 0.62;
  const code = ch.codePointAt(0);
  if (code >= 0x1100 && (code <= 0x11ff || code >= 0x2e80)) return 1.02; // CJK / fullwidth
  if (ch === " ") return 0.34;
  if (/[A-Z]/.test(ch)) return 0.7;
  if (/[0-9]/.test(ch)) return 0.6;
  if (/[iljtf.,:;|'!]/.test(ch)) return 0.36;
  if (/[mwMW]/.test(ch)) return 0.92;
  if (/[-–—/()]/.test(ch)) return 0.44;
  return 0.56;
}
function measureText(text, fontSize, opts) {
  const o = opts || {};
  let w = 0;
  for (const ch of String(text)) w += charWidth(ch, o.mono) * fontSize;
  if (o.letterSpacing) w += o.letterSpacing * String(text).length;
  return w * 1.06; // safety factor
}

// Word-wrap to maxWidth; a single over-long word (or spaceless JA
// string) is hard-split by character. Returns every line.
function wrapSvgText(text, maxWidth, fontSize, opts) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines = [];
  let line = "";
  const fits = (s) => measureText(s, fontSize, opts) <= maxWidth;
  const pushLongWord = (word) => {
    let rest = word;
    while (rest && !fits(rest)) {
      let cut = rest.length;
      while (cut > 1 && !fits(rest.slice(0, cut))) cut -= 1;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    return rest;
  };
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (fits(candidate)) { line = candidate; continue; }
    if (line) lines.push(line);
    line = fits(word) ? word : pushLongWord(word);
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

// Render one wrapped SVG text block. opts: x, y (first baseline),
// text, maxWidth, size, fill, anchor, mono, weight, letterSpacing,
// uppercase (applied in JS — SVG text-transform is unreliable),
// maxLines (shrink towards minSize before exceeding it; exceeding
// is allowed, clipping is not). Returns { svg, lines, size, height }
// where height is the block height for caller geometry.
function svgText(opts) {
  const maxWidth = opts.maxWidth || 640;
  const maxLines = opts.maxLines || 3;
  const minSize = opts.minSize || 10;
  const raw = opts.uppercase ? String(opts.text ?? "").toUpperCase() : String(opts.text ?? "");
  let size = opts.size || 12;
  let lines = wrapSvgText(raw, maxWidth, size, opts);
  while (lines.length > maxLines && size > minSize) {
    size -= 0.5;
    lines = wrapSvgText(raw, maxWidth, size, opts);
  }
  const lineHeight = opts.lineHeight || Math.round(size * 1.3);
  const anchor = opts.anchor || "start";
  const tspans = lines.map((ln, i) =>
    `<tspan x="${opts.x}"${i ? ` dy="${lineHeight}"` : ""}>${esc(ln)}</tspan>`).join("");
  const svg = `<text x="${opts.x}" y="${opts.y}" text-anchor="${anchor}" font-size="${size}"` +
    `${opts.weight ? ` font-weight="${opts.weight}"` : ""}` +
    `${opts.letterSpacing ? ` letter-spacing="${opts.letterSpacing}"` : ""}` +
    ` fill="${opts.fill || FIG.ink2}" style="${opts.mono ? SVG_MONO : SVG_SANS}">${tspans}</text>`;
  return { svg, lines, size, height: lines.length * lineHeight, lineHeight };
}
// Height a label block will occupy, without rendering (row sizing).
function svgTextHeight(text, maxWidth, size, opts) {
  return svgText({ ...(opts || {}), x: 0, y: 0, text, maxWidth, size }).height;
}
// Baseline that vertically centres a block of `height` on `cy`.
function centredBaseline(cy, height, size) {
  return +(cy - height / 2 + size * 0.85).toFixed(1);
}

// Shared figure geometry: label column right-aligned to x=158,
// track x 174..500, value column x 512..632 (wrapped, never clipped).
const FIG_X0 = 174, FIG_X1 = 500, FIG_LABEL_X = 158, FIG_VALUE_X = 512;
const FIG_LABEL_W = 150, FIG_VALUE_W = 120;
function figureLabel(text, cy) {
  const ls = lang === "ja" ? 0 : 1.2;
  const h = svgTextHeight(text, FIG_LABEL_W, 12, { letterSpacing: ls, uppercase: lang !== "ja" });
  return svgText({
    x: FIG_LABEL_X, y: centredBaseline(cy, h, 12), text,
    maxWidth: FIG_LABEL_W, size: 12, anchor: "end", fill: FIG.ink2,
    letterSpacing: ls, uppercase: lang !== "ja",
  }).svg;
}
function isNarrowFigure(opts) {
  return opts && typeof opts.narrow === "boolean"
    ? opts.narrow
    : typeof window !== "undefined" && window.innerWidth <= 640;
}
function figureMissingHtml(whatKey, extra) {
  return `<div class="sub-block figure-block"><p class="sub-label"><span>${esc(t("timeline"))}</span></p>` +
    `<p class="figure-missing">${esc(t("figureMissing", t(whatKey)))}</p>${extra || ""}</div>`;
}
function figureValue(text, cy) {
  const h = svgTextHeight(text, FIG_VALUE_W, 12, { mono: true });
  return svgText({
    x: FIG_VALUE_X, y: centredBaseline(cy, h, 12), text,
    maxWidth: FIG_VALUE_W, size: 12, fill: FIG.ink2, mono: true,
  }).svg;
}
function figureRowHeight(label, value) {
  return Math.max(36,
    svgTextHeight(label, FIG_LABEL_W, 12, { letterSpacing: 1.2, uppercase: true }) + 14,
    svgTextHeight(value, FIG_VALUE_W, 12, { mono: true }) + 14);
}
function hatchDefs(pid, colour) {
  return `<defs><pattern id="${pid}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
    `<rect width="5" height="5" fill="none"/><line x1="0" y1="0" x2="0" y2="5" stroke="${colour}" stroke-width="1"/></pattern></defs>`;
}
function patternId(prefix, finding) {
  return `${prefix}-${String((finding && finding.findingId) || "x").replace(/[^a-z0-9]/gi, "")}`;
}
function figureShell(label, viewBoxH, svg, aria, extra) {
  return `<div class="sub-block figure-block"><p class="sub-label"><span>${esc(label)}</span></p>` +
    `<div class="figure-wrap"><svg class="figure-svg figure-svg-wide" viewBox="0 0 640 ${viewBoxH}" width="100%" role="img" aria-label="${esc(aria)}">${svg}</svg></div>` +
    (extra || "") + `</div>`;
}
function narrowFigureShell(label, viewBoxH, svg, aria, extra) {
  return `<div class="sub-block figure-block"><p class="sub-label"><span>${esc(label)}</span></p>` +
    `<div class="figure-wrap"><svg class="figure-svg figure-svg-narrow" viewBox="0 0 320 ${viewBoxH}" width="100%" role="img" aria-label="${esc(aria)}">${svg}</svg></div>` +
    (extra || "") + `</div>`;
}

// ------------------------------------------------------------------
// 4. Domain classification.
// ------------------------------------------------------------------
// Every finding type core emits lands in exactly one group; anything
// unrecognised (including type "unknown" and unconfirmed_overlap)
// falls into the unknown group — a finding is never silently dropped.
function groupOf(finding) {
  if (finding.type === "confirmed_conflict") return "confirmed_conflict";
  if (finding.type === "evidence_gap") return "evidence_gap";
  if (finding.type === "needs_human_judgement" || finding.type === "overlap_needs_rule") {
    return "needs_human";
  }
  return "unknown";
}
function groupCounts(run) {
  const counts = { confirmed_conflict: 0, evidence_gap: 0, needs_human: 0, unknown: 0 };
  for (const f of run.findings || []) counts[groupOf(f)] += 1;
  return counts;
}
function dedupeEvidence(f) {
  const seen = new Set();
  return (f.evidence || []).filter((e) => {
    const key = `${e.quote || ""}|${e.docTitle || ""}|${e.docVersion || ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
// Evidence roles derive only from the finding kind and the evidence
// order core constructs; undetermined roles fall back to "Evidence".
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
  return tMap("roles", (ROLE_KEYS[f.kind] || [])[i] || "evidence");
}
// Facing pair indices [left, right]; right is the deciding sentence.
const FACING_PAIRS = {
  audience_overlap: [0, 2],
  booked_space_conflict: [0, 1],
  access_promise_conflict: [0, 1],
  access_promise_chain_incomplete: [0, 1],
};
// Hierarchy for the non-facing evidence list: the rule / prohibiting
// quote first, then the rest in source order. A quote counts as
// prohibiting by its role or by prohibiting language in the quote
// itself; ranking never invents a role, it only reorders display.
const PROHIBITING_RE = /\b(must not|must never|not permitted|prohibited|locked|only during|except during|never|no [a-z]+ (?:is|are) (?:allowed|permitted))\b/i;
function isProhibiting(f, e, i) {
  const role = (ROLE_KEYS[f.kind] || [])[i];
  return role === "rule" || PROHIBITING_RE.test(String(e.quote || ""));
}
function rankEvidence(f, evidence) {
  return evidence
    .map((e, i) => [e, i])
    .sort((a, b) =>
      (isProhibiting(f, b[0], b[1]) ? 1 : 0) - (isProhibiting(f, a[0], a[1]) ? 1 : 0) ||
      a[1] - b[1]);
}
function missingHas(f, re) {
  return (f.missing || []).some((m) => re.test(String(m)));
}
function evidenceHas(f, re) {
  return dedupeEvidence(f).some((e) => re.test(String(e.quote || "")));
}

// ------------------------------------------------------------------
// 5. Components.
// ------------------------------------------------------------------

// --- Figure A: timeline (audience / booked-space overlaps) --------
// One inline SVG; scales deterministically at any iframe width.
// At narrow widths labels stack above their track instead of
// shrinking into illegibility or scrolling sideways.
function timelineRows(finding) {
  const rows = [];
  for (const [key, value] of Object.entries(finding.windows || {})) {
    const parsed = parseWindow(value);
    if (parsed) rows.push({ key, label: tMap("windows", key), value, parsed });
  }
  return rows;
}
function timelineScale(finding, rows) {
  const overlap = parseWindow(finding.overlap);
  const hasOverlap = !!(overlap && overlap.kind === "interval");
  let lo = Infinity, hi = -Infinity;
  for (const r of rows) {
    const a = r.parsed.kind === "point" ? r.parsed.at : r.parsed.start;
    const b = r.parsed.kind === "point" ? r.parsed.at : r.parsed.end;
    lo = Math.min(lo, a); hi = Math.max(hi, b);
  }
  if (hasOverlap) { lo = Math.min(lo, overlap.start); hi = Math.max(hi, overlap.end); }
  lo = Math.max(0, lo - 30); hi = Math.min(24 * 60, hi + 30);
  if (hi - lo < 60) hi = lo + 60;
  return { overlap, hasOverlap, lo, hi };
}
function barWithOverlap(x, parsed, overlap, hasOverlap, cy, sem) {
  if (parsed.kind === "point") {
    const px = x(parsed.at);
    return `<line x1="${px}" y1="${cy - 9}" x2="${px}" y2="${cy + 9}" stroke="${FIG.ink}" stroke-width="2"/>` +
      `<rect x="${px - 3.5}" y="${cy - 14.5}" width="7" height="7" fill="${FIG.ink}" transform="rotate(45 ${px} ${cy - 11})"/>`;
  }
  const bx = x(parsed.start), bw = Math.max(2, +(x(parsed.end) - bx).toFixed(1));
  let svg = `<rect x="${bx}" y="${cy - 4.5}" width="${bw}" height="9" fill="${FIG.bar}"/>`;
  if (hasOverlap) {
    const os = Math.max(parsed.start, overlap.start);
    const oe = Math.min(parsed.end, overlap.end);
    if (oe > os) {
      const ox = x(os), ow = Math.max(2, +(x(oe) - ox).toFixed(1));
      svg += `<rect x="${ox}" y="${cy - 6}" width="${ow}" height="12" fill="${sem}"/>`;
    }
  }
  return svg;
}
function overlapBracket(x, overlap, top, sem, labelText, valueText, labelX) {
  const ox1 = x(overlap.start), ox2 = x(overlap.end);
  const mid = Math.min(FIG_X1 - 60, Math.max(FIG_X0 + 60, (ox1 + ox2) / 2));
  const value = svgText({
    x: mid, y: top + 26, text: valueText, maxWidth: FIG_X1 - FIG_X0,
    size: 13, weight: 600, anchor: "middle", fill: sem, mono: true,
  });
  let svg = "";
  if (labelText) svg += figureLabel(labelText, top + 7);
  svg += `<path d="M ${ox1} ${top} L ${ox1} ${top + 7} L ${ox2} ${top + 7} L ${ox2} ${top}" fill="none" stroke="${sem}" stroke-width="1"/>`;
  svg += value.svg;
  return { svg, height: 26 + value.height };
}

function timelineHtml(finding, opts) {
  const rows = timelineRows(finding);
  if (!rows.length) return "";
  const { overlap, hasOverlap, lo, hi } = timelineScale(finding, rows);
  const sem = GROUP_SEMANTIC[groupOf(finding)] || FIG.slate;
  const narrow = isNarrowFigure(opts);
  const aria = rows.map((r) => `${r.label} ${r.value}`).join("; ") +
    (hasOverlap ? `; ${t("overlap")} ${finding.overlap}` : "");

  if (narrow) {
    // Label and value stacked above each track; both wrapped.
    const X0 = 8, X1 = 312;
    const x = (min) => +(X0 + ((min - lo) / (hi - lo)) * (X1 - X0)).toFixed(1);
    let svg = "", y = 4;
    for (const r of rows) {
      const label = svgText({
        x: X0, y: y + 12, text: r.label, maxWidth: 170, size: 12,
        letterSpacing: lang === "ja" ? 0 : 1.1, uppercase: lang !== "ja", fill: FIG.ink2,
      });
      const value = svgText({
        x: X1, y: y + 12, text: r.value, maxWidth: 130, size: 12,
        anchor: "end", mono: true, fill: FIG.ink2,
      });
      const headH = Math.max(label.height, value.height);
      const cy = y + headH + 12;
      svg += label.svg + value.svg;
      svg += `<line x1="${X0}" y1="${cy}" x2="${X1}" y2="${cy}" stroke="${FIG.rule}"/>`;
      svg += barWithOverlap(x, r.parsed, overlap, hasOverlap, cy, sem);
      y = cy + 16;
    }
    if (hasOverlap) {
      const bracket = overlapBracket(
        (min) => +(X0 + ((min - lo) / (hi - lo)) * (X1 - X0)).toFixed(1),
        overlap, y + 2, sem, null, `${t("overlap")} ${finding.overlap}`);
      svg += bracket.svg;
      y += bracket.height + 4;
    }
    const axisY = y + 6;
    svg += `<line x1="${X0}" y1="${axisY}" x2="${X1}" y2="${axisY}" stroke="${FIG.rule}"/>`;
    svg += svgText({ x: X0, y: axisY + 18, text: fmtMin(lo), maxWidth: 60, size: 12, mono: true, fill: FIG.ink3 }).svg;
    svg += svgText({ x: X1, y: axisY + 18, text: fmtMin(hi), maxWidth: 60, size: 12, mono: true, anchor: "end", fill: FIG.ink3 }).svg;
    return narrowFigureShell(t("timeline"), axisY + 26, svg, aria);
  }

  const x = (min) => +(FIG_X0 + ((min - lo) / (hi - lo)) * (FIG_X1 - FIG_X0)).toFixed(1);
  let svg = "", y = 6;
  for (const r of rows) {
    const rowH = figureRowHeight(r.label, r.value);
    const cy = y + rowH / 2;
    svg += figureLabel(r.label, cy);
    svg += `<line x1="${FIG_X0}" y1="${cy}" x2="${FIG_X1}" y2="${cy}" stroke="${FIG.rule}"/>`;
    svg += barWithOverlap(x, r.parsed, overlap, hasOverlap, cy, sem);
    if (r.parsed.kind === "point" && r.key === "public") {
      const px = Math.min(FIG_X1 - 44, Math.max(FIG_X0 + 44, x(r.parsed.at)));
      svg += svgText({
        x: px, y: cy - 20, text: `${t("doors")} ${fmtMin(r.parsed.at)}`,
        maxWidth: 120, size: 11, mono: true, anchor: "middle", fill: FIG.ink2,
      }).svg;
    }
    svg += figureValue(r.value, cy);
    y += rowH;
  }
  if (hasOverlap) {
    const bracket = overlapBracket(x, overlap, y + 8, sem, t("overlap"), finding.overlap);
    svg += bracket.svg;
    y += 8 + bracket.height;
  }
  const axisY = y + 10;
  for (let tt = Math.ceil(lo / 30) * 30; tt <= hi; tt += 30) {
    svg += `<line x1="${x(tt)}" y1="${axisY}" x2="${x(tt)}" y2="${axisY + 5}" stroke="${FIG.tick}"/>`;
    if (tt % 60 === 0 && tt > lo + 35 && tt < hi - 35) {
      svg += svgText({ x: x(tt), y: axisY + 19, text: fmtMin(tt), maxWidth: 60, size: 11, mono: true, anchor: "middle", fill: FIG.ink3 }).svg;
    }
  }
  svg += svgText({ x: FIG_X0, y: axisY + 19, text: fmtMin(lo), maxWidth: 60, size: 11, mono: true, fill: FIG.ink3 }).svg;
  svg += svgText({ x: FIG_X1, y: axisY + 19, text: fmtMin(hi), maxWidth: 60, size: 11, mono: true, anchor: "end", fill: FIG.ink3 }).svg;
  return figureShell(t("timeline"), axisY + 26, svg, aria);
}

// --- Leg ledgers (dependency / access chains) ----------------------
function legCell(labelKey, status) {
  return `<div class="leg-cell leg-${status}" role="listitem"><span class="leg-label">${esc(tMap("legs", labelKey))}</span>` +
    `<span class="leg-status">${esc(tMap("legStatus", status))}</span></div>`;
}
function legLedgerHtml(cells) {
  if (!cells.length) return "";
  return `<div class="leg-ledger" role="list">${cells.join("")}</div>`;
}
function dependencyLegsHtml(f) {
  // Only cells the finding's own data supports: a window that is
  // present, or a leg the finding explicitly lists as missing /
  // negates in evidence. No pre-judged cells.
  const w = f.windows || {};
  const cells = [];
  if (w.decisionBy) cells.push(legCell("decision", "documented"));
  if (w.roomBooked) cells.push(legCell("roomBooked", "documented"));
  if (w.serviceWindow) cells.push(legCell("technician", "documented"));
  if (missingHas(f, /call-out/i)) cells.push(legCell("callOut", "missing"));
  else if (evidenceHas(f, /outside those hours|not currently booked|separate arrangement/i)) {
    cells.push(legCell("callOut", "negated"));
  }
  if (missingHas(f, /basis/i)) cells.push(legCell("setupBasis", "missing"));
  return legLedgerHtml(cells);
}
function accessLegsHtml(f) {
  const evidence = dedupeEvidence(f);
  if (f.kind === "access_operability_gap" || f.kind === "access_operability_chain_incomplete") {
    const cells = [];
    if (evidence.length) cells.push(legCell("keyHolder", "documented"));
    if (evidenceHas(f, /name a key holder|record the named person/i) ||
        missingHas(f, /named|key holder/i)) {
      cells.push(legCell("namedHolder", "absent"));
    }
    if (evidenceHas(f, /does not cover[^.]*keys|no key role|key holding is/i) ||
        missingHas(f, /key role|guides/i)) {
      cells.push(legCell("guidesHoldKeys", "absent"));
    }
    // No route-verified cell: nothing in the finding can document it,
    // so showing it as perpetually missing would be pre-judgement.
    return legLedgerHtml(cells);
  }
  const cells = [];
  if (evidence[0]) cells.push(legCell("promised", "documented"));
  if (evidence[1]) cells.push(legCell("lockedRule", "documented"));
  if (evidence[2]) cells.push(legCell("onlyStepFree", "documented"));
  if (evidence[3]) cells.push(legCell("deliveriesElsewhere", "documented"));
  return legLedgerHtml(cells);
}

// --- Figure B: dependency / feasible window ------------------------
// Room booking and technician window on one axis; the empty
// intersection is the conclusion. Amber only — an evidence gap is
// never drawn in confirmed-conflict red.
function dependencyFigureHtml(f, opts) {
  const w = f.windows || {};
  const room = parseWindow(w.roomBooked);
  const service = parseWindow(w.serviceWindow);
  const deadline = parseWindow(w.setupDeadline);
  if (!room || room.kind !== "interval" || !service || service.kind !== "interval" ||
      !deadline || deadline.kind !== "point") {
    return figureMissingHtml("missingDependencyWindows", dependencyLegsHtml(f));
  }
  if (isNarrowFigure(opts)) {
    const loN = Math.max(0, Math.min(room.start, service.start) - 30);
    const hiN = Math.min(24 * 60, Math.max(room.end, deadline.at) + 30);
    const X0 = 8, X1 = 312;
    const xn = (min) => +(X0 + ((min - loN) / (hiN - loN)) * (X1 - X0)).toFixed(1);
    const pidN = patternId("hatch", f);
    let svgN = hatchDefs(pidN, FIG.amber);
    let yN = 4;
    for (const r of [
      { label: tMap("windows", "roomBooked"), value: w.roomBooked, iv: room },
      { label: tMap("windows", "serviceWindow"), value: w.serviceWindow, iv: service },
    ]) {
      const label = svgText({ x: X0, y: yN + 12, text: r.label, maxWidth: 180, size: 12,
        letterSpacing: lang === "ja" ? 0 : 1.1, uppercase: lang !== "ja", fill: FIG.ink2 });
      const value = svgText({ x: X1, y: yN + 12, text: r.value, maxWidth: 120, size: 12,
        anchor: "end", mono: true, fill: FIG.ink2 });
      const cy = yN + Math.max(label.height, value.height) + 12;
      svgN += label.svg + value.svg;
      svgN += `<line x1="${X0}" y1="${cy}" x2="${X1}" y2="${cy}" stroke="${FIG.rule}"/>`;
      svgN += `<rect x="${xn(r.iv.start)}" y="${cy - 5}" width="${Math.max(2, xn(r.iv.end) - xn(r.iv.start))}" height="10" fill="${FIG.bar}"/>`;
      yN = cy + 16;
    }
    const dLabel = svgText({ x: X0, y: yN + 12, text: tMap("windows", "setupDeadline"),
      maxWidth: 180, size: 12, letterSpacing: lang === "ja" ? 0 : 1.1,
      uppercase: lang !== "ja", fill: FIG.ink2 });
    const dValue = svgText({ x: X1, y: yN + 12, text: w.setupDeadline, maxWidth: 120,
      size: 12, anchor: "end", mono: true, fill: FIG.ink2 });
    const dCy = yN + Math.max(dLabel.height, dValue.height) + 12;
    svgN += dLabel.svg + dValue.svg;
    svgN += `<line x1="${xn(deadline.at)}" y1="8" x2="${xn(deadline.at)}" y2="${dCy + 8}" stroke="${FIG.ink}" stroke-dasharray="3 3"/>`;
    svgN += `<rect x="${xn(deadline.at) - 3.5}" y="${dCy - 14.5}" width="7" height="7" fill="${FIG.ink}" transform="rotate(45 ${xn(deadline.at)} ${dCy - 11})"/>`;
    yN = dCy + 14;
    const boxX1 = xn(Math.min(service.end, deadline.at));
    const boxX2 = xn(deadline.at);
    if (boxX2 > boxX1 + 8) {
      svgN += `<rect x="${boxX1}" y="${yN}" width="${boxX2 - boxX1}" height="18" fill="url(#${pidN})" stroke="${FIG.amber}"/>`;
      yN += 24;
    }
    const feas = svgText({ x: X0, y: yN + 13, text: t("feasibleWindow"),
      maxWidth: X1 - X0, size: 13, weight: 600, fill: FIG.amber });
    svgN += feas.svg;
    yN += 13 + feas.height;
    svgN += svgText({ x: X0, y: yN + 14, text: fmtMin(loN), maxWidth: 60, size: 12, mono: true, fill: FIG.ink3 }).svg;
    svgN += svgText({ x: X1, y: yN + 14, text: fmtMin(hiN), maxWidth: 60, size: 12, mono: true, anchor: "end", fill: FIG.ink3 }).svg;
    const ariaN = `${tMap("windows", "roomBooked")} ${w.roomBooked}; ${tMap("windows", "serviceWindow")} ${w.serviceWindow}; ` +
      `${tMap("windows", "setupDeadline")} ${w.setupDeadline}; ${t("feasibleWindow")}`;
    return narrowFigureShell(t("timeline"), yN + 22, svgN, ariaN, dependencyLegsHtml(f));
  }
  const lo = Math.max(0, Math.min(room.start, service.start) - 30);
  const hi = Math.min(24 * 60, Math.max(room.end, deadline.at) + 30);
  const x = (min) => +(FIG_X0 + ((min - lo) / (hi - lo)) * (FIG_X1 - FIG_X0)).toFixed(1);
  const pid = patternId("hatch", f);
  const rows = [
    { label: tMap("windows", "roomBooked"), value: w.roomBooked, iv: room },
    { label: tMap("windows", "serviceWindow"), value: w.serviceWindow, iv: service },
  ];
  let svg = hatchDefs(pid, FIG.amber);
  let y = 6;
  const centres = [];
  for (const r of rows) {
    const rowH = figureRowHeight(r.label, r.value);
    const cy = y + rowH / 2;
    centres.push(cy);
    svg += figureLabel(r.label, cy);
    svg += `<line x1="${FIG_X0}" y1="${cy}" x2="${FIG_X1}" y2="${cy}" stroke="${FIG.rule}"/>`;
    svg += `<rect x="${x(r.iv.start)}" y="${cy - 4.5}" width="${Math.max(2, x(r.iv.end) - x(r.iv.start))}" height="9" fill="${FIG.bar}"/>`;
    svg += figureValue(r.value, cy);
    y += rowH;
  }
  // Deadline row: dashed line through the figure + diamond marker.
  const dRowH = figureRowHeight(tMap("windows", "setupDeadline"), w.setupDeadline);
  const dy = y + dRowH / 2, dx = x(deadline.at);
  svg += figureLabel(tMap("windows", "setupDeadline"), dy);
  svg += `<line x1="${FIG_X0}" y1="${dy}" x2="${FIG_X1}" y2="${dy}" stroke="${FIG.rule}"/>`;
  svg += `<line x1="${dx}" y1="${centres[0] - 12}" x2="${dx}" y2="${dy + 10}" stroke="${FIG.ink}" stroke-dasharray="3 3"/>`;
  svg += `<rect x="${dx - 3.5}" y="${dy - 14.5}" width="7" height="7" fill="${FIG.ink}" transform="rotate(45 ${dx} ${dy - 11})"/>`;
  svg += figureValue(w.setupDeadline, dy);
  y += dRowH;
  // The empty feasible window: hatched, unfilled, labelled (wrapped).
  const boxX1 = x(Math.min(service.end, deadline.at));
  const boxX2 = x(deadline.at);
  const boxY = y + 10;
  if (boxX2 > boxX1 + 8) {
    svg += `<rect x="${boxX1}" y="${boxY}" width="${boxX2 - boxX1}" height="18" fill="url(#${pid})" stroke="${FIG.amber}"/>`;
  }
  const label = svgText({
    x: Math.max(FIG_X0, Math.min(boxX1, FIG_X1 - 120)), y: boxY + 36,
    text: t("feasibleWindow"), maxWidth: FIG_X1 - FIG_X0, size: 13,
    weight: 600, fill: FIG.amber,
  });
  svg += label.svg;
  const axisY = boxY + 36 + label.height + 6;
  for (let tt = Math.ceil(lo / 60) * 60; tt <= hi; tt += 60) {
    svg += `<line x1="${x(tt)}" y1="${axisY}" x2="${x(tt)}" y2="${axisY + 5}" stroke="${FIG.tick}"/>`;
    if (tt > lo + 20 && tt < hi - 20) {
      svg += svgText({ x: x(tt), y: axisY + 19, text: fmtMin(tt), maxWidth: 60, size: 11, mono: true, anchor: "middle", fill: FIG.ink3 }).svg;
    }
  }
  svg += svgText({ x: FIG_X0, y: axisY + 19, text: fmtMin(lo), maxWidth: 60, size: 11, mono: true, fill: FIG.ink3 }).svg;
  svg += svgText({ x: FIG_X1, y: axisY + 19, text: fmtMin(hi), maxWidth: 60, size: 11, mono: true, anchor: "end", fill: FIG.ink3 }).svg;
  const aria = `${tMap("windows", "roomBooked")} ${w.roomBooked}; ${tMap("windows", "serviceWindow")} ${w.serviceWindow}; ` +
    `${tMap("windows", "setupDeadline")} ${w.setupDeadline}; ${t("feasibleWindow")}`;
  return figureShell(t("timeline"), axisY + 26, svg, aria, dependencyLegsHtml(f));
}

// --- Figure C: access promise vs locked rule -----------------------
// Promise bar (hollow, unbroken) facing the rule bar (hatched =
// locked, one narrow deliveries gap). The right-hand labels are
// long prose ("open throughout the festival") — they wrap inside
// their column and the row grows; they never clip. Bracket colour:
// red only when confirmed, slate when the chain is incomplete.
function accessFigureHtml(f, opts) {
  const w = f.windows || {};
  const promised = w.promised;
  const rule = w.rule;
  // Data-driven only: without both windows there is no figure, and
  // no scenario wording ("open throughout" / "locked except...")
  // is substituted for the missing data.
  if (!promised || !rule) {
    return figureMissingHtml("missingPromisedRule", accessLegsHtml(f));
  }
  const sem = f.type === "confirmed_conflict" ? FIG.red : FIG.slate;
  const pid = patternId("lock", f);
  const aria = `${tMap("windows", "promised")}: ${promised}; ${tMap("windows", "rule")}: ${rule}; ${f.overlap || ""}`;
  if (isNarrowFigure(opts)) {
    const X0 = 8, X1 = 312, W = X1 - X0;
    let svg = hatchDefs(pid, FIG.ink);
    let y = 4;
    for (const row of [
      { label: tMap("windows", "promised"), value: promised, hatched: false },
      { label: tMap("windows", "rule"), value: rule, hatched: true },
    ]) {
      const label = svgText({ x: X0, y: y + 12, text: row.label, maxWidth: W, size: 12,
        letterSpacing: lang === "ja" ? 0 : 1.1, uppercase: lang !== "ja", fill: FIG.ink2 });
      svg += label.svg;
      const barY = y + label.height + 6;
      svg += row.hatched
        ? `<rect x="${X0}" y="${barY}" width="${W}" height="14" fill="url(#${pid})" stroke="${FIG.ink}"/>`
        : `<rect x="${X0}" y="${barY}" width="${W}" height="14" fill="none" stroke="${FIG.ink}" stroke-width="1.5"/>`;
      const value = svgText({ x: X0, y: barY + 32, text: row.value, maxWidth: W,
        size: 12.5, mono: true, fill: FIG.ink2 });
      svg += value.svg;
      y = barY + 32 + value.height + 8;
    }
    if (f.overlap) {
      const by = y + 2;
      svg += `<path d="M ${X0} ${by} L ${X0} ${by + 7} L ${X1} ${by + 7} L ${X1} ${by}" fill="none" stroke="${sem}" stroke-width="1.5"/>`;
      const bracketLabel = svgText({ x: (X0 + X1) / 2, y: by + 26, text: f.overlap,
        maxWidth: W, size: 13, weight: 600, anchor: "middle", fill: sem });
      svg += bracketLabel.svg;
      y = by + 26 + bracketLabel.height;
    }
    return narrowFigureShell(t("timeline"), y + 6, svg, aria, accessLegsHtml(f));
  }
  const W = FIG_X1 - FIG_X0;
  let svg = hatchDefs(pid, FIG.ink);
  let y = 6;
  const pRowH = figureRowHeight(tMap("windows", "promised"), promised);
  const pCy = y + pRowH / 2;
  svg += figureLabel(tMap("windows", "promised"), pCy);
  svg += `<rect x="${FIG_X0}" y="${pCy - 7}" width="${W}" height="14" fill="none" stroke="${FIG.ink}" stroke-width="1.5"/>`;
  svg += figureValue(promised, pCy);
  y += pRowH;
  const rRowH = figureRowHeight(tMap("windows", "rule"), rule);
  const rCy = y + rRowH / 2;
  svg += figureLabel(tMap("windows", "rule"), rCy);
  // The rule bar is hatched across its full width. Any exception
  // (e.g. scheduled deliveries) is stated in the rule text itself;
  // no gap is drawn at an invented position.
  svg += `<rect x="${FIG_X0}" y="${rCy - 7}" width="${W}" height="14" fill="url(#${pid})" stroke="${FIG.ink}"/>`;
  svg += figureValue(rule, rCy);
  y += rRowH;
  if (!f.overlap) {
    return figureShell(t("timeline"), y + 8, svg, aria, accessLegsHtml(f));
  }
  const by = y + 6;
  svg += `<path d="M ${FIG_X0} ${by} L ${FIG_X0} ${by + 7} L ${FIG_X1} ${by + 7} L ${FIG_X1} ${by}" fill="none" stroke="${sem}" stroke-width="1.5"/>`;
  const bracketLabel = svgText({
    x: (FIG_X0 + FIG_X1) / 2, y: by + 26, text: f.overlap,
    maxWidth: W, size: 13, weight: 600, anchor: "middle", fill: sem,
  });
  svg += bracketLabel.svg;
  return figureShell(t("timeline"), by + 26 + bracketLabel.height, svg, aria, accessLegsHtml(f));
}
function figureHtml(f, opts) {
  if (f.kind === "dependency_evidence_gap") {
    return dependencyFigureHtml(f, opts);
  }
  if (f.kind === "dependency_chain_incomplete") {
    return (timelineHtml(f, opts) || "") +
      `<div class="sub-block figure-block">${dependencyLegsHtml(f)}</div>`;
  }
  if (f.kind === "access_promise_conflict" || f.kind === "access_promise_chain_incomplete") {
    return accessFigureHtml(f, opts);
  }
  if (f.kind === "access_operability_gap" || f.kind === "access_operability_chain_incomplete") {
    return `<div class="sub-block figure-block">${accessLegsHtml(f)}</div>`;
  }
  return timelineHtml(f, opts);
}

// --- Evidence, with hierarchy --------------------------------------
// Facing kinds: promise vs the deciding (rule/prohibiting) quote,
// side by side, the deciding quote emphasised. Other kinds: the
// rule/prohibiting quote first, then source order. Either way, when
// a finding carries more than three quotes the remainder fold
// behind a <details> — the wall never opens at full height.
const EVIDENCE_VISIBLE = 3;
function evidenceQuoteHtml(f, e, i, extraClass) {
  const version = versionLabel(e.docVersion);
  const sourceText = `${esc(e.docTitle || t("unknownDocument"))}${version ? ` · ${esc(version)}` : ""}`;
  // Backlink only when the resolver supplied a validated https
  // sourceUrl (built server-side from a known docId); otherwise the
  // source line stays plain text — never a fabricated URL.
  const source = typeof e.sourceUrl === "string" && /^https:\/\/[^\s"']+$/.test(e.sourceUrl)
    ? `<a class="source-link" href="${esc(e.sourceUrl)}" target="_blank" rel="noopener noreferrer" title="${esc(t("openSource"))}">${sourceText}</a>`
    : sourceText;
  return `<blockquote class="${extraClass || ""}">` +
    `<div class="evidence-role">${esc(roleLabel(f, i))}</div>` +
    `<div class="quote">“${esc(String(e.quote || "").replace(/\s+/g, " ").trim())}”</div>` +
    `<div class="source">${source}</div></blockquote>`;
}
function foldedQuotesHtml(f, pairs) {
  if (!pairs.length) return "";
  const roles = pairs.map(([, i]) => roleLabel(f, i)).join(", ");
  return `<details class="evidence-more"><summary>${esc(t("moreQuotes", pairs.length, roles))}</summary>` +
    pairs.map(([e, i]) => evidenceQuoteHtml(f, e, i)).join("") + `</details>`;
}
function evidenceHtml(f) {
  const evidence = dedupeEvidence(f);
  if (!evidence.length) return "";
  const pair = FACING_PAIRS[f.kind];
  let inner = "";
  if (pair && evidence[pair[0]] && evidence[pair[1]]) {
    const used = new Set(pair);
    inner += `<div class="facing-pair ${groupOf(f)}">` +
      `<div class="facing-side">${evidenceQuoteHtml(f, evidence[pair[0]], pair[0], "facing-left")}</div>` +
      `<div class="facing-vs" aria-hidden="true">${esc(t("versus"))}</div>` +
      `<div class="facing-side">${evidenceQuoteHtml(f, evidence[pair[1]], pair[1], "facing-right fatal")}</div></div>`;
    const rest = evidence.map((e, i) => [e, i]).filter(([, i]) => !used.has(i));
    inner += evidence.length > EVIDENCE_VISIBLE
      ? foldedQuotesHtml(f, rest)
      : rest.map(([e, i]) => evidenceQuoteHtml(f, e, i)).join("");
  } else {
    const ranked = rankEvidence(f, evidence);
    inner += ranked.slice(0, EVIDENCE_VISIBLE)
      .map(([e, i], n) => evidenceQuoteHtml(f, e, i, n === 0 && isProhibiting(f, e, i) ? "fatal" : ""))
      .join("");
    inner += foldedQuotesHtml(f, ranked.slice(EVIDENCE_VISIBLE));
  }
  return `<div class="evidence sub-block"><p class="sub-label"><span>${esc(t("evidence"))}</span></p>${inner}</div>`;
}

// --- Finding --------------------------------------------------------
function nextStepHtml(f) {
  const state = f.closureState || "open";
  let text;
  if (state !== "open" && STRINGS[lang].nextByState[state]) {
    text = STRINGS[lang].nextByState[state];
  } else if (f.type === "confirmed_conflict") text = t("nextConfirmed");
  else if (f.type === "evidence_gap") text = t("nextGap");
  else if (f.type === "unconfirmed_overlap" || f.type === "unknown") text = t("nextUnknown");
  else text = t("nextNeedsHuman", (f.missing || [])[0] || "");
  return `<p class="next-step"><span class="next-label">${esc(t("nextLabel"))}</span>${esc(text)}</p>`;
}
// Every downgrade reason the server can attach must be visible on
// the board, not only the unknown-gate one: the entity-identity and
// modality caps land on needs_human_judgement findings, which the
// old unconfirmed_overlap-only gate silently hid (final-audit P1).
const DOWNGRADE_TEXT_KEYS = {
  unknown_share_above_threshold: "downgradeUnknownGate",
  entity_not_in_quote: "downgradeEntityNotInQuote",
  modality_or_counter_evidence: "downgradeModality",
  generic_entity: "downgradeGenericEntity",
};
function downgradeHtml(f) {
  if (!f.downgradeReason || f.type === "confirmed_conflict") return "";
  const key = DOWNGRADE_TEXT_KEYS[f.downgradeReason];
  const text = key ? t(key) : `${t("downgradeLabel")}: ${f.downgradeReason}`;
  return `<p class="downgrade-note"><span class="next-label">${esc(t("downgradeLabel"))}</span>${esc(text)}</p>`;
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
    ? ` — <span class="entity-overlap ${group}">${esc(f.overlap)}</span>` : "";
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
      ${evidenceHtml(f)}
      ${nextStepHtml(f)}
    </div>
  </article>`;
}

// --- Verdict + coverage ---------------------------------------------
// Coverage facts shared by the verdict strip and the rail summary.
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
function incompleteWhat(run) {
  const cov = run.coverage || {};
  const names = [
    ...(run.failures || []).map((x) => x.detail || `${x.kind} ${x.ref}`),
    ...(cov.documentsWithNoClaims || []).map((d) => d.title || d.docId),
  ].filter(Boolean);
  return names.length ? names.join("; ") : "";
}
// First-glance verdict: one counting statement, nothing more — no
// score, and no implication about anything the review did not check.
// Confirmed conflicts lead; coverage is demoted to a status line.
function verdictStrip(run) {
  if (!run.coverageStatus) {
    return `<section class="verdict"><p class="section-label"><span>${esc(t("verdictLabel"))}</span></p>` +
      `<h2 class="verdict-headline"><span class="dot pending"></span>${esc(t("verdictPending"))}</h2>` +
      `<p class="lede-line">${esc(t("ledePendingLine"))}</p>` +
      `<p class="next-step"><span class="next-label">${esc(t("nextLabel"))}</span>${esc(t("nextPending"))}</p>` +
      `<p class="verdict-actions"><button type="button" class="text-button" data-refresh>${esc(t("refresh"))}</button></p></section>`;
  }
  const counts = groupCounts(run);
  const confirmed = (run.findings || []).filter((f) => groupOf(f) === "confirmed_conflict");
  const complete = run.coverageStatus === "complete";
  const { line, reasons } = coverageFacts(run);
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
    `<h2 class="verdict-headline">${headline}</h2>${sub}` +
    `<p class="verdict-coverage"><span class="dot ${complete ? "complete" : "incomplete"}"></span>` +
    `${esc(complete ? t("complete") : t("incomplete"))} · ${esc(line)}</p>` +
    (!complete && reasons.length
      ? `<ul class="lede-reasons">${reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : "") +
    (!complete ? `<p class="next-step"><span class="next-label">${esc(t("nextLabel"))}</span>${esc(t("nextIncomplete", incompleteWhat(run)))}</p>` : "") +
    `</section>`;
}
// Secondary coverage block: which documents, at which version, with
// how many accepted claims — the denominator behind the verdict.
function coverageBlock(run) {
  if (!run.coverageStatus) return "";
  const docs = (run.coverage && run.coverage.documents) || [];
  if (!docs.length) return "";
  const rows = docs.map((d) => {
    const version = versionLabel(d.version);
    return `<li><span class="doc-title">${esc(d.title || d.docId || t("unknownDocument"))}</span>` +
      `<span class="doc-meta">${version ? `${esc(version)} · ` : ""}${esc(t("docClaims", d.claims ?? 0))}</span></li>`;
  }).join("");
  return `<details class="coverage-docs"><summary>${esc(t("documentsReadCount", docs.length))}</summary>` +
    `<ul class="doc-list">${rows}</ul></details>`;
}
function railCoverage(run) {
  if (!run) return "";
  if (!run.coverageStatus) {
    return `<div class="rail-coverage"><p class="rail-head"><span>${esc(t("coverage"))}</span></p>` +
      `<div class="cov-status"><span class="dot pending"></span>${esc(t("notCheckedYet"))}</div></div>`;
  }
  const complete = run.coverageStatus === "complete";
  return `<div class="rail-coverage"><p class="rail-head"><span>${esc(t("coverage"))}</span></p>` +
    `<div class="cov-status"><span class="dot ${complete ? "complete" : "incomplete"}"></span>${esc(complete ? t("complete") : t("incomplete"))}</div></div>`;
}
function runHtml(run) {
  // Verdict, then findings; the document denominator is folded
  // after the findings so the first screen shows conflicts, not
  // the document list.
  let body = verdictStrip(run);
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
  body += coverageBlock(run);
  return body;
}

// --- Empty state: the judge path ------------------------------------
// Hook first, the red-overlap motif under it, then the per-product
// note prominently (wrong-product is a real first impression), then
// the three steps and one copyable prompt. Not a wall of text.
function emptyMotifHtml() {
  // Track 12:00-14:00 across x 8..312; 12:30=84, 13:00=160, 13:30=236.
  const staff = svgText({
    x: 8, y: 14, text: tMap("windows", "staffOnly"), maxWidth: 150, size: 12,
    letterSpacing: lang === "ja" ? 0 : 1.1, uppercase: lang !== "ja", fill: FIG.ink2,
  }).svg;
  const pub = svgText({
    x: 312, y: 14, text: tMap("windows", "public"), maxWidth: 150, size: 12,
    letterSpacing: lang === "ja" ? 0 : 1.1, uppercase: lang !== "ja", anchor: "end", fill: FIG.ink2,
  }).svg;
  const tick = (x, text, fill) => svgText({
    x, y: 58, text, maxWidth: 80, size: 12, mono: true, anchor: "middle", fill,
  }).svg;
  const overlapLabel = svgText({
    x: 198, y: 82, text: `${t("overlap")} 13:00–13:30`, maxWidth: 220, size: 12.5,
    weight: 600, anchor: "middle", fill: FIG.red, // overlap label
  }).svg;
  return `<div class="empty-motif"><svg viewBox="0 0 320 90" width="100%" role="img" aria-label="${esc(t("emptyMotifLabel"))}">` +
    staff + pub +
    `<line x1="8" y1="28" x2="312" y2="28" stroke="${FIG.rule}"/>` +
    `<rect x="84" y="23.5" width="76" height="9" fill="${FIG.bar}"/>` +
    `<rect x="160" y="22" width="76" height="12" fill="${FIG.red}"/>` +
    `<line x1="160" y1="14" x2="160" y2="42" stroke="${FIG.ink}" stroke-width="2"/>` +
    `<rect x="156.5" y="7.5" width="7" height="7" fill="${FIG.ink}" transform="rotate(45 160 11)"/>` +
    tick(84, "12:30", FIG.ink3) + tick(160, "13:00", FIG.ink) + tick(236, "13:30", FIG.red) +
    overlapLabel +
    `</svg></div>`;
}
function emptyStateHtml() {
  // Action first: hook, motif, copyable prompt; then the steps;
  // the per-product/per-user isolation note after, as rescue copy
  // for someone who ran it elsewhere — not as the opening wall.
  return `<section class="empty-lede"><p class="section-label"><span>${esc(t("emptyLabel"))}</span></p>` +
    `<h2 class="empty-hook">${esc(t("emptyTitle"))}</h2>` +
    emptyMotifHtml() +
    `<p class="empty-intro">${esc(t("emptyIntro"))}</p></section>` +
    `<div class="prompt-block"><p class="sub-label"><span>${esc(t("demoPromptLabel"))}</span></p>` +
    `<p class="prompt-text" data-prompt-text>${esc(DEMO_PROMPT)}</p>` +
    `<p class="prompt-lang-note">${esc(t("demoPromptLangNote"))}</p>` +
    `<p class="prompt-actions"><button type="button" class="text-button" data-copy-prompt>${esc(t("copyPrompt"))}</button>` +
    `<button type="button" class="text-button" data-refresh>${esc(t("refresh"))}</button>` +
    `<span class="copy-feedback" data-copy-feedback role="status"></span></p></div>` +
    `<ol class="steps">` +
    t("emptySteps").map((step, i) =>
      `<li><span class="step-no">${i + 1}.</span><span>${step}</span></li>`).join("") +
    `</ol>` +
    `<div class="empty-product-note"><p class="empty-product-head">${esc(t("emptyProductNoteLabel"))}</p>` +
    `<p>${esc(t("emptyProductNote"))}</p></div>` +
    `<p class="next-step"><span class="next-label">${esc(t("nextLabel"))}</span>${esc(t("nextEmpty"))}</p>` +
    `<p class="empty-path">${esc(t("nextEmptyPath"))}</p>` +
    `<p class="empty-note">${esc(t("emptyNote"))}</p>`;
}
// --- Rail -------------------------------------------------------------
function langToggleHtml() {
  return `<div class="lang-toggle" role="group" aria-label="Language">` +
    `<button type="button" data-lang="en" class="${lang === "en" ? "active" : ""}" aria-pressed="${lang === "en"}">EN</button>` +
    `<span class="lang-sep">|</span>` +
    `<button type="button" data-lang="ja" class="${lang === "ja" ? "active" : ""}" aria-pressed="${lang === "ja"}">日本語</button></div>`;
}
function railHtml(runs, selected, selectedRunId) {
  return `<aside class="rail">
      <p class="eyebrow">${esc(t("eyebrow"))}</p>
      <h1>Promise <br />to Place</h1>
      <p class="tagline">${esc(t("tagline"))}</p>
      ${langToggleHtml()}
      <hr class="rail-rule" />
      ${runs.length ? `<nav class="run-list"><p class="rail-head"><span>${esc(t("runs"))}</span></p>${runs.map((r, i) =>
        `<button type="button" class="run-entry${r.runId === selectedRunId ? " active" : ""}" data-run="${esc(r.runId)}"${r.runId === selectedRunId ? ' aria-current="true"' : ""}>` +
        `<span class="run-no">${pad2(i + 1)}</span>` +
        `<span><span class="run-label">${esc(r.label)}</span>` +
        `<span class="run-date">${r.lastCheckedAt ? esc(fmtRunDate(r.lastCheckedAt)) : esc(t("notCheckedYet"))}</span></span></button>`
      ).join("")}</nav>` : ""}
      ${railCoverage(selected)}
    </aside>`;
}

// ------------------------------------------------------------------
// 6. State, render, bootstrap. DOM access lives only below this
// line and is guarded, so node can import the helpers/renderers.
// @forge/bridge is loaded dynamically for the same reason; esbuild
// folds it into the single-file bundle.
// ------------------------------------------------------------------
let dashboard = null;
let selectedRunId = null;
let loadError = null;
let invokeBridge = null;
const polledPending = new Set();

function render(app) {
  document.documentElement.lang = lang === "ja" ? "ja" : "en";
  const runs = (dashboard && dashboard.runs) || [];
  if (runs.length && !runs.some((r) => r.runId === selectedRunId)) {
    selectedRunId = runs[0].runId;
  }
  const selected = runs.find((r) => r.runId === selectedRunId) || null;
  const main = loadError
    ? `<div class="main"><div class="error-box"><p class="section-label"><span>${esc(t("emptyLabel"))}</span></p>` +
      `<p class="error-title">${esc(t("errorTitle"))}</p>` +
      `<p>${esc(t("errorHint"))}</p>` +
      `<p class="next-step"><span class="next-label">${esc(t("nextLabel"))}</span>` +
      `<button type="button" class="text-button" data-refresh>${esc(t("retry"))}</button></p></div></div>`
    : `<div class="main">` +
      (selected ? runHtml(selected) : emptyStateHtml()) +
      `<p class="footer-note">${esc(t("footer"))}</p></div>`;
  app.innerHTML = `<div class="shell">${railHtml(runs, selected, selectedRunId)}${main}</div>`;
  app.querySelectorAll(".run-entry").forEach((entry) => {
    entry.addEventListener("click", () => { selectedRunId = entry.dataset.run; render(app); });
  });
  app.querySelectorAll(".lang-toggle button").forEach((btn) => {
    btn.addEventListener("click", () => {
      setLang(btn.dataset.lang);
      try { window.localStorage.setItem("ptp-lang", lang); } catch (e) { /* fail silently */ }
      render(app);
    });
  });
  app.querySelectorAll("[data-refresh]").forEach((btn) => {
    btn.addEventListener("click", () => { loadDashboard(app); });
  });
  app.querySelectorAll("[data-copy-prompt]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const feedback = app.querySelector("[data-copy-feedback]");
      try {
        if (!navigator.clipboard || !navigator.clipboard.writeText) {
          throw new Error("clipboard unavailable");
        }
        await navigator.clipboard.writeText(DEMO_PROMPT);
        if (feedback) feedback.textContent = t("copied");
      } catch (e) {
        // Fallback: select the prompt text so one manual copy works,
        // and try the legacy copy command on that selection.
        const text = app.querySelector("[data-prompt-text]");
        let copied = false;
        if (text && window.getSelection) {
          const range = document.createRange();
          range.selectNodeContents(text);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          try { copied = document.execCommand("copy"); } catch (err) { copied = false; }
        }
        if (feedback) feedback.textContent = copied ? t("copied") : t("copyFailed");
      }
    });
  });
}

function loadDashboard(app) {
  return invokeBridge("getDashboard")
    .then((data) => {
      dashboard = data; loadError = null; render(app);
      const runs = (data && data.runs) || [];
      const pending = runs.find((r) => !r.coverageStatus);
      if (pending && !polledPending.has(pending.runId)) {
        polledPending.add(pending.runId);
        setTimeout(() => loadDashboard(app), 15000);
      }
    })
    .catch((err) => {
      loadError = err && err.message ? err.message : String(err);
      render(app);
    });
}

async function bootstrap() {
  const app = document.getElementById("app");
  if (!app) return;
  // The timeline layout switches at 640px; re-render only crossing it.
  let narrowTimeline = window.innerWidth <= 640;
  window.addEventListener("resize", () => {
    const narrow = window.innerWidth <= 640;
    if (narrow !== narrowTimeline) { narrowTimeline = narrow; render(app); }
  });
  try {
    const bridge = await import("@forge/bridge");
    invokeBridge = bridge.invoke;
  } catch (err) {
    loadError = err && err.message ? err.message : String(err);
    render(app);
    return;
  }
  loadDashboard(app);
}
if (typeof document !== "undefined") {
  bootstrap();
}

export {
  STRINGS, DEMO_PROMPT, FIG,
  setLang, getLang, esc, fmtMin, fmtRunDate, versionLabel, parseWindow,
  measureText, wrapSvgText, svgText,
  groupOf, groupCounts, dedupeEvidence, rankEvidence, isProhibiting,
  timelineHtml, dependencyFigureHtml, accessFigureHtml, figureHtml, figureMissingHtml,
  evidenceHtml, findingHtml, downgradeHtml, verdictStrip, coverageBlock,
  runHtml, emptyStateHtml, emptyMotifHtml, railHtml,
};
