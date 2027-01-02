# 引き継ぎ書 — PhronisisCode

## この文書の性質

本ファイルは PhronisisCode の運用要約と引き継ぎを担う。
PhronisisCore の handover.md から分岐した軽量版であり、独立して進化する。

## 構成

```
.opencode/rules/phronisis_code.md  # 憲章 v1.0
opencode.json                       # 6神プール+hayato+yuna（プール。常時全起動しない）
shared/phronisis_code/              # 本体（orchestration_flow_code.md + agents/ + protocol/）
knowledge/                          # 軽量知識ベース（handover.md / conductor_profile_lite.md / decisions/ / session_log/ / code_knowledge/）
tasks/                              # タスクワークスペース（_template/brief.md plan.md log.md + deep_thought.md は実行時に生成）
hooks/                              # pre-commit/pre-push + python_run.sh/utf8_check.py/handover_check.py
```

## 環境定義

| ホスト名 | 環境 | 備考 |
|---------|------|------|
| DESKTOP-QCLBNKI | 開発拠点 | 初期構築端末 |
| BUF-STMarketingnoMacBook-Air.local | Mac (macOS Tahoe / arm64) | homebrew 5.1.11, python 3.12.14, git 2.54.0, gh 2.98.0, opencode-desktop 1.18.25, Code 検証済み (5/5 PASS) |
| PC122-00290 | Windows 11 Pro 24H2 / 会社PC | python 3.13.5, git 2.54.0.windows.1, rclone 1.74.1, node 22.17.0, OpenCode.exe 1.18.25, PhronisisCore 併存, Code 検証済み (5/5 PASS 2026-09-01), gh未導入（git credentialでpush可）, hooks=bash via Git for Windows |
| LAPTOP-VO3C74SH | Windows 11 Home 26300 / 個人端末（常時稼働・RDPホスト） | python 3.11.1, git 2.54.0.windows.1, node 24.15.0, opencode 1.18.34, agy, playwright, crawl4ai, rclone 1.74.0. 会社端末ではない（本家PhronisisCore側handoverに環境詳細あり） |

## セッションログ（要約）

