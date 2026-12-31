# plan: VZfitフリー走行モード

## 方針

既存の固定ルート走行を壊さず、OpenFreeMap主要道路グラフ（周辺z14 3×3を直接先読み）からルートをin-place延伸するフリー走行を追加する。外部ルーティングAPIは呼ばない（平坦・標高なし）。既定は手動ペダル＋おまかせ自動操舵（オートクルーズはY/C任意ON）＋Pad任意操作。

## 実装タスク

1. [x] `src/free_ride.ts`（新規）: 主要道路グラフ（primary/secondary/tertiary/trunk、access/bicycle/ramp/線分フィルタ、2.5mスナップ＋層違い共有端点1m、oneway対応、重複排除）、自動選択（大通り優先・直進性・Uターン回避・行き止まり折り返し上限）、分岐候補（左/右/おまかせ）、経路延伸・未走行尾差し替え、巡航ガバナー、Gamepad/キー入力の純粋解釈、表示用窓スライス。定数はconfigへ
2. [x] `src/route.ts`: `RouteSource`に`'free'`追加、`RouteData.openEnded`追加、`appendRoutePoints`/`truncateRouteAt`/`sliceRouteWindow`の純粋関数（既存buildRoute不変）
3. [x] `src/engine.ts`: openEnded時はtotal到達でfinishedにせず、先がない待機中はv=0で停まる（既定falseで既存不変）
4. [x] `src/map.ts`: `queryMainRoads()`（`transportation`主要クラスを取得）、`updateRideRoute(fullRoute, displayRoute)`、`resetRideTransit()`（尾の再計画時に駅/バス停投影をクリア）
5. [x] `src/main.ts`: フリー走行状態・開始（タイル読込待ち/主要道路スナップ）・1秒ごとのグラフ更新と自動延伸・分岐選択と再計画・入力（Pad/キー）・巡航適用・HUD/案内/案内板/ミニ地図/プロファイル/ガイド更新・一時停止メニュー・フリー用リザルト・終了/再開・固定ルートとの分離
6. [x] `index.html` / `src/style.css`: 設定画面のフリー走行入口、一時停止メニュー（dialog）、フリー用リザルト見出し、操作ガイド・状態表示。狭幅レイアウトを崩さない
7. [x] テスト追加: `free_ride.test.ts`（フィルタ/グラフ/接続/oneway/自動選択/分岐/再計画/巡航/入力デッドゾーン・エッジ/窓）、`route.test.ts`（extend/replace/slice、既存不変）、`engine.test.ts`（openEnded）、`map.test.ts`（updateRideRoute/queryMainRoads）、必要ならhistory/quicksaveのfree非保存確認
8. [x] ブラウザ確認（preview/dev）: フリー走行ボタン→既定手動で停止→↑/Aで前進、C/Yでオートクルーズ→分岐表示→キーボード/モックPadで左/右/おまかせ→一時停止/再開→終了リザルト→もう一度/設定へ→固定ルート回帰。コンソールエラー確認
9. [x] ドキュメント: app/README、MAC_SETUP、tasks/261230_vzfit_cycling brief/plan/log、このbrief/plan/log更新
10. [x] 最終ゲート: typecheck/test/build/health、Hayato最終ゲート（2回・文書修正のみで確定）、commit/push、SC
11. [x] 追補（2027-01-01 根本さん指摘）: オートクルーズを既定OFFへ（手動ペダル既定、Y/C任意ON）。周辺z14タイル3×3を直接取得・デコードする `src/road_tiles.ts` と `MapView.prefetchMainRoadTilesAround` を追加し、タイル境界での読込停止デッドロックを修正。テスト3件追加（219件/23ファイル）
12. [x] 追補の最終ゲート（再ゲートPASS）・commit/push・SC

## 検証チェックリスト

- [x] 既存199件/22ファイルが全通過（意図した追加のみ）
- [x] 新規テストで道路クラス除外（minor/service/track/path等）、実データ値の揺れ（access/bicycle/ramp/oneway/brunnel/layer）、重複タイル・feature.id、oneway、スナップ、立体交差非接続、分岐の左右/自動/ロック、分岐がある交差点だけ案内、行き止まり折り返し上限、停車理由の二値化、再計画でs/速度/現在位置維持、巡航の手動優先/復帰/ブレーキ/CAD70時、入力のデッドゾーン・中立復帰・非標準パッド、合成グリッド10分シミュレーションを確認
- [x] typecheck / build / code_health_check 5/5 PASS
- [x] ブラウザでフリー走行の手動ペダル加速・漕がなければ停止、CでオートクルーズON/OFF、モックPad/キーで分岐選択・再計画、一時停止、終了リザルト、再開、固定ルート非回帰、狭幅表示、localStorageの履歴/クイックセーブキー不変、コンソールエラー0を確認
- [x] 追補ブラウザ確認: 既定手動で速度0、↑ペダルで加速、CでオートクルーズON、dev=15で1.53km走行しタイル境界を越えても停止・新規コンソールエラーなし
- [x] 未確認事項（実機Pad・実機CAD70・長時間メモリ・オフライン未キャッシュ・10分実走行の体感）をlog/reviewに明記

## リスク・対策

- タイル境界・未読込で先がない: 読込済みグラフのみ使い、先がない場合は停車＋「地図データを読み込み中…」、1秒ごとのグラフ更新で自動再開。狭道へフォールバックしない
- 表示系の追随漏れ: 延伸/再計画のたびにmapライン・minimap窓・profile・guidanceを更新し、回帰テスト＋ブラウザ確認
- Gamepad二重ポーリング・非標準配列: フリー操縦は標準マッピングのみ、50msポーリング、既存Aペダル経路は不変。キーボード代替を常に用意
- 分岐選択で走行中区間を壊す: 差し替えは次の交差点より先（エンジンsより前方）のみ。通過直前はロック。単体テストでs連続性を検証
- 既存固定ルートの回帰: openEnded既定false、フリー時だけ分岐するUI/状態管理。既存テストとブラウザで固定ルート確認
