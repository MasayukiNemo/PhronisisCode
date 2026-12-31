# log: VZfitレビュー指摘の順次修正

## 実行記録

| 日付 | 内容 | 結果 |
|------|------|------|
| 2026-12-31 | 根本さん「でてくるもんやな。順に対応しよう」→ `tasks/261231_vzfit_review/review.md` の推奨修正順序に従い、P1全10件＋高優先P2を修正するタスクを起票 | バッチAから着手 |
| 2026-12-31 | バッチA: map.ts未ロードカリング/clearRoute、ble.ts bridgeWaiting/デモ継続、main.ts btnInfo/minimap＋lastLoc二重解決、sensors入力フォーカス/hold解放、wakelock release/世代、MAC_SETUP/package engines、style.css狭幅レイアウト | 回帰テスト（map/wakelock/ble/sensors）とブラウザ実測で確認 |
| 2026-12-31 | バッチB: routing全体9.5秒予算・部分標高・座標検証・abort理由、scenarios実JSONテスト/rebuild roundTrip、history/route検証、loop空間グリッド、minimap progressS/署名/非表示skip、transit/履歴/バス停文言 | typecheck PASS、テスト増加 |
| 2026-12-31 | バッチC: SW v2/waitUntil/style network-first、mapcache timeout/159注記、maplibre 6.23.1固定/worker sourcemap除去、bridge wheelフラグ/10秒再探索、a11y/文言/Esc/確認、README/MAC_SETUP/plan/log更新 | build PASS、health 5/5 PASS |
| 2026-12-31 | ブラウザ検証（preview 4173・prodビルド）: シナリオ5km読込→走行、btnInfoでミニ地図非表示→再表示、iframe幅1200/1100/1000/980/900/760/600でHUD/ride-top/guide/minimap重なりゼロ、モックブリッジsensor:falseで「ローカルブリッジ待機中（デモ走行可）」→停止後デモ表示復帰 | 実測確認済み |

## 招集記録

- 実装修正タスク。6神・Metisは不招集（レビューで原因・修正案・優先順位が確定しており、実装はKaiが直接行い、共通ルール変更なし。Hayato最終ゲートで確認）

## 検証

- `npm run typecheck`: PASS
- `npm test -- --run`: 22ファイル / 199件 PASS（修正前179件/20ファイルから+20件、map.test.ts/wakelock.test.ts新規）
- `npm run build`: PASS（vite build 32 modules、dist生成）
- `python ../../../scripts/code_health_check.py --no-color`: 5/5 PASS / ALL PASS
- `python -m py_compile tools/cad70_bridge.py`: PASS（__pycache__は削除）
- ブラウザ: 上記実行記録のとおり実測。コンソールエラーは未起動ブリッジへの接続拒否のみ（想定内）。
- 追加テスト内訳: map.test.ts 4（未ロードenterRide/clearRoute/drawRoute/transitクリア）、wakelock.test.ts 3（release後再取得/disableレース/非アクティブ）、sensors.test.ts +2（入力フォーカス時ArrowUp無視/hold解放後のタップ残留防止）、ble.test.ts +2（sensor:false↔trueとデモ待機/初回probe失敗後の10秒再探索）、routing.test.ts +5新規＋既存1更新（9.5秒予算/Uturn再探索予算/部分標高/全ゼロ標高/範囲外座標/非AbortError中断）、scenarios.test.ts +2（実JSON54本メタデータ・距離・標高・roundTrip・端点/loadStaticRoute実JSON）、history.test.ts +1（範囲・ascent・標高クランプ・上限拒否）、route.test.ts +1（不正座標・非有限拒否）
- 未実施（実機・環境依存）: 実機CAD70接続、Mac実機、低速回線リロード再現、GitHub Pages実配信、実公開APIでのルーティング実測

## 自己検証

- 必須項目数: 5 / 通過数: 5 / 通過率: 100%（P1全10件修正＋回帰テスト/ブラウザ検証、P2反映と全検証PASS、ドキュメント更新、Hayato最終ゲート、狭幅・読込前・ブリッジ待機の実測）
- 残課題: review.md P2-1〜10の大規模設計整理、P2-16の履歴点数・プロファイル残り、P2-21の一部残り、P2-22ブリッジCORS/Host制限、P2-26ルーターURL差し替え。review.mdの対応状況欄とplan.md残課題に明記。

## Hayato最終ゲート

| 日付 | 判定 | 内容 |
|------|------|------|
| 2026-12-31 | WARN（コードはPASS、review.md対応状況の表記のみ要修正） | 4点判定: 仕様逸脱WARN / バグ・致命傷PASS / 手続きPASS（注記あり） / 軌跡の品質PASS。P1-1/2/6/8、P2-11〜21まわり、SW/mapcache/maplibre固定を抜き取り確認。コード修正・回帰テスト・ブラウザ実測は妥当。必須修正: review.md対応状況の「P2-11〜21一括対応」をP2-21一部対応・P2-16範囲限定・P2-26残課題明記に修正し、briefスコープにP2-37を追記。反映済み。 |

