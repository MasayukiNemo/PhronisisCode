# plan: VZfitレビュー指摘の順次修正

## バッチA（P1-1〜P1-7）
1. [x] P1-1 MapView: 未ロード時カリング要求を保留しload時に適用、enterRide/clearRouteのpendingRoute整理。MapLibreモックの回帰テスト（map.test.ts 4件）
2. [x] P1-2 BleCadenceSensor: bridgeSensorOk/bridgeWaitingを導入しconnected/read/state/UIを整合。sensor:falseでデモ入力フォールバック。ble.test追加＋ブラウザで実測
3. [x] P1-3 main.ts: syncMiniVisibilityにmodelInfo考慮、btnInfoでsyncMiniVisibility。ブラウザで開閉復帰を確認
4. [x] P1-5 sensors.ts: input/textarea/select/contenteditableフォーカス時はArrowUpを無視。sensors.test追加。P2-12 tap→hold解放バグも同一ファイルで修正＋テスト
5. [x] P1-6 wakelock.ts: release購読・世代トークン・disableレース修正。wakelock.test新規3件
6. [x] P1-7 MAC_SETUP.md Node要件更新、package.json engines追加（lockfile整合）
7. [x] P1-4 style.css: 狭幅時のHUD/ride-top/ride-guide/minimap配置を調整し、iframe幅1200/1100/1000/980/900/760/600でブラウザ実測（重なりゼロ）

## バッチB（P1-8〜P1-10＋高優先P2）
8. [x] P1-8 routing.ts: 全体予算9.5秒・プロバイダ別上限（4.5/2.5/2.5s）・height予算/部分成功・Uターン再探索は残予算内。routing.test更新・追加、README/plan成功基準文言整合
9. [x] P1-9 rebuild-scenarios-index.mjs roundTrip対応、generateコメント更新、index.html 9コース、scenarios.testに実JSON54本の整合テスト（import.meta.glob）＋loadStaticRoute実形式テスト
10. [x] P2-11/13/14/15: minimap progressS/sig/非表示skip/setRoute同一参照、main lastLoc未解決フラグ、enterRide時transit EMPTY、startRide abort/失敗時クリア
11. [x] P2-12/16/17/18/19/20: sensors hold解放、ループ除去空間グリッド、history/route検証、routing応答検証・abort reason・height部分採用・routeHasElevation警告、ascent引継ぎ、履歴既定名、busGuideText

## バッチC（P2残・ドキュメント・ブラウザ確認）
12. [x] P2-21〜27: bridge Python wheelフラグ、初回probe失敗後の10秒再探索、README整合、SW v2・activate削除・waitUntil・style network-first、mapcacheタイムアウト・159注記、worker/package固定、READMEプライバシー、履歴全消去確認
13. [x] P2-28〜37: a11y aria-pressed/role/live/expanded/Esc、文言・見出し・MAC_SETUP/plan/README/コメント/log注記、ミニ地図幅クランプ
14. [x] 全検証: typecheck PASS・npm test 199件/22ファイル PASS・build PASS・code_health_check 5/5 PASS・ブラウザpreview（重なり実測、btnInfo/minimap、ブリッジsensor:false待機→デモ、シナリオ読込→走行）
15. [x] レビューreview.mdの対応状況欄とlogにP1全解消・残P2を記録、Hayato最終ゲート、commit/push、SC

## 残課題（次タスク以降）
- main.ts分割、MapView/MiniMap共通化、設定スキーマ・storage key共通化、クイック読込二重初期化、rAF停止、テストヘルパ共通化（review.md P2-1〜10）
- P2-16の残り（履歴点数上限・プロファイル間引き）、P2-21の残り（ブリッジ停止UI・GATT切断・NotFoundError・再接続上限）
- ブリッジCORS/Host制限（P2-22）、P2-26ルーターURL差し替え
- 実機CAD70/Mac実機/低速回線の再現確認、性能再計測
