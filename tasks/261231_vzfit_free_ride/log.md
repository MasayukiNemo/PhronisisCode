# log: VZfitフリー走行モード（おまかせ自動走行＋Pad任意操作）

## 実行記録

| 日付 | 内容 | 結果 |
|------|------|------|
| 2026-12-31 | 根本さん「つぎいこうか。きもちよく遊べるフリー走行モードたのむ。Padでコントロールできるが、つねにPadをにぎってなくてもつかえるでざいんにしてほしい。細い道にははいれなくてもいい」「神々も使って検討しようか」→ `tasks/261231_vzfit_free_ride/brief.md` 起草 | 神々へ検討依頼 |
| 2026-12-31 | Gaia（アーキテクチャ）/Hermes（タイル・API・分類の事実）/Daedalus（実装難所・回帰）/Metis（操作的UX）/Artemis（要件・テスト）を読み取り専用で並行招集 | 5神全員完了。Kaiが統合 |
| 2026-12-31 | 統合方針: OpenFreeMap既存タイル `transportation` の主要道路（primary/secondary/tertiary/trunk）だけでローカル道路グラフを構築し、外部ルーティングAPIなし・平坦固定で自動延伸。おまかせ巡航＋自動操舵、分岐だけ任意で左/右上書き。設定画面から1操作開始、一時停止メニュー、フリー用リザルト、保存非対象 | brief/plan確定 |
| 2026-12-31 | Yuna照合: 停車理由の二値化（未読込タイル待ちと読込済み途絶を分離）、行き止まり折り返し優先、分岐案内は実選択肢が分かれる交差点だけ、立体交差の非接続、10分テンポ基準。Hayato軽量チェックWARN: 属性実データの正規化・Pad検証整合・観測可能な成功基準・localStorage範囲限定 | brief/planへ全反映 |
| 2026-12-31 | 実装バッチ: `src/free_ride.ts`（グラフ・自動/分岐選択・延伸/再計画・巡航・Pad入力純粋ロジック）、`route.ts`（freeソース/openEnded/append/truncate/slice）、`engine.ts`（openEnded非終了）、`map.ts`（queryMainRoads/updateRideRoute/resetRideTransit/resetSetupView）、`main.ts`（フリー入口・状態・入力・キー代替・ガイド/HUD/ミニ地図/プロファイル更新・一時停止メニュー・フリー用リザルト・固定ルートとの分離）、`index.html`/`style.css`（入口・一時停止ダイアログ・HUDラベルID） | 実装完了 |
| 2026-12-31 | テスト追加: `free_ride.test.ts` 15件（当初12件＋追補3件）、route +2件、engine +1件、map +2件。既存199件は不変で全通過 | 219件 / 23ファイル PASS |
| 2026-12-31 | Hayato最終ゲート1回目 WARN: 必須修正2点（複数エッジ行き止まりでuturnStreakが前進エッジでリセットされ無限往復する／タイル境界待ちでも2.5秒後に折り返しへ切り替わり二値化が不成立）、軽微（startFreeRide失敗時のリザルト画面無通知、chooseBranchの更新順序、plan表記）。対応: 分岐（前方候補2本以上）到達時のみuturnStreakをリセットし強制続行では戻さない方式＋複数エッジ行き止まりテスト追加、フロンティアは常時待機（2.5秒後は「地図データを読み込めません（通信を確認してください）」表示のみで折り返さない）＋欠落タイル追加で自動再開するテストに変更、リザルト画面にresult-hint追加、chooseBranchの検証を更新前に移動、addEdgeのroadClass上書き修正、plan表記更新 | 219件/23ファイル PASS、再ゲートへ |
| 2026-12-31 | ブラウザ実測（preview 4173・prodビルド・当時は自動巡航が既定ON。追補で既定OFFへ変更）: 設定画面からフリー走行開始（準備中→走行）、無操作で自動巡航23km/h前後・分岐案内・自動右折、キー←で左選択（選択中表示・ガイド更新・再計画）、Bブレーキで減速→解除で復帰、C/Y巡航入切、モック標準Padで左スティック選択・Xおまかせ戻し・Y巡航・Bブレーキ・Start一時停止/再開、ui終了→「おつかれさま」リザルト→設定へ戻る→同一起点で再開、フリー前の固定シナリオプレビュー復元、固定ルート走行の残り/クイック保存/進捗復元、0.79km走行で複数回延伸しても待機・クラッシュなし、フリー中の履歴/クイックセーブキーはnullのまま | 実測確認済み |
| 2026-12-31 | 追加修正: フリー開始/再開時にsetupビューを開始地点へリセットしてタイル読込を待つ、初期ルート最小60m、開始待ちのキャンセル、分岐操作はプロンプト表示距離内のみ受付、走行中も通常の曲がり角ガイドを表示 | 反映済み |
| 2027-01-01 | 根本さん実機指摘「地図データがよみこめません、でとまった。バグありそうだ」「フリーモードが漕がなくても進むのがデフォルトなのはいけてない（オートクルーズに切り替えられるのはそれでもいいが標準はちがう）」: (1) 原因は `querySourceFeatures` がビューポート内の読込済みタイルのみ返す仕様と、フロンティア停車でカメラが止まり隣接タイルが永久に読まれないデッドロック。 `src/road_tiles.ts`（OpenFreeMap z14タイルを直接fetchし `@mapbox/vector-tile`+`pbf` でtransportationをデコード）と `MapView.prefetchMainRoadTilesAround`（3×3をキャッシュ付き先読み）を追加し、開始時と残り380m未満で周辺タイルをグラフへ追加。package.jsonに既存maplibre依存の `@mapbox/vector-tile`/`pbf` を直接依存として明記。 (2) オートクルーズ既定をOFFへ（`FREE_RIDE.autoCruiseDefault=false`）。既定は↑/A手動ペダルで漕がなければ停まり、Y/CでオートクルーズON/OFF。表示・ヒント・ポーズ説明・README/MAC_SETUP更新。テスト3件追加（roadTileUrl/不正タイル/fetch失敗をthrowし空キャッシュ防止） | 219件/23ファイル PASS、build PASS、ブラウザで既定手動速度0→↑加速→C巡航ON、dev=15で1.53km走行しタイル境界越え・新規コンソールエラーなし |
| 2027-01-01 | Hayato追補ゲート1回目 WARN: 必須1点（`fetchRoadTile` が `!res.ok`/decode失敗を `[]` でresolveし `roadTileCache` に空成功が永久キャッシュされ再試行されない）。軽微: brief L46観測条件が旧文言。対応: `fetchRoadTile` は非OKでthrow・`decodeRoadTile(..., strict=true)` で不正タイルをthrowし、`MapView.prefetchMainRoadTilesAround` のcatchでキャッシュ削除して再試行可能に。HTTP 503/壊れたバイト列がrejectするテスト追加、brief L46を既定OFF＋オートクルーズON時の観測条件へ修正 | 219件/23ファイル PASS、build PASS、再ゲートへ |

