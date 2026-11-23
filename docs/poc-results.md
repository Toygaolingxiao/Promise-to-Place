# POC results — data-layer design v0.2 §10 (first round, 2026-11-18)

Status: POC round complete — (a), (b), (c) and the asUser/asApp comparison all measured. The comparison landed on 2026-11-23, one day past the 2026-11-22 due date; the slip is recorded here rather than backdated. The temporary harness was removed from the app after these numbers were recorded. Harness: temporary `pocHarness` webtrigger + `pocTick` scheduled trigger added to the app (development environment, app version 4.1.0), to be removed after the POC concludes. Platform facts from Atlassian's docs: the module is `scheduledTrigger` (intervals fiveMinute/hour/day/week, first fire about 5 minutes after deployment); scheduled-trigger functions can run up to 900 s when `timeoutSeconds` is set, vs the 25 s default cap for ordinary invocations.

## (a) Run resumption — engine exists

- A `scheduledTrigger` at `fiveMinute` fired on its own after deployment (tick counter in KVS incremented without any user action) and persists state across invocations.
- Seeded run: 50 pages, chunk size 10 per tick. Log evidence (`forge logs`, 2026-11-18): tick count=2 at 13:08:53Z advanced the run +10 pages to next=10/50 in 367 ms; tick count=3 at 13:14:48Z advanced it +10 more to next=20/50 in 679 ms. The run advances unaided, one chunk per tick.
- Paired-firing observation: each cycle shows two firings about 36 s apart — the first reports "no active run", the second advances the run. This is consistent with both product installations (Jira and Confluence) hosting the trigger against shared KVS state, with one firing reading stale state; the mechanism was not isolated further in this round. Design consequence, recorded as a constraint: chunk advance must be idempotent and single-writer safe, because duplicate or stale ticks do occur.
- Conclusion: the "checkpoint + scheduled trigger" engine is viable. A 50-page run completes in about 25 minutes of wall clock at fiveMinute × 10 pages; chunk size is the tuning knob, and `timeoutSeconds` headroom (up to 900 s) is large compared with the measured per-chunk step time.

## (b) KVS entity index — viable via index keys; no keyspace scan

Measured 2026-11-18 (single run, development environment):
- Writes: 72 keys (60 claim records + 12 entity index keys) in 3,470 ms ≈ 48 ms per write.
- Read-after-write: a fresh key was readable in the same invocation immediately after `set` (rawImmediate=true in this run). One observation, not a consistency guarantee — the design must still tolerate eventual consistency, but the feared "just-written claim is invisible" did not occur here.
- Entity index readback: entity → claimIds key, then 5 claim records fetched in 182 ms total ≈ 36 ms per read. At v1 scale (200 issues / a few hundred claims), a full claim reload is on the order of seconds.
- **Prefix scan failed**: `kvs.query()` with a `BEGINS_WITH` key condition returned "Provided request body is invalid" on the installed @forge/kvs version. Design consequence: the engine must not rely on scanning the keyspace. It must maintain its own registry keys (run manifest listing chunkIds / entityIds) and iterate those — which the seeded-run pattern already does.

## (c) Capacity — function-side numbers only, so far

- Burst test: one invocation processed 50 fixture pages (1,200-char body + one KVS write each) in 1,601 ms ≈ 32 ms per page — far inside even the 25 s default invocation cap.
- Live Confluence fetch (2026-11-18, later the same night): the site's 6 real pages fetched 3 times each via the v2 endpoint — 18/18 HTTP 200, no errors, average 183–191 ms per fetch across two runs. A 50-page scope is therefore roughly 10 s of fetch time at sequential pace, before chunking and extraction.
- Live Jira fetch: the new `/rest/api/3/search/jql` endpoint rejects unbounded JQL with HTTP 400 ("Unbounded JQL queries are not allowed here") — the engine must always scope its queries, which matches the user-selected-scope design. With a bounded JQL (`created >= '2020-01-01'`), cursor pagination (`nextPageToken`) returned 4 pages × 50 = 200 issues, all HTTP 200, average 299 ms per page. No 429s were observed from the product APIs at this pace; the only 429s seen all night were at the webtrigger edge under bursty test calls.
- Still open: cost metering only (Forge usage in development is not billed per call; nothing to measure yet).

## (d) asUser vs asApp — measured 2026-11-23

Method: a temporary action fetched the M1 fixtures (Confluence page 3801089 and Jira issue PTP-1) twice inside one user-invoked Rovo action call — once via `api.asApp()`, once via `api.asUser()` — and returned identity context, HTTP statuses, the page version, and a hash of the stripped page body.

