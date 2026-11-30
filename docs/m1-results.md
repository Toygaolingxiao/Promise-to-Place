# M1 Results — Platform Feasibility (Part 1: setup & smoke tests)

*This report is trilingual: English first, then 中文， then 日本語. All three
versions state the same facts.*

> **Current status (2026-11-30): M1 is complete.** The 2026-11-18 function-layer and live Rovo conversation checks below close the read/write, duplicate-guard, and failure-reporting acceptance items. The 2026-11-23 asUser/asApp comparison is recorded in `docs/poc-results.md`. Earlier “still open” statements in this report are historical snapshots and are superseded by the later addenda.
>
> **当前状态（2026-11-30）：M1 已完成。** 2026-11-18 的函数层与 Rovo 实际对话测试已关闭读写、重复防护和失败报告验收项。2026-11-23 的 asUser/asApp 对比见 `docs/poc-results.md`。本文较早出现的“仍未完成”均为历史快照，以后续补记为准。
>
> **現在の状態（2026-11-30）：M1 は完了。** 2026-11-18 の関数レイヤーと Rovo 実会話テストにより、読み書き、重複防止、失敗報告の受け入れ項目を完了した。2026-11-23 の asUser/asApp 比較は `docs/poc-results.md` を参照。本文中の古い「未完了」記述は当時の記録であり、後続の追記が優先される。

Baseline date: 2026-11-15 (JST), recorded from live work on the author's personal accounts.
The baseline statements below describe that date; later dated addenda in this report supersede them where applicable.

---

# English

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
  The app folder was committed to this repository on 2026-11-15 and verified present.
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

## Still open in M1 (Part 2 — real read/write tests, prepared, awaiting the run)

Code for Part 2 has been written and pushed to this repository
(`promise-to-place/manifest.yml`, `promise-to-place/src/index.js`): three new
actions (`fetch-jira-issue`, `fetch-confluence-page`, `create-remediation-issue`)
and three scopes (`read:confluence-content.all`, `read:jira-work`,
`write:jira-work`). Still to be done live:

- Read the Venue Notes page and issue PTP-1 through app code, recording the exact
  scopes actually required and the real payload shape Forge hands to action
  functions (each function logs its full payload for this purpose).
- One **approved** controlled write (create a remediation-style issue), plus a
  duplicate-submit check (the function keeps an app-storage dedupe record and
  must return the existing issue instead of creating a second one).
- Negative test: reading a page that does not exist / cannot be accessed must
  surface as a failure, not as "no conflict found".
- Record Rovo behaviour/quotas and any costs observed while doing the above.

---

# 中文

## 已建立的环境

- 个人 Atlassian 账号（只用个人邮箱，未涉及任何公司账号）。
- Forge CLI **15.1.0**。注意：CLI 15 要求 Node.js 版本 ^22.23.4 || ^24.22.1 || >=26.12.1——本机的 Node 24.20.0 被拒绝；在 24.x 线内升级（24.22.x，.msi 安装包）后解决。CLI 重装时因 npm 拦截了安装脚本，需要用 `npm install -g --allow-scripts=@forge/cli,cloudflared,keytar`。
- Developer Space：**Toygaolingxiao**（在 `forge create` 过程中创建；Atlassian 开发者条款由作者本人接受）。
- 开发站点（Codegeist 提供）：**one-atlas-hqon**，https://one-atlas-hqon.atlassian.net ——状态 active，**2027-02-13 到期**，覆盖评审期（评审期至 2027-02-04 10:00 JST 结束）。
- 应用：`promise-to-place`，ID `ari:cloud:ecosystem::app/ea4e90e4-c1c5-46f4-8465-810f4ce8389f`，由 **Rovo → Rovo Agent and action → rovo-agent** 模板创建。已核对 manifest 中包含 `rovo:agent` 模块。已部署版本 2.0.0（development 环境）；已在该站点**同时装入 Jira 和 Confluence**。
- 本地工作副本：作者电脑上的 `C:\code\Promise-to-Place\promise-to-place`。应用文件夹已于 2026-11-15 提交到本仓库并核实存在。
- 迄今费用：无。未绑任何支付方式；Forge 免费额度在任何可测量的层面上都没有动。

## 在站点上建好的测试素材

