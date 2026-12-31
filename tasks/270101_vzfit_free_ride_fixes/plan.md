# plan: VZfitフリー走行レビュー指摘の修正

## 方針

review.md のP1 8件と主要P2を、状態機械（空タイル・uturn・開始）→I/O（road_tiles/map/SW）→UI/表示（案内・Space・プロファイル・交通・ダイアログ）→防御/テスト→文書の順で実装する。既存の固定ルート契約（`openEnded`既定false等）は変えない。

## 実装タスク

1. [x] config/route/engine: FREE_RIDE定数追加、RouteData.revision、engine parked統計、profile baseS/窓
2. [x] free_ride: 空タイルloaded集合、uturnStreak再設計、ヒント純粋関数、テスト追加
3. [x] road_tiles/map: Content-Type/空ボディ検証、SW削除、prefetch batch/loaded、バックオフ/同時4/LRU、styleReady待ち、reproject transit、leaveRideクリア
4. [x] public/sw.js: Tile Content-Type検証、キャッシュ上限/版掃除
5. [x] main/index/style: 開始締切/中止/原因別文言/リザルト準備中、案内一本化、Space/操作要素、プロファイル窓、ミニ地図基準、交通再投影、CAD70、ダイアログa11y/クルーズ行、リザルト、文言/touch、例外境界
6. [x] history/quicksave防御、minimap force、既存テスト調整＋新規テスト
7. [x] README/MAC_SETUP/tasks文書更新、package固定/名称
8. [x] 検証（typecheck/test/build/health/ブラウザ）、Hayato最終ゲート、commit/push、SC