- Identity: the action payload's `context` object carries `accountId` (present; the site owner's), plus `cloudId`, `agentId`, `moduleKey` and `userAccess`. The §4 storage-isolation key (site × Atlassian accountId) therefore has its required input — the design no longer depends on an assumption here.
- Confluence page: asApp HTTP 200 in 873 ms, asUser HTTP 200 in 459 ms. Same title, same version (1), same body length (315 chars) and identical body hash — content match confirmed.
- Jira issue PTP-1: asApp HTTP 200 in 381 ms, asUser HTTP 200 in 208 ms, same summary.
- Limit, stated plainly: this site has a single user with full access, so no permission differential could be observed — the test proves asUser works and returns identical content for content the user may see; it cannot show what asUser refuses. Design consequence: reads may run asUser so a user only ever sees what their own permissions allow, and §4's re-verification-before-showing-a-quote rule stays as the guard for the asApp path.

## Side fix landed during the POC

`npm install @forge/kvs` pulled an @forge/api version in which the deprecated `storage` export no longer exists; the M1 dedupe guard used it and would have failed at runtime. The guard was migrated to `@forge/kvs` (`kvs.get`/`kvs.set`, same keys) and redeployed clean (lint: no issues, app version 4.1.0, both installations upgraded to version 4). This closes the storage-choice question in favour of KVS by necessity, not just preference.

---

# POC 结果——数据层设计 v0.2 §10（第一轮，2026-11-18）

状态：POC 本轮全部测完——(a)(b)(c) 与 asUser/asApp 对比均已出数。对比于 2026-11-23 完成，晚于 2026-11-22 期限一天；逾期如实记在此处，不回填日期。数字记录完毕后，临时脚手架已从应用拆除。手段：给应用临时加了 `pocHarness` webtrigger 与 `pocTick` 定时触发器（development 环境，应用版本 4.1.0），POC 结束后拆除。平台事实（Atlassian 官方文档）：模块名是 `scheduledTrigger`，间隔 fiveMinute/hour/day/week，部署后约 5 分钟首次触发；定时触发的函数在设置 `timeoutSeconds` 后最长可跑 900 秒，普通调用默认上限 25 秒。

## (a) 续跑——发动机存在

- `fiveMinute` 的 `scheduledTrigger` 在部署后自行触发（KVS 中的计数器在无人操作时自增），且状态跨调用持久。
- 种子 run：50 页，每 tick 处理 10 页。日志实据（`forge logs`，2026-11-18）：tick count=2 于 13:08:53Z 推进 +10 页至 next=10/50，步时 367 ms；tick count=3 于 13:14:48Z 再推进 +10 页至 next=20/50，步时 679 ms。run 无人干预自行推进，每 tick 一块。
- 成对触发观察：每个周期有两次触发，间隔约 36 秒——第一次报「无活动 run」，第二次推进 run。这与两个产品安装（Jira 与 Confluence）共用同一 KVS 状态、其中一次读到旧状态的现象一致；本轮未进一步隔离机制。设计约束（记下）：块推进必须幂等且单写者安全，因为重复/过期 tick 确实会发生。
- 结论：「落状态 + 定时触发」这台发动机成立。50 页 run 按 fiveMinute × 10 页约 25 分钟跑完；每块步时远小于 `timeoutSeconds` 的 900 秒上限，块大小是可调参数。

## (b) KVS 实体索引——靠索引键可行；键空间扫描不可用

2026-11-18 实测（单次，development 环境）：
- 写入：72 个键（60 条 claim + 12 个实体索引键）共 3,470 ms，约 48 ms/次。
- 写后读：新键在同一次调用内 `set` 后立即 `get` 成功（本次 rawImmediate=true）。这只是一次观察，不构成一致性保证——设计仍须容忍最终一致性，但担心的「刚写的 claim 读不到」本次没有发生。
- 索引回读：entity → claimIds 取键后，5 条 claim 共 182 ms，约 36 ms/次。按 v1 规模（200 issue、数百条 claim）全量回读是秒级。
- **前缀扫描失败**：`kvs.query()` 的 `BEGINS_WITH` 键条件在当前 @forge/kvs 版本返回「Provided request body is invalid」。设计结论：引擎不得依赖扫描键空间，必须自维护登记键（run 清单列出全部 chunkId/entityId）并按登记迭代——种子 run 的模式正是这样做的。

## (c) 容量——目前只有函数侧数字

