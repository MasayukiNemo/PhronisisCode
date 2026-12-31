# log: VZfitフリー走行レビュー指摘の修正

## 実行記録

| 日付 | 内容 | 結果 |
|------|------|------|
| 2027-01-01 | 根本さん「やろう」→ review.md P1 8件＋主要P2の修正タスク開始。brief/plan作成 | 実装着手 |
| 2027-01-01 | P1-1/P1-2: `MainRoadGraph.markTilesLoaded`/`hasTile`、`FreeRider.addRoadFeatures(features, loadedTiles)`、取得済みタイルの重複処理防止、uturnStreakを訪問済みセグメントと新規エッジ追加で再設計（交差点通過でのリセットを廃止） | コード＋再現テスト追加 |
| 2027-01-01 | P1-3/P1-4: `fetchRoadTile` の Content-Type/空ボディ/破損検証とCache Storage削除、`RoadTileHttpError`（429 Retry-After）、`prefetchMainRoadTilesAround` を `{features, loadedTiles}` 返却・同時4本・指数バックオフ・64タイルLRU・styleReady待ち・config失敗ネガティブキャッシュに変更、`leaveRide` でクリア。`sw.js` を v3 に上げ、MVT Content-Typeのみキャッシュ・最大3000件・旧 `/planet/<版>/` 掃除。`mapcache.ts` のキャッシュ名もv3へ同期 | コード＋テスト追加 |
| 2027-01-01 | P1-5/P1-6/P1-7/P1-8: 走行中の500ms `queryMainRoads` を廃止し1秒先読み＋処理済みタイル管理へ。開始を12秒締切・中止ボタン/Esc・style待ち・原因別文言・リザルト準備中表示・画面ガードに変更。フリーは `routeCues=[]` でactiveCueを抑止し分岐/待機のみ、待機ヒントは停止中/終端35m以内のみ。Spaceはボタン等の操作要素でネイティブ優先 | コード実装 |
| 2027-01-01 | 主要P2: プロファイルを表示窓＋`profileBaseS`で相対更新、ミニ地図ゲージを実窓基準、分岐再計画は `reprojectRideTransit` で駅・バス停を保持、フリー時はcue道路名キャッシュを消さない、CAD70接続で巡航OFF固定。一時停止ダイアログにbackdrop/フォーカス循環/Esc/クルーズ状態・切替。リザルト見出しフォーカス・フリー文脈・平坦表示。入口文言/用語/ヒント純粋関数/タッチ制限明記。`frame` 先頭rAF＋例外境界、開始IIFE catch、履歴/クイックのfree/openEnded拒否、RouteData.revision、engine停止中統計、minimap force、プロファイル/ミニ地図修正 | コード実装 |
| 2027-01-01 | テスト追加15件（219→234件/23ファイル）: 空タイル、uturn-limitからの新道路再開、分岐付き複数行き止まり上限、oneway=-1、ヒント文言3件、Content-Type/HTML200/空200/429、prefetch 3×3キャッシュ/バックオフ/同時4本、history/quicksave free拒否。route/engineの既存テストにrevision・停止中統計の検証を追加 | 234件 PASS |
| 2027-01-01 | ドキュメント: README/MAC_SETUP/261230・261231のbrief/plan/log更新（既定OFF・テスト234件・v3・依存表記・タッチ制限・旧ギア案注記）。package名 `vzfit-cycling`、依存を `3.0.0`/`5.2.1` 固定にしlock更新 | 完了 |
| 2027-01-01 | 検証: typecheck PASS、テスト234件/23ファイル PASS、build PASS、health 5/5 PASS。previewブラウザ（再ビルド後・新SW v3）: 既定手動で速度0・距離0、Space一時停止でbackdrop表示・ボタン上SpaceがpreventDefaultされない・クルーズ切替→再開でオートクルーズ、dev=15で1.72km走行しタイル境界越えも停止・待機なし、プロファイル窓ドットが延伸で左端に戻らない、終了リザルト「おつかれさま（フリー走行）」・見出しフォーカス・獲得標高（平坦）、設定復帰、新規コンソールエラー0（既知の未起動ブリッジ8765のみ） | PASS |

## 修正ファイル

- アプリ: `tasks/261230_vzfit_cycling/app/src/{config,route,engine,profile,minimap,free_ride,road_tiles,map,main,history,quicksave,mapcache}.ts`、`src/style.css`、`index.html`、`public/sw.js`、`package.json`/`package-lock.json`、`README.md`、`MAC_SETUP.md`
- テスト: `src/{free_ride,map,history,quicksave,route,engine}.test.ts`
- タスク文書: `tasks/261230_vzfit_cycling/{brief,plan}.md`、`tasks/261231_vzfit_free_ride/{brief,plan,log}.md`、本タスク

## Hayato最終ゲート

| 日付 | 判定 | 内容 |
|------|------|------|
| 2027-01-01 | FAIL（軌跡のみ必須修正、他3点PASS） | 4点判定: 仕様逸脱PASS（brief必須5項目充足、P1-1〜8実装確認、typecheck/234件23ファイル/health 5/5を実測再確認）/ バグ致命傷PASS（P0・データ破壊なし。空タイルloaded・uturn再設計・SW v3 Content-Type/3000件/旧版掃除・先読み4並列/バックオフ/LRU・開始12秒締切/中止・Space委譲を差分確認。残リスクは404系再試行とSW put/delete競合の軽微のみ）/ 手続きPASS（brief/plan/log/参照レビュー揃い。誤記: log残課題「P2-8 Worker化」はP1-5）/ 軌跡FAIL（brief.mdに決断の軌跡表なし）。必須修正: brief.mdへ軌跡表4列追加＋誤記修正。修正後commit/push→SC可 |
| 2027-01-01 | PASS（必須修正後にcommit） | 軌跡表追加と誤記修正を確認。4点: 仕様逸脱PASS / バグ致命傷PASS / 手続きPASS / 軌跡PASS。commit/push→SCへ |

## 未確認・残課題

- 実機ゲームパッド各機種/OS、実機CAD70併用、実ブラウザでのWorker/オフライン/Safariは未確認。
- 大規模リファクタ（P2-1のFreeRideSession抽出、P1-5 Worker化、アプリシェルprecache/manifest、第三者通知、bfcache BLE、高緯度スナップ）は非スコープとして残す。
- 失敗タイルの再試行は指数バックオフになったが、オフライン時は上限30秒で試行継続し、画面文言は2.5秒後に通信確認メッセージになる。

## 自己検証

- 必須項目数: 5 / 通過数: 5 / 通過率: 100%
  1. P1-1〜P1-8のコード＋テスト解消（空タイル/uturn2件を常設テスト化、Content-Type/バックオフ/同時4/開始/案内/Space）
  2. typecheck PASS、234件/23ファイル PASS、build PASS、health 5/5 PASS
  3. previewブラウザで既定手動・一時停止ダイアログ・オートクルーズ・タイル境界越え1.72km・リザルト・設定復帰・エラー0確認
  4. 固定ルート・履歴/クイック非保存・CAD70非回帰（既存219件含む234件PASS、history/quicksave free拒否テスト、CAD70接続時巡航OFFコード）
  5. README/MAC_SETUP/タスク文書更新、Hayato最終ゲートPASS、commit/push、SC