| 日付 | トピック | 要約 |
|------|---------|------|
| 2026-08-23 | PhronisisCode創設 | PhronisisCoreから分岐。6神プール/L2.5維持/Hayatoゲート4点チェック/再アンカー機構を設計。Hayatoレビュー9本→6点補正、深層思考で軽さは判断回数と検証。独立進化方針で確定。 |
| 2026-08-23 | 大規模レビュー+修正 | 6視点レビュー（Gaia/Hermes/Daedalus/Metis/Yuna/Hayato）でP0 3点（パス/ hooks/ 6神profile）を検出。深層思考でfast-pathとdrift自動化を見送り7点に絞って修正。Hayato二巡目で残BLOCK（utf8_check/テンプレート残骸）を検出し再修正。 |
| 2026-10-06 | Orca駆動版（Orca導線＋クイズ リッチWeb UI版） | `docs/orca/README.md`（任意のOrca導線）＋AGENTS.mdに1行導線。実タスク=クイズのリッチWeb UI版をworker（opencode）がフルフロー＋Hayatoゲートで完走（flow_test 36/36・実agy E2E）。追いで起動bat/README/exe手順を追加。Core側のKaiがOrca経由でworkerを駆動（モード2）。モードの理解はCoreの `knowledge/decisions/phronisiscode_orca_two_modes.md`。詳細 `knowledge/session_log/20261006_orca_driven.md` |
| 2026-11-10 | 本家ネット探索モジュール移植 | Coreのscripts/を精査し、web_fetch.py / x_thread.py / note_fetch.py の3本を移植。multimodal_ingest.py は agy.md 等5箇所の破棄決定に反し、そのままでは動作しない（.env無し・google.genai未導入・missions/無し）ため据え置き。x_thread の使用条件はスクリプト冒頭＋knowledge/code_knowledge/web_research.md の両方に明文保持。Yuna/Hayato の三角形で範囲を精査。task: tasks/261110_web_modules_port |
| 2026-11-10 | note_extract_gas.py 追補移植 | 本家 commit eeada168 の note.com抽出CLI（GASプロキシ経由・BeautifulSoup）を追加移植。URL検証を host allowlist（https・note.com / www.note.com）に強化、--out をリポジトリ内に制限。note.com取得の既定は本CLI、note_fetch.py は退場先。task: tasks/261110_note_extract_gas |
| 2026-11-10 | モコ⇔Kai(Code) 手紙回線 開設 | 本家 moko-kai と並列の回線を Box moko-code に。本家橋をコピーし Code 向け適応（別鍵・別 state・from=code・通知文）。条約付録D（案）で開発依頼を信頼着手（push 可）。Core 側は厳禁。task: tasks/261110_moko_code |
| 2026-11-10 | モコ回線で開発依頼2件を完走 | 付録D初回（パズルゲーム・minesweeper.html）と第2回（お助け探知機・minesweeper_v2.html）を納品・検品合格。v1は残り爆弾表示の修正込み。task: tasks/261110_puzzle_game, tasks/261110_minesweeper_v2 |
| 2026-11-11 | DSH bridge 取込 | 本家の dsh_*.py 4本を Code に移植。トークン検出を現行ランチャー（LOCALAPPDATA配下）に適応。dsh_check.py で実地確認。task: tasks/261111_dsh_bridge |
| 2026-12-31 | VZfitブラウザサイクリング改善（追加15〜23） | CAD70ローカルブリッジ（リロード後自動再接続）、Valhalla幹線優先ルーティング、シナリオ54本（片道36＋往復18・roundTrip保持）、走行ズーム14〜25、駅/バス停の地図ラベル＋案内板、上り坂速度の平方根緩和、走行状態のクイックセーブ/ロード、macOS向けKai実行手順（MAC_SETUP.md＋cad70_bridge.command）を実装。テスト174件/19ファイル・typecheck/build/ヘルスチェック5/5 PASS、各HayatoゲートPASS。詳細 `knowledge/session_log/20261231_vzfit_cycling.md` |
| 2026-12-31 | PhronisisCode版SC（セッションコミット）手順の整備 | CoreのSC手順を読取参考にCode向けSCを `shared/phronisis_code/protocol/session_commit_protocol.md` に新設（タスク完了ごと＋明示指示、session_log毎回必須・短縮可、docs-only SCコミット、Core機構の見送りと再検討条件）。`hooks/handover_check.py` をupstream基準・HEAD内容の新規handover行のsession_log参照検査に修正。AGENTS/憲章/flow/orca README/evolution_log/handoverを更新。HayatoレビューWARN→必須4件反映→再確認PASS、health 5/5、app tests 174件。task: tasks/261231_sc_protocol。詳細 `knowledge/session_log/20261231_sc_protocol.md` |
| 2026-12-31 | VZfitミニ地図の刷新（地名・ルート全体・進捗・縮尺・オレンジカーソル） | ミニ地図を既定ルート全体表示にし、現在地の進行方向矢印・完了/残りの色分け・町名/主要道路/駅ラベル・全体/追従切替・−/＋縮尺（追従8〜21、全体はfit基準オフセット、既存数値と同期）を追加。全長0.2%刻みの進捗更新。ルートと同色だったカーソルを本体・ミニ地図ともオレンジ#ff9f1cへ変更。テスト179件/20ファイル、health 5/5、Hayato PASS。task: tasks/261230_vzfit_cycling（追加24）。詳細 `knowledge/session_log/20261231_minimap.md` |
| 2026-12-31 | VZfitアプリ全体の6神コードレビュー | Gaia/Hermes/Daedalus/Metis/Artemis/Athenaを別観点で読み取り専用招集し、Kaiが裏取り・統合。`tasks/261231_vzfit_review/review.md` にP0なし・P1 10件・P2 37件と推奨修正順序/テスト計画を記録。主なP1: スタイル読込前enterRideクラッシュ、ブリッジsensor:falseでデモ入力不能、推定モデル/ミニ地図の重なり・復帰漏れ、狭幅レイアウト、↑キーが入力を奪う、Wake Lock再取得漏れ、MAC_SETUPのNode要件不一致、ルーティング全体予算なし、シナリオ再生成ツールのroundTrip欠落/JSONテスト未常設、重要パスの自動テスト不在。ベースライン179件/20ファイルPASS、Hayato WARN（文言のみ）→修正済み。task: tasks/261231_vzfit_review。詳細 `knowledge/session_log/20261231_vzfit_review.md` |
| 2026-12-31 | VZfitレビュー指摘の順次修正（P1全件＋高優先P2） | 6神レビューのP1全10件を解消: 地図未読込enterRide/clearRoute、ブリッジsensor:false待機時のデモ入力と表示、btnInfo/ミニ地図復帰・重なり、狭幅レイアウト実測、↑キーの入力フォーカス時無視、Wake Lock release再取得、Node engines、ルーティング全体9.5秒予算と部分標高、シナリオ実JSON54本検証/rebuild roundTrip、MapView/WakeLock/BLE/sensors/routing回帰テスト。P2もminimap/history/route検証、ループ除去グリッド化、SW v2/mapcache timeout/maplibre固定、ブリッジwheelフラグ/10秒再探索、a11y/文言/ドキュメント同期を実施。テスト199件/22ファイル・typecheck/build/health 5/5 PASS、previewブラウザで狭幅重なりゼロ・btnInfo復帰・ブリッジ待機デモを実測。Hayato WARN（review表記/brief追記のみ）→反映済み。残: P2-1〜10設計整理、P2-16/21一部、P2-22、P2-26ルーターURL。task: tasks/261231_vzfit_fixes。詳細 `knowledge/session_log/20261231_vzfit_fixes.md` |
| 2026-12-31 | VZfitフリー走行モード（おまかせ自動走行＋Pad任意操作） | 既存OpenFreeMap読み込み済み主要道路（primary/secondary/tertiary/trunk、access/bicycle/ramp/ポリゴン除外、oneway/立体交差対応）からローカル道路グラフを作り、外部ルーティングAPIなし・平坦固定でRouteDataをin-place延伸（openEnded）。デモ時は自動巡航70rpm既定＋自動操舵、A/↑手動優先、Y/C巡航、Bブレーキ、CAD70時は実測のみ。主要交差点（前進2本以上）手前150mで左/右/おまかせ案内、左スティック/十字/←→で選択し未走行尾のみ再計画（15mロック・デッドゾーン/エッジ）。未読込タイルは待機（2.5秒後は通信確認表示）しタイル追加で自動再開、読込済み途絶は上限付き折り返し/待機。一時停止メニュー、フリー用リザルト「おつかれさま」、再開/設定復帰（固定プレビュー復元）、履歴/クイック保存非対象。Gaia/Hermes/Daedalus/Metis/Artemis検討＋Yuna照合、Hayato WARN→必須修正→文書修正で確定。テスト216件/23ファイル・typecheck/build/health 5/5 PASS、previewブラウザで無操作走行・分岐選択・0.79km延伸・一時停止/再開/終了・固定ルート復帰を実測。task: tasks/261231_vzfit_free_ride。詳細 `knowledge/session_log/20261231_vzfit_free_ride.md` |
| 2027-01-01 | VZfitフリー走行の追補修正（タイル境界停止・オートクルーズ既定OFF） | 根本さん実機指摘2件を修正。タイル境界停止は `querySourceFeatures` のビューポート依存＋フロンティア停車によるデッドロックが原因で、周辺z14 3×3を直接fetchし `@mapbox/vector-tile`+`pbf` でデコードする `src/road_tiles.ts` と `prefetchMainRoadTilesAround` を追加（失敗タイルはキャッシュ削除で再試行）。オートクルーズは既定OFF（`autoCruiseDefault=false`）にし、既定は手動ペダル（↑/A）、Y/Cで任意ON。テスト219件/23ファイル・typecheck/build/health 5/5 PASS、previewブラウザで既定停止→↑加速→C巡航ON、dev=15で1.53km走行しタイル境界越え・新規エラー0を実測。Hayato追補WARN→必須1点（空キャッシュ恒久化）修正→再ゲートPASS。task: tasks/261231_vzfit_free_ride、tasks/261230_vzfit_cycling。詳細 `knowledge/session_log/20270101_vzfit_free_ride_fix.md` |
| 2027-01-01 | VZfitフリー走行中心の6神コードレビュー | フリー走行と周辺接続をGaia/Hermes/Daedalus/Artemis/Metis/Athenaで読み取り専用レビューし、Kaiが裏取りして `tasks/270101_vzfit_free_ride_review/review.md` に統合。P0なし・P1 8件・P2 24項目。P1は空タイル恒久待機、uturnStreakの復帰不能/上限未発火（Kai一時テストで再現）、壊れたHTTP200/空200のSW固定化、先読みバックオフなし・9並列・キャッシュ無制限、9タイル一括デコード約112msと500ms queryMainRoads、開始待ち最悪約155秒・キャンセル不可、案内二重ソース、Spaceキー横取り。typecheck PASS・219件/23ファイル PASS・health 5/5、Hayato WARN（件数表記のみ）→修正。コード修正は次タスク。task: tasks/270101_vzfit_free_ride_review。詳細 `knowledge/session_log/20270101_vzfit_free_ride_review.md` |
| 2027-01-01 | VZfitフリー走行レビュー指摘の修正（P1全件＋主要P2） | review.mdのP1 8件と主要P2を実装。空タイルloaded集合、uturnStreakのセグメント進展判定（新道路再開・複数行き止まり上限）、壊れたHTTP200/SW固定化対策（v3・Content-Type・3000件・旧版掃除）、先読み4並列/指数バックオフ/429/LRU、開始12秒締切・中止/Esc・原因別文言、案内一本化、Space操作要素委譲。主要P2のプロファイル窓・ミニ地図ゲージ・交通再投影・CAD70巡航OFF・ダイアログa11y・ヒント純粋関数・タッチ制限明記・frame例外境界・history/quicksave free拒否・RouteData.revision・engine停止中統計・ドキュメント/依存固定も実施。テスト234件/23ファイル PASS（+15）、typecheck/build/health 5/5 PASS、previewブラウザで既定手動・一時停止・1.72km境界越え・リザルト・設定復帰・新規エラー0。Hayato初回FAIL（軌跡表）→修正PASS。task: tasks/270101_vzfit_free_ride_fixes。詳細 `knowledge/session_log/20270101_vzfit_free_ride_fixes.md` |
| 2027-01-01 | VZfitフリー走行の右左折フィードバックと折り返し追補 | 実機報告「右左折指示が聞いているかわかりづらい」「折り返し無限往復」に対応。分岐選択を150m手前より先も受付、Flash通知・ガイド「（選択中）」＋オレンジ枠・遠方でも選択中ヒント・同一/不可/無分岐通知を追加。折り返しは `uturnCap:1`・`uturnNodeCap:2`・`uturnBlocked` で連続1回＋同一ノード上限に強化し、走行中の新規タイル追加で上限がリセットされないよう変更。テスト235件/23ファイル PASS、typecheck/build/health 5/5 PASS、ブラウザでフィードバック確認・新規エラー0。実データ模擬走行では無限往復未再現（旧ビルド/キャッシュの可能性、再現位置共有待ち）。Hayato PASS。task: tasks/270101_vzfit_free_ride_uturn_feedback。詳細 `knowledge/session_log/20270101_vzfit_turn_uturn.md` |
| 2027-01-01 | VZfit起動用 play.bat 追加 | 根本さん「バッチファイル頼む」→ `tasks/261230_vzfit_cycling/app/play.bat` を追加。ダブルクリックでNode確認・初回npm install・既起動検出・localhost:5173の応答待ち後にブラウザを開きつつ `npm run dev` を実行。UTF-8日本語版はcmd/CP932で構文破綻したためASCII＋CRLFに修正。実起動でVite起動・HTTP 200・プロセス停止・ポート解放を確認。README起動節に追記。Hayato PASS（軽微WARNのみ）。task: tasks/270101_vzfit_play_bat。詳細 `knowledge/session_log/20270101_vzfit_play_bat.md` |
| 2027-01-02 | VZfitフリー走行の交差点接続修正 | 実機報告「黄色道路でも曲がれない」「左に曲がれるのに左には曲がれない」に対応。原因はOpenMapTiles簡略化で交差点の共有頂点が省かれ、頂点間2.5mスナップだけでは接続できなかったこと（実タイル3×3で内部交差209・T字192件を検出）。MainRoadGraphにエッジ空間索引を追加し、同一layer/brunnelの線分内部交差・T字端点を交差ノードで分割接続（oneway/restricted/classWeight継承、層違い非接続維持）。テスト238件/23ファイル・typecheck/build/health 5/5 PASS、previewブラウザ起動・エラー0。フリーはopenEndedで勝手にゴールしないことも確認。Hayato PASS。実地点未共有と構築457msは残課題。task: tasks/270102_vzfit_free_ride_junctions。詳細 `knowledge/session_log/20270102_vzfit_junctions.md` |
| 2027-01-02 | VZfit地形起伏表示の実験（既定OFF・陰影/3D起伏） | 根本さん「現在うまく動いている環境は壊さず切り替えられるように」＋神々で実験段階を検討。6神並列相談を `design.md` に確定版で統合（Stage0→1 hillshade→2 terrain0.35→3定量評価）。新キー`vzfit.relief.v1`のみ、`src/relief.ts`＋DI ReliefController、`relief-`カリング除外、視点パネル「起伏（実験）: OFF/陰影/起伏」、情景限定、ON時AWS Terrarium z14 probe→失敗/エラーは自動OFF、シンプル切替で自動OFF、SW/QuickSave/scenery/既存238テスト不変。テスト254件/24ファイル PASS、typecheck/build/health 5/5 PASS、ブラウザでOFF DEM0件・陰影/起伏ON/OFF・シンプル切替・地形ONフリー走行・スクショ・新規エラー0。Hayato WARN→design確定→PASS。Stage3の定量性能/坂視覚/DEM遮断実機/Mac確認は残課題。task: tasks/270102_vzfit_terrain_relief。詳細 `knowledge/session_log/20270102_vzfit_terrain_relief.md` |
| 2027-01-02 | VZfit地形起伏PoC追補（起伏ガイド整合・再描画・一時停止コース表示） | 起伏誇張スライダー`vzfit.reliefExaggeration.v1`（0.1〜1.0既定0.5）、terrain誇張0.5・hillshade0.85、カーソル上下補正修正、フリー走行のDEM標高（terrain ON開始時のみ／`src/dem_tiles.ts`）、起伏ガイドの固定500m窓・右端到達/35°曲がり角/分岐再計画でのみ再描画（`src/free_profile.ts`）、DEM10m再サンプル・3D起伏誇張連動の固定縦スケール・範囲/倍率表示、固定シナリオでもSpace/Esc/右上で共通一時停止メニュー＋現在のシナリオ/履歴/クイック/フリー開始地点表示（`src/ride_info.ts`）を追加。Hayato WARN→修正→追補4 PASS。テスト287件/28ファイル・typecheck/build/health 5/5 PASS、ブラウザで起伏ON/OFFプロファイル・右端切替・誇張追随・固定05_4一時停止・エラー0確認、localStorage復元。task commit `6224f04`。詳細 `knowledge/session_log/20270102_vzfit_terrain_relief.md` |
| 2027-01-02 | VZfitミニ地図ボタンのホバー視認性と3D走行専用の道路幅 | ミニ地図の−/＋ボタンがhoverで消える原因は汎用`button:hover`が濃色背景を薄い白に上書きしていたこと。`.minimap-ui button:hover`/`.active:hover`の濃色背景ルールを追加。道路幅は2D地図・ミニ地図をLiberty標準幅のままにし、3D走行視点だけ`ROAD_WIDTH_SCALE.allRoads` 2→2.4＋幹線階層1.7/1.6/1.4を`enterRide`で適用、`leaveRide`で元のline-width式へ復元（`roadBaseLineWidths`保存、style読込前enterRideもload時適用）。map/roadwidthテスト追加、`scenarios.test`重量検証はtimeout15秒で安定化。Hayato PASS、テスト289件/28ファイル・typecheck/build/health 5/5 PASS、ブラウザで2D=18→走行43.2→復元18・hover時濃色背景/白文字維持・エラー0確認。task commit `b80f94f`。詳細 `knowledge/session_log/20270102_vzfit_ui_tweaks.md` |
| 2027-01-02 | VZfitフリー走行の橋接続・直進選択・3D走行の道路幅増 | 実機「川を渡れず引き返した（瑞穂区石川町三丁目付近）」を実タイル解析し、橋（id=1227904050）端点と取り付け道路端点が2.28mずれ立体交差共有端点許容1.0mで分断されていたため、共有端点許容をnodeSnapM=2.5mへ（内部交差の立体交差非接続は維持）。分岐に`straight`を追加（右選択後も直進へ切替可、直進なしはno-route）、パッド十字上/左スティック上（斜めは左右優先）とCAD70接続中のみキーボード↑=直進、未接続↑はペダル維持。3D走行専用道路幅をallRoads=3.5へ増（2D/ミニ地図は標準・leaveRide復元維持、minor63px/casing70px）。Hayato PASS、テスト290件/28ファイル・typecheck/build/health 5/5 PASS、ブラウザで実タイル橋通過・模擬パッド右→上・幅18→63→18復元・エラー0・後始末確認。task commit `05659fe`。詳細 `knowledge/session_log/20270102_vzfit_bridge_straight_width.md` |

