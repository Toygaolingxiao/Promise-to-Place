# Session report — 2026-11-18 evening (Promise to Place)

One line: M1 is fully closed at both layers, two of the three POCs are measured and the third is measured on both halves, and the design survived two rounds of independent review with its errata confirmed by the owner. What remains is small and dated.

## Done tonight

- Data-layer design v0.2 errata absorbed (nine points from the follow-up review) and confirmed as final by the owner, including: user-selected scope as default, the adversarial gate at 10 per category to unlock development and 20 per category to unlock the word "confirmed", over-unknown reported only paired with extraction recall.
- Developer adversarial set v1 filed (`evals/adversarial-v1.md`, 6 categories × 10).
- M1 part 2 log audit written into `docs/m1-results.md` — the honest record of what the earlier live tests did and did not run.
- M1 part 2 function layer run and passed (5/5), then the conversation layer run in a live Rovo session with the owner's authorization and passed (4/4). M1 part 2 is closed; it had been scheduled for 2026-11-20.
- POC (a) resumption and POC (b) KVS index measured; POC (c) measured function-side and live.
- Two platform findings fixed on the spot: Confluence v1 content reads fail with 401 "scope does not match" on this site (moved to REST v2 + granular scope), and the dedupe guard's deprecated `storage` dependency (migrated to `@forge/kvs`).

## Measured numbers

- Resumption: a seeded 50-page run advanced unaided, one 10-page chunk per scheduled tick — 367 ms and 679 ms per chunk step. Paired firings (~36 s apart, one reading stale state) were observed, so chunk advance must be idempotent and single-writer safe.
- KVS: writes ≈ 48 ms each; entity-index readback ≈ 36 ms per claim record; prefix scan via `kvs.query()` fails on the installed version — the engine keeps its own registry keys.
- Capacity: 50 fixture pages processed in one invocation in 1,601 ms (≈ 32 ms/page). Live Confluence fetch: 18/18 HTTP 200, average 183–191 ms per page. Live Jira fetch: unbounded JQL is rejected (HTTP 400) by the new search endpoint; bounded JQL with cursor pagination returned 200 issues in 4 pages, average 299 ms per page, no product-side 429s.

## Reviewer status

The reviewer's follow-up accepted the log-audit record (closing criterion 1 settled by the record route) and the v0.2 errata in substance. Two of her PRs await the owner's decision: PR #3, a reviewer-authored holdout adversarial set (6 × 10, combinatorial traps, planted real conflicts in negative categories, no-tuning discipline), and PR #2, a battle plan (W1 close M1 + POCs, W2 scenario A end to end, feature freeze 2026-12-19, submit on the evening of 2026-12-22). Her §14 lists eight owner decisions; the three §17 items were settled by the owner tonight, and four remain (weekly hours, budget cap, repo-to-public timing, Devpost team membership).

## Open items

- asUser/asApp comparison (owner: Muse, by 2026-11-22). Method: inspect the action payloads already logged during tonight's live session for the user-identity context, then run one asUser variant fetch and compare against the asApp results.
- POC harness removal and app-code reconciliation into the repo (owner: Muse, by 2026-11-22, after the comparison).
- PR #2 / PR #3 merge decisions (owner: the project owner).

## Next

After the POC closes: scenario A end to end on the v0.2 design (fetch → structural chunking → quote-verified claims → deterministic check → evidence cards, cards delivered the same week as the engine). The holdout set is the gate before scenarios B and C. Feature freeze 2026-12-19; submission by the evening of 2026-12-22 (deadline 2026-12-23 05:00 JST).

---

# 会话报告——2026-11-18 晚（Promise to Place）

一句话：M1 两层全部关闭；三项 POC 里两项测完、第三项两半都测完；设计经过两轮独立评审、补记已经所有人定版。剩下的事不多，都有日期。

## 今晚完成

- 数据层设计 v0.2 补记吸收了复审的九条，并经所有人定版，包括：默认用户选定范围；对抗集 10 例/类解锁开发、20 例/类才解锁「confirmed」字样；over-unknown 只能与召回率成对报告。
- 开发方对抗集 v1 落盘（`evals/adversarial-v1.md`，六类 × 10）。
- M1 后半段日志核查写入 `docs/m1-results.md`——早先实测到底跑了什么、没跑什么，诚实记录在案。
- M1 后半段函数层实测通过（5/5），随后在所有人授权下于真实 Rovo 对话里跑完对话层（4/4）。M1 后半段关闭；原定日期是 2026-11-20。
- POC (a) 续跑与 (b) KVS 索引已测；(c) 函数侧与真实抓取两侧都已测。
- 两个平台问题当场修复：Confluence v1 读页面在此站点全数 401「scope does not match」（已改走 REST v2 + 细粒度权限）；去重保护依赖的旧 `storage` 已被新版移除（已迁到 `@forge/kvs`）。

## 实测数字

- 续跑：种子 run（50 页）无人干预自行推进，每 tick 一块 10 页，步时 367 ms 与 679 ms。观察到成对触发（间隔约 36 秒、一次读到旧状态），故块推进必须幂等且单写者安全。
- KVS：写约 48 ms/次；实体索引回读约 36 ms/条；当前版本的 `kvs.query()` 前缀扫描不可用——引擎须自维护登记键。
- 容量：一次调用处理 50 个夹具页共 1,601 ms（约 32 ms/页）。真实 Confluence 抓取：18/18 全部 HTTP 200，平均 183–191 ms/页。真实 Jira 抓取：新搜索接口拒绝无界 JQL（HTTP 400）；带界 JQL 游标分页 4 页取回 200 个 issue，平均 299 ms/页，产品侧无 429。