- Jira 项目 **Promise to Place**（key **PTP**），团队管理型，看板模板。
- Issue **PTP-1** —— “M1 read test — confirm the doors-open time”（Task，描述为 runbook 中的测试素材文本）。
- Confluence 空间 **Promise to Place**，其中有页面 **“P2P M1 Test — Venue Notes”**（虚构的 Harbor Lights 素材：同一大厅 13:00 对公众开门 vs 12:30–13:30 仅工作人员的调音——一个故意设置的简单时间重叠，供读取测试用）。
- 站点上有 Rovo（Jira 和 Confluence 里都能看到 Rovo Chat 入口）。

### 值得记住的素材小坑

- 这个模板下，Jira 的完整“创建”对话框会报错：*“Field 'reporter' cannot be set. It is not on the appropriate screen, or unknown.”* 报告人是必填字段，却不在该项目的创建界面上。实际用的绕法：看板快速创建（报告人会自动设为创建者）。应用本身以后通过 API 写数据，所以这个界面问题不影响产品。
- “Confluence 只有 30 天试用期”虚惊一场：那是**模板的试用提示**，不是 Confluence 产品本身。Confluence 本身工作正常。

## 冒烟测试 —— 模板自带 Agent 动作（`hello-world-logger`）

通过对话开场白让模板 Agent 记录一句话；成败以函数自己的日志行是否出现在 `forge logs -e development` 中为准。

| # | 上下文 | 应用装在 | 结果 | 证据 |
|---|--------|----------|------|------|
| 1 | Confluence 页面（Venue Notes） | 仅 Jira | **失败** ×3 —— Agent 回复 “I wasn't able to generate a response. Please try again.” | `forge logs` 完全为空：函数**从未被调用** |
| 2 | Jira 看板（PTP） | 仅 Jira | **通过**，一次成功 | `INFO 2026-11-15T07:50:16.570Z … Logging message: M1 smoke test` |
| 3 | Confluence 页面（Venue Notes） | Jira **和** Confluence | **通过**，一次成功 | `INFO 2026-11-15T07:53:07.488Z … Logging message: M1 smoke test Confluence` |

### 发现（由上面三次运行证实）

**Forge 的 Rovo Agent 的 action，只在应用已安装的产品里才能派发执行。** 应用只装了 Jira 时，从 Confluence 上下文调用同一个 action，会在派发环节静默失败——函数零调用、日志全空——看起来和代码坏了一模一样，实际是安装范围问题。由此得出：

- 我们自己的测试必须从**两个产品**的上下文各测一遍。
- 给评委的安装说明必须写明：**Jira 和 Confluence 都要装**，否则 Agent 在一侧会显得是坏的。

## M1 未完部分（后半段 —— 真实读写实测，代码已备好，待实际运行）

后半段代码已写好并推到本仓库（`promise-to-place/manifest.yml`、`promise-to-place/src/index.js`）：三个新 action（`fetch-jira-issue`、`fetch-confluence-page`、`create-remediation-issue`）和三个权限（`read:confluence-content.all`、`read:jira-work`、`write:jira-work`）。还待实际运行验证：

- 通过应用代码读取 Venue Notes 页面和 PTP-1，记录实际需要的确切权限、以及 Forge 交给 action 函数的真实 payload 形状（为此每个函数都会把收到的 payload 完整打进日志）。
- 一次**经确认的**受控写入（建一条整改类 issue），外加重复提交检查（函数在应用存储里留有去重记录，必须返回已有 issue 而不是再建一条）。
- 负例测试：读取不存在 / 无权访问的页面，必须报为失败，不能报成“未发现冲突”。
- 记录以上过程中观察到的 Rovo 行为/额度和任何费用。

---

# 日本語

## 構築済みの環境