- Burst 测试：一次调用处理 50 个夹具页（1,200 字正文 + 每页一次 KVS 写）共 1,601 ms，约 32 ms/页，远在 25 秒默认上限内。
- 真实 Confluence 抓取（2026-11-18 当晚稍后）：本站 6 个真实页面经 v2 接口各抓 3 次——18/18 全部 HTTP 200、无错误，两轮平均每页 183–191 ms。按此推算，50 页范围顺序抓取约 10 秒（分块、抽取之前）。
- 真实 Jira 抓取：新接口 `/rest/api/3/search/jql` 对无界 JQL 直接返回 HTTP 400（"Unbounded JQL queries are not allowed here"）——引擎必须永远带范围查询，这与「用户选定范围」的设计正好一致。带界 JQL（`created >= '2020-01-01'`）用游标分页（`nextPageToken`）取回 4 页 × 50 = 200 个 issue，全部 HTTP 200，平均 299 ms/页。这个节奏下产品 API 侧没有出现 429；当晚出现的 429 全部在 webtrigger 边缘、由密集测试调用引起。
- 未测：只剩费用计量（development 环境下 Forge 调用不按次计费，暂无可测之物）。

## (d) asUser 与 asApp 对比——2026-11-23 实测

方法：临时 action 在一次用户触发的 Rovo action 调用内，把 M1 夹具（Confluence 页面 3801089 与 Jira issue PTP-1）以 `api.asApp()` 和 `api.asUser()` 各抓一遍，返回身份上下文、HTTP 状态、页面版本与正文（去标签后）的哈希。

- 身份：action payload 的 `context` 对象带 `accountId`（存在，为站点所有人本人），另有 `cloudId`、`agentId`、`moduleKey`、`userAccess`。§4 的存储隔离键（站点 × Atlassian accountId）所需的输入成立——设计在这一点上不再依赖假设。
- Confluence 页面：asApp HTTP 200、873 ms；asUser HTTP 200、459 ms。标题相同、版本相同（1）、正文长度相同（315 字）、正文哈希一致——内容吻合确认。
- Jira issue PTP-1：asApp HTTP 200、381 ms；asUser HTTP 200、208 ms，标题相同。
- 局限如实说明：本站只有一个拥有全部权限的用户，测不出权限差异——本测试证明的是 asUser 可用、且对用户有权看的内容返回完全一致；它证明不了 asUser 会拒绝什么。设计结论：读取可走 asUser，让用户永远只看到自己权限内的内容；asApp 路径继续以 §4「展示引文前复验权限」为防线。

## POC 过程中顺带落地的修复

`npm install @forge/kvs` 拉到的 @forge/api 新版本已移除被弃用的 `storage` 导出；M1 的去重保护正用它，运行时会失败。已把去重保护迁到 `@forge/kvs`（`kvs.get`/`kvs.set`，键不变）并干净重部署（lint 无问题，应用版本 4.1.0，两个安装均已升级到版本 4）。存储选型之争由此以 KVS 定版——是被现实推定的，不只是偏好。

---

# POC 結果——データ層設計 v0.2 §10（第 1 ラウンド、2026-11-18）

状態：POC 本ラウンドは全件測定済み——(a)(b)(c) と asUser/asApp 比較のすべてに数値が出た。比較は 2026-11-23 に完了し、期限 2026-11-22 を 1 日超過した。超過はここに明記し、日付は遡らない。数値の記録後、一時ハーネスはアプリから撤去した。手段：アプリに一時的な `pocHarness` webtrigger と `pocTick` スケジュールトリガーを追加（development 環境、アプリバージョン 4.1.0）。POC 終了後に撤去する。プラットフォーム事実（Atlassian 公式ドキュメント）：モジュール名は `scheduledTrigger`、間隔は fiveMinute/hour/day/week、デプロイ後約 5 分で初回発火。スケジュールトリガーの関数は `timeoutSeconds` 設定時最大 900 秒、通常呼び出しの既定上限は 25 秒。

## (a) 継続実行——エンジンは存在する

- `fiveMinute` の `scheduledTrigger` がデプロイ後に自律発火し（KVS のカウンタが無操作で増加）、状態は呼び出しをまたいで保持された。
- シード run：50 ページ、1 tick あたり 10 ページ。ログ実績（`forge logs`、2026-11-18）：tick count=2 が 13:08:53Z に +10 ページ進めて next=10/50（367 ms）、tick count=3 が 13:14:48Z にさらに +10 ページで next=20/50（679 ms）。run は無操作で 1 tick に 1 チャンクずつ前進する。
- 対発火の観測：各周期に約 36 秒間隔で 2 回の発火があり、1 回目は「アクティブな run なし」、2 回目が run を進める。両製品インストール（Jira と Confluence）が同じ KVS 状態に対してトリガーを保持し、一方が古い状態を読んだ形と整合するが、機構の切り分けは本ラウンドでは行っていない。設計上の制約として記録：重複／陳腐化した tick は実際に起きるため、チャンク前進は冪等かつ単一ライター安全でなければならない。
- 結論：「状態を落としてスケジュールトリガーで前進」方式は成立する。50 ページ run は fiveMinute × 10 ページで約 25 分。1 チャンクの処理時間は 900 秒上限に対して十分小さい。