## 评审状态

评审方复审已接受日志核查记录（关闭标准第 1 条按「补记录」销账）与 v0.2 补记的实质内容。她的两个 PR 等待所有人决定：PR #3 是审核方出题的留出对抗集（六类 × 10，组合陷阱，否定类中埋真冲突，禁止针对性调参）；PR #2 是作战计划（W1 关 M1 与 POC，W2 做穿场景 A，2026-12-19 功能冻结，2026-12-22 晚提交）。其第 14 节列了八项待所有人拍板的事：§17 三项今晚已定，另四项待定（每周投入、预算上限、仓库转公开时间点、Devpost 是否加团队成员）。

## 未完事项

- asUser/asApp 对比（负责人：Muse，2026-11-22 前）。方法：先查今晚实测已记录的 action payload 里的用户身份上下文，再跑一次 asUser 版抓取与 asApp 结果对比。
- POC 脚手架拆除与 app 代码收进仓库对齐（负责人：Muse，2026-11-22 前，对比测完之后）。
- PR #2 / PR #3 的合并决定（负责人：项目所有人）。

## 下一步

POC 关闭后：按 v0.2 设计把场景 A 整条链做穿（抓取 → 结构分块 → 带原文引用的 claim → 确定性检查 → 证据卡，证据卡与引擎同周交付）。留出集是碰场景 B、C 之前的门。功能冻结 2026-12-19；2026-12-22 晚提交（截止 2026-12-23 05:00 JST）。

---

# セッションレポート——2026-11-18 夜（Promise to Place）

一行で：M1 は両レイヤーとも完了。POC 3 件のうち 2 件は測定済み、3 件目も両半分を測定済み。設計は独立レビュー2 ラウンドを経て、追記が所有者に確定された。残件は少なく、全てに日付がある。

## 今夜の完了分

- データ層設計 v0.2 追記が再レビューの 9 点を吸収し、所有者に定版として確認された。内容には次を含む：既定はユーザーが選んだ範囲、対抗集は 10 件/カテゴリで開発を解錠し 20 件/カテゴリで「confirmed」の使用を解錠、over-unknown は再現率と対にしてのみ報告。
- 開発側対抗集 v1 を保存（`evals/adversarial-v1.md`、6 カテゴリ × 10）。
- M1 後半のログ監査を `docs/m1-results.md` に記録——以前の実測が何を実行し何を実行しなかったかの正直な記録。
- M1 後半の関数レイヤー実測に合格（5/5）。続いて所有者の許可のもと実 Rovo チャットで会話レイヤーを実施し合格（4/4）。M1 後半は完了。当初予定は 2026-11-20 だった。
- POC (a) 継続実行と (b) KVS 索引を測定。(c) は関数側と実取得の両方を測定。
- プラットフォームの問題 2 件をその場で修正：Confluence v1 のページ読み取りはこのサイトでは全件 401「scope does not match」（REST v2＋粒度スコープへ移行）。重複防止が依存していた旧 `storage` は新バージョンで削除済み（`@forge/kvs` へ移行）。

## 測定値

- 継続実行：シードした 50 ページの run が無操作で前進し、1 tick に 10 ページのチャンクを処理。ステップ時間は 367 ms と 679 ms。対発火（約 36 秒間隔、一方が古い状態を読む）が観測されたため、チャンク前進は冪等かつ単一ライター安全でなければならない。
- KVS：書き込み約 48 ms/件、エンティティ索引の読み戻し約 36 ms/件。導入済みバージョンでは `kvs.query()` の前方一致スキャンは使えない——エンジンは自前の登録キーを保持する。
- 容量：1 回の呼び出しでフィクスチャ 50 ページを 1,601 ms（約 32 ms/ページ）。実際の Confluence 取得：18/18 が HTTP 200、平均 183–191 ms/ページ。実際の Jira 取得：新しい検索エンドポイントは無制限 JQL を拒否（HTTP 400）。範囲付き JQL とカーソルページングで 4 ページ 200 件の課題を取得、平均 299 ms/ページ、製品側の 429 はなし。

## レビュー状況

レビュアーの再レビューは、ログ監査記録（完了条件 1 は「記録」ルートで精算）と v0.2 追記の実質を受け入れた。彼女の PR 2 件が所有者の判断待ち：PR #3 はレビュー側出題の留出対抗集（6 × 10、組合せの罠、否定カテゴリに埋めた実競合、対象チューニング禁止の規律）。PR #2 は作戦計画（W1 で M1 と POC を完了、W2 でシナリオ A を貫通、2026-12-19 機能凍結、2026-12-22 夜に提出）。第 14 節の所有者判断 8 件のうち、§17 の 3 件は今夜確定し、残り 4 件（週間投入、予算上限、リポジトリ公開の時期、Devpost のチームメンバー）は未定。

## 未完事項

- asUser/asApp 比較（担当：Muse、2026-11-22 まで）。方法：今夜の実測で記録済みのアクション payload からユーザー識別コンテキストを確認し、asUser 版の取得を 1 回実行して asApp の結果と比較する。
- POC ハーネスの撤去とアプリコードのリポジトリへの整合（担当：Muse、2026-11-22 まで、比較の後）。
- PR #2 / PR #3 のマージ判断（担当：プロジェクト所有者）。

## 次の一手

POC 完了後：v0.2 設計でシナリオ A を貫通させる（取得 → 構造チャンク化 → 原文引用つき claim → 決定性チェック → 証拠カード。カードはエンジンと同週に納品）。留出集はシナリオ B、C に触れる前の門。機能凍結は 2026-12-19、提出は 2026-12-22 夜（締切 2026-12-23 05:00 JST）。