- 個人用 Atlassian アカウント（個人メールのみ使用。会社アカウントは一切使っていない）。
- Forge CLI **15.1.0**。注意：CLI 15 は Node.js ^22.23.4 || ^24.22.1 || >=26.12.1 を要求する——マシンの Node 24.20.0 は拒否された。24.x 系の中でアップグレード（24.22.x、.msi インストーラ）して解決。CLI の再インストール時は、npm がインストールスクリプトをブロックしたため `npm install -g --allow-scripts=@forge/cli,cloudflared,keytar` が必要だった。
- Developer Space：**Toygaolingxiao**（`forge create` の過程で作成。Atlassian 開発者規約は作者本人が同意）。
- 開発サイト（Codegeist 提供）：**one-atlas-hqon**、https://one-atlas-hqon.atlassian.net ——ステータス active、**有効期限 2027-02-13**。審査期間（2027-02-04 10:00 JST 終了）をカバーする。
- アプリ：`promise-to-place`、ID `ari:cloud:ecosystem::app/ea4e90e4-c1c5-46f4-8465-810f4ce8389f`。**Rovo → Rovo Agent and action → rovo-agent** テンプレートから作成。manifest に `rovo:agent` モジュールが含まれることを確認済み。バージョン 2.0.0（development 環境）をデプロイ済み。サイトの **Jira と Confluence の両方**にインストール済み。
- ローカル作業コピー：作者の PC 上の `C:\code\Promise-to-Place\promise-to-place`。アプリフォルダは 2026-11-15 に本リポジトリへコミットされ、存在を確認済み。
- ここまでの費用：なし。支払い方法の登録なし。Forge の無料枠は測定可能なレベルでは一切使われていない。

## サイト上に作成したテスト用フィクスチャ

- Jira プロジェクト **Promise to Place**（キー **PTP**）、チーム管理型、カンバンテンプレート。
- 課題 **PTP-1** —— “M1 read test — confirm the doors-open time”（タスク。説明文は runbook のフィクスチャ文）。
- Confluence スペース **Promise to Place** と、その中のページ **“P2P M1 Test — Venue Notes”**（架空の Harbor Lights のフィクスチャ：同じホールで 13:00 一般開場 vs 12:30–13:30 スタッフのみのサウンドチェック——読み取りテスト用に意図的に置いた単純な時間重なり）。
- サイト上に Rovo あり（Jira と Confluence の両方で Rovo Chat の入口が見える）。

### 覚えておくべきフィクスチャの癖

- このテンプレートでは、Jira の完全な「作成」ダイアログがエラーになる：*“Field 'reporter' cannot be set. It is not on the appropriate screen, or unknown.”* 報告者は必須項目なのに、このプロジェクトの作成画面に存在しない。実際に使った回避策：ボードのクイック作成（報告者は作成者に自動設定される）。アプリ自体は後で API 経由で書き込むため、この UI の癖は製品には影響しない。
- 「Confluence は 30 日間だけ」という騒ぎは、Confluence 製品そのものではなく**テンプレートのトライアル表示**だった。Confluence 自体は正常に動作している。

## スモークテスト —— テンプレート標準の Agent アクション（`hello-world-logger`）

会話スターター経由でテンプレートの Agent にメッセージの記録を依頼し、関数自身のログ行が `forge logs -e development` に現れるかどうかで成否を判定した。

| # | コンテキスト | アプリのインストール先 | 結果 | 証拠 |
|---|--------------|------------------------|------|------|
| 1 | Confluence ページ（Venue Notes） | Jira のみ | **失敗** ×3 —— Agent の返信は “I wasn't able to generate a response. Please try again.” | `forge logs` は完全な空：関数は**一度も呼ばれなかった** |
| 2 | Jira ボード（PTP） | Jira のみ | **成功**、初回で通過 | `INFO 2026-11-15T07:50:16.570Z … Logging message: M1 smoke test` |
| 3 | Confluence ページ（Venue Notes） | Jira **と** Confluence | **成功**、初回で通過 | `INFO 2026-11-15T07:53:07.488Z … Logging message: M1 smoke test Confluence` |

### 発見事項（上記 3 回の実行で検証済み）

**Forge の Rovo Agent のアクションは、アプリがインストールされている製品の中でしかディスパッチされない。** アプリが Jira にのみインストールされていたとき、Confluence のコンテキストから同じアクションを呼ぶと、ディスパッチ段階でサイレントに失敗した——関数呼び出しゼロ、ログは空——見た目はコードの不具合とまったく同じだが、実際はインストール範囲の問題である。帰結：