## Hayato最終ゲート

| 日付 | 判定 | 内容 |
|------|------|------|
| 2026-12-31 | WARN（必須修正後にcommit） | 1回目: 仕様逸脱WARN / バグWARN / 手続きPASS / 軌跡PASS。必須: `uturnStreak`が前進エッジでリセットされ複数エッジ行き止まりで無限往復、`allowUturn`がタイル境界待ちでも2.5秒後に折り返し二値化不成立。軽微: startFreeRide失敗時のリザルト画面無通知、chooseBranchの更新順序、plan旧表記。テスト単一エッジのみ。→ 分岐到達時のみリセット＋複数エッジ行き止まりテスト、フロンティア常時待機＋欠落タイル追加で自動再開テスト、result-hint、chooseBranch検証順序、addEdge上書き、plan表記を修正。 |
| 2026-12-31 | WARN（BLOCKなし・必須修正は文書のみ、再ゲート不要）→修正済み | 再判定: 1.仕様逸脱WARN: コードは前回指摘2点を解消（uturnStreakは前方候補2本以上の分岐到達時のみリセット・強制続行では戻さない、フロンティアは常時待機し拡張なし時は2.5秒で「地図データを読み込めません（通信を確認してください）」表示のみ、addEdgeは最大classWeight時のみroadClass上書き、startFreeRide失敗はリザルト画面で#result-hint、chooseBranchは全検証後に変更）。ただしapp/README L35が旧挙動のまま、README L85/brief L21の4mスナップ、plan項目2の旧関数名が残存。2.致命傷PASS（コード・テスト216件/23ファイル・typecheck・health 5/5再実行PASS）。3.手続きPASS（plan 9/10分離、招集・自己検証記録）。4.軌跡WARN（全ドキュメント整合の宣言が上記3箇所で不成立）。→ README L35を二値化の実態へ修正、4m→2.5m（README/brief）、plan項目2の関数名をappendRoutePoints/truncateRouteAt/sliceRouteWindowへ修正。文書のみのため再ゲート不要で確定。 |
| 2027-01-01 | WARN（必須修正1点後にcommit） | 追補1回目: 1.仕様逸脱PASS（既定OFF: autoCruiseDefault=false・開始時off・resolveFreeCadenceが0rpm/off、表示/ヒント/README/MAC_SETUP整合。タイル越え: 開始時と残380m未満/待機中の1秒ごとz14 3×3先読みでビューポート非依存を確認。軽微: brief L46観測条件「開始後N秒でengine.sが増加」が既定OFFと矛盾し旧文言残存） / 2.バグWARN（境界デッドロック解消方針は妥当、218件/23ファイル・typecheck再実行PASS、依存は既存推移依存と同版3.0.0/5.2.1・BSD-3-Clause・lock差分ルートのみ。必須修正: fetchRoadTileが!res.okとdecode失敗を[]でresolveするためroadTileCacheに空結果が永久キャッシュされ再試行されない＝map.ts「failed tiles retry later」と不一致。throwにしてcatchでキャッシュ削除） / 3.手続きPASS（招集記録・自己検証10/10・plan項目12未チェックはcommit/push/SC前で妥当・件数内訳一致） / 4.軌跡PASS（判断表追補2行・根拠・実測・残課題あり。軽微: brief L46旧文言）。→ 必須修正後に該当diffを再ゲート、その後commit/push・plan項目12チェック・SC。 |
| 2027-01-01 | PASS（BLOCKなし・文書の軽微修正を同梱してcommit） | 追補再判定: 追補1回目WARNの必須1点は解消（`fetchRoadTile` が `!res.ok` でthrow、`decodeRoadTile(...,strict=true)` で不正PBFをthrow、`prefetchMainRoadTilesAround` のcatchで `roadTileCache.delete(key)` し次tick再試行、HTTP 503/壊れたバイト列のrejectテスト追加、既定`strict=false`の[]は不変）。`npm test` 23ファイル/219件PASS・free_ride15件を再確認。残った文書の軽微修正: brief L48「入力をしなくても既定動作で走る」を手動OFF時停止/オートクルーズON時前進へ修正、plan項目11「テスト3件追加」、261230/log L79「free_ride +3」へ修正。残課題（非ブロック）: 失敗タイルを1秒ごとに最大9本再fetchするバックオフなし再試行、`roadTileCache` の長時間保持上限。 |