## 残課題

- 本家からの有益な改善の手動取り込みルールの運用確認
- Orca導線: 実運用の摩擦（opencode readiness timeout・自動更新での中断）。テストはfreeモデルを既定にする（Core側の規律）
- リッチWeb UI版の実機確認（リッチな見た目・マウス完走）は根本さん側
- VZfit（tasks/261230_vzfit_cycling）: CAD70実機でのローカルブリッジ接続・停止時減速の再確認、上り坂速度の体感確認、Mac実機での実行/Bluetooth確認が残り
- VZfitフリー走行: 実機ゲームパッド各機種/OS・実機CAD70併用・実時間10分超のメモリ/描画・オフライン未キャッシュ地域・別地域の道路密度・GitHub Pages実配信は未確認
- VZfitフリー走行の残課題: `FreeRideSession`抽出、Worker化、アプリシェルprecache/manifest、第三者通知ファイル、bfcache復帰時のBLE/ブリッジ再開、高緯度スナップ、失敗タイル404系の再試行除外、main.ts統合テストの常設化は未実施。実機Pad各機種/OS・実機CAD70・オフライン実機・Safariは未確認。交差点接続修正後も曲がれない地点があれば場所を共有して追加調査する。グラフ平面化の構築コスト（実測約457ms/3×3）のWorker化・分割処理も残課題
- VZfit地形起伏PoC（tasks/270102_vzfit_terrain_relief、既定OFF）: Stage3の走行中定量性能（fps/p95/longtask/GPUメモリ）、坂ルートでの視覚・マーカー追従・ブロック崩壊有無、DEM遮断/オフラインの実ブラウザ、Mac実機確認が未実施。予備計測（dev・情景・軽量・30fps・フリー走行・4秒1回）ではhillshadeはOFFと同程度、3D起伏はrAF p95 50〜66.8ms・render p95 70.4〜82.5ms・>50ms 8〜14件/4秒でフレーム落ちだったが、根本さん実機（5km ガーデンふ頭から笠覆寺 05_4）では「なにも問題ない。陰影はよくわからなかった、起伏でも重さをかんじなかった」。以降の追補で起伏誇張スライダー（既定0.5）、hillshade0.85、フリーDEM標高（terrain ON開始時のみ）、起伏ガイドの固定500m窓・右端/曲がり角/分岐再計画での再描画、10m DEM再サンプル・3D誇張連動の固定縦スケール、固定/フリー共通一時停止メニュー＋現在コース表示、3D走行専用道路幅（2D/ミニ地図は標準幅）まで実装（テスト289件/28ファイル、Hayato追補4 PASS、task commit `6224f04`・`b80f94f`）。非致命残: 開始ループ2回目以降のDEM待ち戻り値未使用（`eleKnown`補間で段差なし）、固定一時停止文のクイック保存導線がやや曖昧、openPauseで閉じた視点/推定モデルパネルは再開時に未復元。`scenarios.test`の重量検証はtimeout15秒に拡大して安定化（検証内容不変）。DEMのSWキャッシュ、既定ON化、Worker化、実機での最新版再確認は別判断。既定OFF・情景限定・SW/QuickSave不変は維持すること

## 運用メモ

- SC（Session Commit）: `shared/phronisis_code/protocol/session_commit_protocol.md` に2026-12-31明文化。発動は「タスク完了ごと（Hayato PASS＋タスクcommit/push後）＋明示指示時」。毎SCで `knowledge/session_log/YYYYMMDD_<topic>.md`（短縮可）と `knowledge/handover.md` を更新し、明示パスaddでcommit/pushする。専用コマンドは置かず、pre-pushの `handover_check.py` がupstream基準・pushされるHEADの新規handover行のsession_log参照を検査する