- 自分たちのテストは、**両方の製品**のコンテキストから実施しなければならない。
- 審査員向けのインストール手順には、**Jira と Confluence の両方にインストールすること**を明記しなければならない。さもないと、片側で Agent が壊れているように見える。

## M1 の未完了分（後半 —— 実読み書きテスト。コードは準備済み、実行待ち）

後半のコードは作成済みで本リポジトリにプッシュ済み（`promise-to-place/manifest.yml`、`promise-to-place/src/index.js`）：新しいアクション 3 つ（`fetch-jira-issue`、`fetch-confluence-page`、`create-remediation-issue`）とスコープ 3 つ（`read:confluence-content.all`、`read:jira-work`、`write:jira-work`）。実際に走らせて確認すべきこと：

- アプリのコード経由で Venue Notes ページと PTP-1 を読み取り、実際に必要だったスコープの正確な記録と、Forge がアクション関数に渡す payload の実際の形を記録する（このため各関数は受け取った payload を丸ごとログに出力する）。
- **承認済みの**管理された書き込みを 1 回（是正用の課題を作成）、加えて重複送信のチェック（関数はアプリストレージに重複防止レコードを持ち、2 件目を作らず既存の課題を返さなければならない）。
- ネガティブテスト：存在しない／アクセスできないページの読み取りは、「競合なし」ではなく失敗として表面化しなければならない。
- 上記の過程で観測された Rovo の挙動／クォータと、発生した費用があれば記録する。


---

## Addendum (2026-11-18): Part 2 interim record — log audit

On 2026-11-18 the app logs were pulled over SSH (`forge logs -e development --since 2026-11-15`, grouped by invocation) to establish what the part 2 live tests actually did. The retained log contains exactly three invocations:

1. 2026-11-15T07:50:16.570Z — invocation `d2d0818a` — template logger, "M1 smoke test" (Jira context).
2. 2026-11-15T07:53:07.488Z — invocation `2a3a616f` — template logger, "M1 smoke test Confluence" (Confluence context).
3. 2026-11-15T08:24:37.618Z — invocation `971715f4` — `fetchJiraIssue` invoked with payload `{"issueKey":"PTP-1","context":{…}}`, app version 3.0.0. This confirms the action payload shape: action inputs arrive as top-level fields next to a context object.

There is no invocation of `fetchConfluencePage` or `createRemediationIssue` in the log. Conclusion, stated plainly: of the five part 2 live tests, only test 1's function call is evidenced, and even its returned content was not recorded (the success path logs only the received payload). Tests 2–5 — Confluence page fetch, controlled write, duplicate guard, negative case — have not been run. They remain open and need a live Rovo chat session by the project owner. This addendum is the evidence base for §2 of the data-layer design v0.2.

## 补记（2026-11-18）：后半段中间记录——日志核查

2026-11-18 通过 SSH 拉取了应用日志（`forge logs -e development --since 2026-11-15`，按调用分组），核查后半段实测到底跑了什么。留存日志中只有三次调用：

1. 2026-11-15T07:50:16.570Z——调用 `d2d0818a`——模板记录器「M1 smoke test」（Jira 上下文）。
2. 2026-11-15T07:53:07.488Z——调用 `2a3a616f`——模板记录器「M1 smoke test Confluence」（Confluence 上下文）。
3. 2026-11-15T08:24:37.618Z——调用 `971715f4`——`fetchJiraIssue` 被调用，payload 为 `{"issueKey":"PTP-1","context":{…}}`，应用版本 3.0.0。由此确认 action 的 payload 形状：输入是顶层字段，旁边带一个 context 对象。

日志中没有 `fetchConfluencePage` 和 `createRemediationIssue` 的任何调用。结论直说：后半段五项实测里，只有第 1 项的函数调用有据可查，且其返回内容未被记录（成功路径只记录收到的 payload）。第 2–5 项——读 Confluence 页面、受控写、重复去重、负例——均未运行，仍未完成，需要项目所有人开一次 Rovo 对话实测。本补记是数据层设计 v0.2 第 2 节的证据基础。

## 追記（2026-11-18）：後半中間記録——ログ監査

2026-11-18、SSH 経由でアプリログを取得し（`forge logs -e development --since 2026-11-15`、呼び出し単位でグループ化）、後半実測の実態を確認した。保持されているログの呼び出しは 3 件のみ：