## (b) KVS エンティティ索引——索引キー方式は可、キースペース走査は不可

2026-11-18 実測（単回、development 環境）：
- 書き込み：72 キー（claim 60 件＋エンティティ索引 12 件）で 3,470 ms、約 48 ms/件。
- 書き込み直後の読み取り：新規キーは同一呼び出し内で `set` 直後に `get` 成功（今回 rawImmediate=true）。1 回の観測であり一貫性の保証ではないが、懸念された「書いた直後の claim が読めない」は今回は起きなかった。
- 索引読み戻し：entity → claimIds の取得後、claim 5 件で計 182 ms、約 36 ms/件。v1 規模（issue 200 件、claim 数百件）の全件読み戻しは秒オーダー。
- **前方一致スキャンは失敗**：`kvs.query()` の `BEGINS_WITH` キー条件は、導入済み @forge/kvs バージョンで「Provided request body is invalid」を返した。設計上の結論：エンジンはキースペース走査に依存せず、自前の登録キー（run マニフェストに全 chunkId/entityId を列挙）を保持してそれを反復しなければならない。

## (c) 容量——現時点では関数側の数値のみ

- Burst テスト：1 回の呼び出しでフィクスチャ 50 ページ（1,200 字本文＋ページごとに KVS 書き込み 1 回）を 1,601 ms、約 32 ms/ページ。25 秒の既定上限に十分収まる。
- 実際の Confluence 取得（2026-11-18 同日夜）：このサイトの実ページ 6 件を v2 エンドポイントで各 3 回取得——18/18 すべて HTTP 200、エラーなし、2 ラウンド平均で 1 件あたり 183–191 ms。50 ページ範囲なら逐次取得で約 10 秒（チャンク化／抽出の前）。
- 実際の Jira 取得：新しい `/rest/api/3/search/jql` エンドポイントは無制限 JQL を HTTP 400 で拒否する（"Unbounded JQL queries are not allowed here"）——エンジンは常に対象範囲を指定しなければならず、「ユーザーが範囲を選ぶ」設計と一致する。範囲付き JQL（`created >= '2020-01-01'`）ではカーソルページング（`nextPageToken`）で 4 ページ × 50 件 = 200 件の課題を取得、すべて HTTP 200、平均 299 ms/ページ。このペースでは製品 API 側の 429 は観測されなかった。当夜の 429 はすべて、テスト呼び出しの集中による webtrigger エッジ側のものだった。
- 未測定：費用計測のみ（development 環境では Forge の呼び出しは従量課金されず、現時点では測る対象がない）。

## (d) asUser と asApp の比較——2026-11-23 実測

方法：一時アクションが、ユーザーが起動した 1 回の Rovo アクション呼び出しの中で M1 フィクスチャ（Confluence ページ 3801089 と Jira 課題 PTP-1）を `api.asApp()` と `api.asUser()` で 1 回ずつ取得し、識別コンテキスト、HTTP ステータス、ページ版数、正文（タグ除去後）のハッシュを返した。

- 識別：アクション payload の `context` オブジェクトには `accountId`（存在、サイト所有者本人）のほか `cloudId`、`agentId`、`moduleKey`、`userAccess` が含まれる。§4 の保存分離キー（サイト × Atlassian accountId）に必要な入力が成立し、この点で設計は仮定に依存しなくなった。
- Confluence ページ：asApp は HTTP 200・873 ms、asUser は HTTP 200・459 ms。タイトル同一、版数同一（1）、本文長同一（315 字）、本文ハッシュ一致——内容の一致を確認。
- Jira 課題 PTP-1：asApp は HTTP 200・381 ms、asUser は HTTP 200・208 ms。要約は同一。
- 限界を明記する：このサイトのユーザーは全権限を持つ 1 人だけであり、権限差は観測できなかった。本テストが証明するのは、asUser が動作し、ユーザーが閲覧できる内容については完全に同一の内容を返すことであり、asUser が何を拒否するかは証明できない。設計上の帰結：読み取りは asUser で行い、ユーザーは常に自分の権限内の内容だけを見る。asApp 経路については §4 の「引用表示前の権限再検証」が引き続き防線となる。

## POC 中に判明し、その場で直した問題

`npm install @forge/kvs` で入った @forge/api 新バージョンでは、非推奨の `storage` エクスポートが削除されていた。M1 の重複防止はそれを使っており、実行時に失敗するところだった。重複防止を `@forge/kvs`（`kvs.get`/`kvs.set`、キーは不変）へ移行し、クリーンに再デプロイした（lint 問題なし、アプリバージョン 4.1.0、両インストールともバージョン 4 へ更新済み）。ストレージ選定はこれで KVS に確定——好みではなく現実による確定である。