## 招集記録

- Gaia: 方式比較（タイルグラフ / Valhalla延伸 / 事前生成 / 周回）とアーキテクチャ、既存固定ルートへの統合。
- Hermes: MapLibre `querySourceFeatures` の座標系・タイル範囲・重複・OpenMapTilesプロパティ実データ、Valhalla/FOSSGISの能力とレート制約、OSM/OpenFreeMap帰属、プライバシー。
- Daedalus: 動的延伸の落とし穴（RouteData/engine/guidance/minimap/profile/保存）、Pad入力の競合、性能・失敗系・回帰テスト。
- Metis: 「Padを握り続けなくても使える」操作モデル、ボタン割当、入口/一時停止/リザルト、文言、a11y、MVP範囲。
- Artemis: 受け入れ基準、テスト計画、タスク分解、既存199テストへの影響、文書更新箇所。
- Yuna: 仕様の根本さんB照合（停車理由・分岐間引き・立体交差・テンポ）。
- Hayato: 中間軽量チェック（WARN 4点）→brief/plan反映。実装後最終ゲートを別途実施。
- 全サブエージェントは読み取り専用で、ファイル編集・commit・サーバー起動は行っていない。

## 検証

- `npm run typecheck`: PASS
- `npm test -- --run`: 23ファイル / 219件 PASS（既存199件 + 新規20件: free_ride 15、route 2、engine 1、map 2）。free_rideには複数エッジ行き止まりの折り返し上限、タイル境界で待機継続→欠落タイル追加で自動再開、roadTileUrl/不正タイルのテストを含む
- `npm run build`: PASS（37 modules、dist生成）
- `python scripts/code_health_check.py --no-color`: 5/5 PASS / ALL PASS
- ブラウザ（preview 4173）: 上記実行記録のとおり実測。コンソールエラーは未起動ブリッジへの既知の接続拒否（127.0.0.1:8765）のみ。
- 未実施（実機・環境依存）: 実機ゲームパッドの各機種/OSでの操作、実機CAD70併用、長時間（実時間10分超）連続走行のメモリ・描画計測、オフライン未キャッシュ地域、別地域の主要道路密度、GitHub Pages実配信。10分相当は合成主要道路グリッドのシミュレーション（1200ステップ・約3.9km、停車/Uターン/分岐プロンプト0）で確認。