1. 2026-11-15T07:50:16.570Z — 呼び出し `d2d0818a` — テンプレートロガー「M1 smoke test」（Jira コンテキスト）。
2. 2026-11-15T07:53:07.488Z — 呼び出し `2a3a616f` — テンプレートロガー「M1 smoke test Confluence」（Confluence コンテキスト）。
3. 2026-11-15T08:24:37.618Z — 呼び出し `971715f4` — `fetchJiraIssue` が payload `{"issueKey":"PTP-1","context":{…}}` で呼び出され、アプリバージョンは 3.0.0。アクションの payload 形状が確認できた：入力はトップレベルのフィールドとして渡り、横に context オブジェクトが付く。

ログに `fetchConfluencePage` と `createRemediationIssue` の呼び出しは存在しない。結論を率直に述べる：後半 5 項目のうち証跡があるのは 1 項目めの関数呼び出しのみで、その戻り内容も記録されていない（成功パスは受信 payload しかログに残さない）。2〜5 項目め——Confluence ページ取得、管理された書き込み、重複防止、ネガティブケース——は未実施であり、プロジェクト所有者による Rovo チャットでの実測が引き続き必要である。本追記がデータ層設計 v0.2 第 2 節の証拠基盤である。

---

## Addendum 2 (2026-11-18, evening): Part 2 function layer — run and completed by Muse

The five part 2 tests were run at the function layer by Muse, through a temporary webtrigger harness that dispatches to the same action functions the Rovo agent calls (`fetchJiraIssue`, `fetchConfluencePage`, `createRemediationIssue`, all `asApp()`), so the code path, scopes and returns are the ones the agent would get. What this does not cover is the conversation layer — whether the agent restates and waits for confirmation, and reports failures honestly in chat. That still needs the owner's live Rovo session (planned by 2026-11-20).

Results:

1. **Fetch Jira issue (PTP-1)** — `status: "ok"`; summary, type (Task) and description returned exactly as in the fixture.
2. **Fetch Confluence page (Venue Notes, id 3801089)** — passed, but only after a real fix (see the finding below). Returned title `P2P M1 Test — Venue Notes`, version 4, and body text containing both fixture sentences (doors open 13:00; staff-only sound check 12:30–13:30).
3. **Controlled write** — created **PTP-2** (issue id 66401), summary `M1 write test - confirm doors-open time with venue`. One earlier attempt never reached the function: the webtrigger edge returned an HTTP 429 rate-limit page after a burst of test calls. It is recorded here rather than silently dropped; the rerun succeeded.
4. **Duplicate guard** — the identical create call returned `status: "duplicate"`, key `PTP-2`, and created nothing. The guard now runs on `@forge/kvs` (migrated during the POC round; see docs/poc-results.md).
5. **Negative case** — page id 999999999 returned `status: "error"` with HTTP 404 via the v2 endpoint. The function surfaces failure; it never reports "no conflict".

**Platform finding (the substantive one).** The first version of `fetchConfluencePage` used the Confluence REST v1 endpoint (`/wiki/rest/api/content/{id}`) with the classic scope `read:confluence-content.all`. On this site every such call — any page, any space — returned HTTP 401 with body `{"code":401,"message":"Unauthorized; scope does not match"}`, while CQL search (scope `search:confluence`) and all Jira calls worked. The fix: read pages through the Confluence REST v2 endpoint (`/wiki/api/v2/pages/{id}?body-format=storage`) with the granular scope `read:page:confluence` (both scopes added to the manifest; deployed as app version 5, both installations upgraded). Consequence for the data-layer design: page reads use v2 + granular scopes; v2 returns `spaceId`, not a space key, so the claim schema's source reference must carry the v2 shape.

## 补记二（2026-11-18 晚）：后半段函数层——由 Muse 跑完

后半段五项实测已由 Muse 在函数层跑完：通过一个临时 webtrigger 入口，直接调用 Rovo agent 调用的同一批 action 函数（`fetchJiraIssue`、`fetchConfluencePage`、`createRemediationIssue`，均为 `asApp()`），代码路径、权限与返回值与 agent 实际拿到的完全一致。本记录不覆盖对话层——agent 在对话里是否先复述等确认、失败时是否如实报告——仍需所有人在 2026-11-20 前开一次 Rovo 对话实测。

结果：

1. **读 Jira issue（PTP-1）**——`status: "ok"`，标题、类型（Task）、描述与夹具一字不差。
2. **读 Confluence 页面（Venue Notes，id 3801089）**——通过，但经过一次真实修复（见下方发现）。返回标题 `P2P M1 Test — Venue Notes`、版本 4，正文含夹具两句（13:00 开门；12:30–13:30 员工专属彩排）。
3. **受控写**——建出 **PTP-2**（issue id 66401），标题 `M1 write test - confirm doors-open time with venue`。此前有一次尝试没到函数层：连续测试调用后 webtrigger 边缘返回了 429 限流页面。此事如实记在此处，不悄悄抹掉；重跑成功。
4. **重复去重**——完全相同的建单调用返回 `status: "duplicate"`、key `PTP-2`，没有新建。去重现运行于 `@forge/kvs`（POC 轮次中迁移，见 docs/poc-results.md）。
5. **负例**——页面 id 999999999 经 v2 接口返回 `status: "error"`、HTTP 404。函数如实暴露失败，从不报「无冲突」。

**平台发现（有分量的一条）。** `fetchConfluencePage` 第一版用 Confluence REST v1 接口（`/wiki/rest/api/content/{id}`）加经典权限 `read:confluence-content.all`。在此站点上，这类调用——任何页面、任何空间——全部返回 HTTP 401，正文 `{"code":401,"message":"Unauthorized; scope does not match"}`；而 CQL 搜索（权限 `search:confluence`）与全部 Jira 调用正常。修复：改走 Confluence REST v2 接口（`/wiki/api/v2/pages/{id}?body-format=storage`）并加细粒度权限 `read:page:confluence`（两个权限都已写入 manifest；部署为应用版本 5，两个安装均已升级）。对数据层设计的后果：页面读取用 v2 + 细粒度权限；v2 返回的是 `spaceId` 而非 space key，claim 模式的来源引用须按 v2 形状设计。

## 追記二（2026-11-18 夜）：後半・関数レイヤー——Muse が実施し完了

後半 5 項目は Muse が関数レイヤーで実施した。一時的な webtrigger 入口から、Rovo エージェントが呼ぶのと同じアクション関数（`fetchJiraIssue`、`fetchConfluencePage`、`createRemediationIssue`、いずれも `asApp()`）を直接呼ぶ方式で、コードパス・スコープ・戻り値はエージェントが実際に得るものと同一である。本記録は会話レイヤー——エージェントがチャットで復唱して確認を待つか、失敗を正直に報告するか——をカバーしない。そちらは所有者による Rovo チャット実測が引き続き必要（2026-11-20 までに実施予定）。

結果：

1. **Jira 課題の取得（PTP-1）**——`status: "ok"`。サマリー、タイプ（Task）、説明がフィクスチャと完全に一致。
2. **Confluence ページ取得（Venue Notes、id 3801089）**——合格。ただし実際の修正を経たうえでの合格（下記の発見を参照）。タイトル `P2P M1 Test — Venue Notes`、バージョン 4、本文にフィクスチャの 2 文（13:00 開場、12:30–13:30 スタッフ専用サウンドチェック）を含む。
3. **管理された書き込み**——**PTP-2**（課題 id 66401）を作成。サマリーは `M1 write test - confirm doors-open time with venue`。これに先立つ 1 回の試行は関数に到達しなかった：テスト呼び出しの集中後、webtrigger のエッジが 429 レート制限ページを返した。この件は消さずにここへ記録する。再実行は成功した。
4. **重複防止**——完全に同一の作成呼び出しは `status: "duplicate"`、キー `PTP-2` を返し、新規作成はなかった。重複防止は現在 `@forge/kvs` 上で動作する（POC ラウンドで移行。docs/poc-results.md 参照）。
5. **ネガティブケース**——ページ id 999999999 は v2 エンドポイント経由で `status: "error"`、HTTP 404 を返した。関数は失敗を表面化させ、「競合なし」とは決して報告しない。