## 自己検証

- 必須項目数: 10 / 通過数: 10 / 通過率: 100%
  1. 設定画面から開始・始点スナップ・タイル待ち/再試行案内（実装＋ブラウザ確認、初期最小60m）
  2. 主要道路クラス限定・除外条件・細道非フォールバック（単体テスト＋ブラウザ）
  3. 既定は手動ペダルで漕がなければ停止（ブラウザで速度0確認）、オートクルーズはY/C任意ONで70rpm相当、自動操舵・自動終了しない（engine/openEndedテスト、10分相当シミュレーション、ブラウザ0.79km・1.53km走行）
  4. 標準Pad/キー操作・デッドゾーン/エッジ/中立復帰/非標準・未接続安全（単体テスト＋ブラウザのキー/モックPad）
  5. 分岐選択の未走行尾再計画・s/現在位置/速度維持・ロック・自動選択（単体テスト＋ブラウザ）
  6. 延伸・再計画後の地図/ミニ地図/ガイド/プロファイル/HUD/案内板/交通追従（コード＋ブラウザ複数回延伸、コンソールエラーなし）
  7. 一時停止メニュー・フリー用リザルト・再開・設定復帰・固定ルート非回帰（単体テスト＋ブラウザで固定シナリオ復元確認）
  8. 履歴/クイック保存非対象・localStorageキー不変・既存199テスト全通過（単体テスト＋ブラウザでnull確認）
  9. 新規テスト・typecheck/test/build/health・ブラウザ確認（219件/23ファイル、5/5 PASS、実測記録あり）
  10. 追補: 既定は手動ペダル（漕がなければ停止）、オートクルーズはY/C任意ON、周辺z14 3×3直接先読みでタイル境界越えも停止しない（ブラウザで1.53km走行・新規コンソールエラーなし）
- 残ったモヤモヤ・残課題: 平坦固定（標高なし）、実機Pad/CAD70未確認、実時間10分の体感・描画計測は未実施、別地域の主要道路グラフ密度、ギア変速・フリーのクイックセーブ/履歴保存は今回の非スコープ。追補で直接タイル取得を追加したため、フリー走行の外部通信は地図タイル取得のみ（ルーティングAPIは未使用）だが、走行中に周辺3×3タイルを追加取得する点をREADMEに明記。失敗タイルはキャッシュ削除で再試行可能にしたが、連続失敗時のfetch間隔バックオフと `roadTileCache` の長時間保持上限は次タスクの改善余地。P2設計リファクタ等は前タスクからの継続残課題。

<!-- status: complete | agent: kai -->