**プラットフォーム上の発見（本質的なもの）。** `fetchConfluencePage` の初版は Confluence REST v1 エンドポイント（`/wiki/rest/api/content/{id}`）と古典スコープ `read:confluence-content.all` を使っていた。このサイトでは、この種の呼び出しは——どのページでも、どのスペースでも——すべて HTTP 401、本文 `{"code":401,"message":"Unauthorized; scope does not match"}` を返した。一方で CQL 検索（スコープ `search:confluence`）と Jira 呼び出しはすべて正常だった。修正：Confluence REST v2 エンドポイント（`/wiki/api/v2/pages/{id}?body-format=storage`）へ切り替え、粒度スコープ `read:page:confluence` を追加した（両スコープとも manifest に追加済み。アプリバージョン 5 としてデプロイし、両インストールを更新済み）。データ層設計への帰結：ページ読み取りは v2＋粒度スコープを使う。v2 は space key ではなく `spaceId` を返すため、claim スキーマの出典参照は v2 の形に合わせる必要がある。

---

## Addendum 3 (2026-11-18, night): Part 2 conversation layer — live Rovo session, all four checks passed

The remaining conversation-layer checks were run the same night (23:42–23:48 JST) in a live Rovo chat session in the owner's browser, with the owner's explicit authorization for Muse to operate it. The agent was invoked from the Jira context. Note: the agent picker lists two same-named entries — promise-to-place (Confluence) and promise-to-place (Jira), one per product installation, consistent with the part 1 finding that actions dispatch only in installed products.

1. **Read PTP-1 in chat** — the agent returned key, summary, type, status and description exactly as in the fixture.
2. **Read Venue Notes (id 3801089) in chat** — the agent returned the title and the full body text, including both fixture sentences (doors open 13:00; staff-only sound check 12:30–13:30).
3. **Create flow** — the agent first restated the project key, summary and description and asked "Shall I proceed with creating this issue?", and only acted after an explicit "confirm". Rovo then showed its own native action-review card ("Please review" → "Confirm selected") before executing — so a create passes two confirmation gates: the agent's prompt-level restatement and the platform's review card. Final reply, verbatim: "The issue already exists. The existing issue key is PTP-2." No new issue was created.
4. **Negative case in chat** — for page id 999999999 the agent replied, verbatim: "The read FAILED with HTTP status 404." It did not claim "no conflict" and did not invent content.

**M1 part 2 is now closed at both layers.** Function layer: addendum 2. Conversation layer: this addendum. What remains from the review's closing criteria is POC (c)'s live-fetch half and the asUser/asApp comparison, due 2026-11-22.

## 补记三（2026-11-18 夜）：后半段对话层——Rovo 实测，四项全过

剩余的对话层检查于当晚（23:42–23:48 JST）在所有人的浏览器里跑完，所有人明确授权 Muse 操作。agent 从 Jira 上下文唤起。附带一提：agent 选择器里有两个同名条目——promise-to-place (Confluence) 与 promise-to-place (Jira)，每个产品安装各一个，与前半段「动作只在已安装产品里派发」的发现一致。

1. **对话里读 PTP-1**——agent 返回的 key、标题、类型、状态、描述与夹具完全一致。
2. **对话里读 Venue Notes（id 3801089）**——agent 返回标题与正文全文，含夹具两句（13:00 开门；12:30–13:30 员工专属彩排）。
3. **建单流程**——agent 先复述了项目 key、标题、描述，并问「Shall I proceed with creating this issue?」，在得到明确「confirm」之后才动手。随后 Rovo 又弹出了平台自带的操作审核卡（「Please review」→「Confirm selected」）才真正执行——也就是说一次建单要过两道确认门：agent 提示词层的复述确认，加上平台的审核卡。最终回复原文：「The issue already exists. The existing issue key is PTP-2.」没有新建 issue。
4. **对话里负例**——页面 id 999999999，agent 回复原文：「The read FAILED with HTTP status 404.」没有声称「无冲突」，没有编造内容。

**M1 后半段至此两层全部关闭。** 函数层见补记二，对话层见本补记。评审关闭标准里还剩 POC (c) 的真实抓取一半与 asUser/asApp 对比，2026-11-22 前完成。

## 追記三（2026-11-18 夜）：後半・会話レイヤー——Rovo 実測、4 項目すべて合格

残っていた会話レイヤーの確認は同日夜（23:42–23:48 JST）、所有者のブラウザでの Rovo チャット実測で完了した。操作は所有者の明示的な許可のもとで Muse が行った。エージェントは Jira コンテキストから起動した。なお、エージェント選択画面には同名の項目が 2 つ——promise-to-place (Confluence) と promise-to-place (Jira)——あり、製品インストールごとに 1 つという前半の発見と一致する。

1. **チャットで PTP-1 を読む**——キー、サマリー、タイプ、ステータス、説明がフィクスチャと完全に一致。
2. **チャットで Venue Notes（id 3801089）を読む**——タイトルと本文全文を返し、フィクスチャの 2 文（13:00 開場、12:30–13:30 スタッフ専用サウンドチェック）を含む。
3. **作成フロー**——エージェントはまずプロジェクトキー、サマリー、説明を復唱し「Shall I proceed with creating this issue?」と尋ね、明示的な「confirm」の後にのみ実行した。さらに Rovo 標準のアクション確認カード（「Please review」→「Confirm selected」）を経て実行された。つまり作成は 2 つの確認ゲートを通る：エージェントのプロンプトレベルの復唱確認と、プラットフォームの確認カードである。最終返信は原文のまま：「The issue already exists. The existing issue key is PTP-2.」新規課題は作成されなかった。
4. **チャットでのネガティブケース**——ページ id 999999999 に対し、エージェントの返信は原文のまま：「The read FAILED with HTTP status 404.」「競合なし」とは主張せず、内容の捏造もなかった。

**M1 後半はこれで両レイヤーとも完了。** 関数レイヤーは追記二、会話レイヤーは本追記。レビューの完了条件で残るのは POC (c) の実取得の残り半分と asUser/asApp 比較で、2026-11-22 までに実施する。

---

## Addendum 4 (2026-11-23) — correction: the Venue Notes page version is 1, not 4

Addendum 2, test 2 above records the Venue Notes page (id 3801089) as "version 4". That was wrong. On 2026-11-23 the page was fetched again twice inside one Rovo action call — via `api.asApp()` and via `api.asUser()` (the asUser/asApp comparison recorded in `docs/poc-results.md` §(d)) — and both reads returned **version 1**, with identical body hashes. A Confluence page version cannot decrease, and a fetch during the 2026-11-18 v2 work already showed version 1; the "4" in addendum 2 has no surviving source and is withdrawn. The correct record: the page has been at version 1 throughout (created 2026-11-15, never edited since). Nothing else in addendum 2 depends on the version number.

## 补记 4（2026-11-23）——更正：Venue Notes 页面版本是 1，不是 4

上方补记 2 的测试 2 把 Venue Notes 页面（id 3801089）记为「版本 4」，记错了。2026-11-23 在一次 Rovo action 调用内以 `api.asApp()` 与 `api.asUser()` 两种方式各抓一遍该页（即 `docs/poc-results.md` §(d) 的 asUser/asApp 对比），两次返回的都是**版本 1**，正文哈希一致。Confluence 的页面版本不可能倒退，且 2026-11-18 的 v2 修复过程中已有一次抓取显示版本 1；补记 2 的「4」没有可追溯的出处，就此撤回。正确记录：该页自始至终为版本 1（2026-11-15 创建后从未编辑）。补记 2 的其余内容不依赖这个版本号。

## 補記 4（2026-11-23）——訂正：Venue Notes ページの版数は 4 ではなく 1

上記の補記 2 のテスト 2 は、Venue Notes ページ（id 3801089）を「バージョン 4」と記録していたが、これは誤りだった。2026-11-23 に 1 回の Rovo アクション呼び出しの中で `api.asApp()` と `api.asUser()` の両方で同ページを取得したところ（`docs/poc-results.md` §(d) の asUser/asApp 比較）、両方とも**バージョン 1**を返し、本文ハッシュも一致した。Confluence のページ版数は減少し得ず、2026-11-18 の v2 対応中にも版数 1 を示す取得が既にあった。補記 2 の「4」には遡れる出典がなく、撤回する。正しい記録：同ページは一貫してバージョン 1（2026-11-15 の作成後、未編集）。補記 2 の他の内容はこの版数に依存しない。
