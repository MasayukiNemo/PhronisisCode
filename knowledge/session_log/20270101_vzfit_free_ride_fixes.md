# 20270101 VZfitフリー走行レビュー指摘の修正（P1全件＋主要P2）

## 発火点
根本さん「やろう」。前タスク `tasks/270101_vzfit_free_ride_review/review.md`（6神レビュー、P0なし・P1 8件・P2 24項目）で提案した修正順序に沿って実装するタスク。

## 流れ
- 新規タスク `tasks/270101_vzfit_free_ride_fixes/` を作成し、P1 8件＋主要P2を実装。
- P1-1 空タイル: `MainRoadGraph.markTilesLoaded/hasTile`、`prefetchMainRoadTilesAround` が `{features, loadedTiles}` を返却、`FreeRider.addRoadFeatures(features, loadedTiles)`。取得済み空タイルは折り返し対象、失敗タイルだけ待機対象に。
- P1-2 uturnStreak: 訪問済みセグメント集合と新規エッジ追加で進展判定。uturn-limit後の新道路追加で再開、分岐付き複数行き止まりで上限発火。Kai再現2件を常設テスト化。
- P1-3/P1-4: `fetchRoadTile` のContent-Type/空ボディ/破損検証とSWキャッシュ削除、429 Retry-After、prefetchの同時4本・指数バックオフ・64タイルLRU・config失敗ネガティブキャッシュ・styleReady待ち、`sw.js` v3（MVT限定キャッシュ・最大3000件・旧planet版掃除）、`mapcache` v3同期。
- P1-5〜P1-8: 走行中の500ms queryMainRoads廃止と処理済みタイル管理、開始12秒締切・中止/Esc・原因別文言・結果画面の準備中表示、フリー案内を分岐バナー/待機のみに一本化、Spaceキーの操作要素委譲。
- 主要P2: プロファイル表示窓とprofileBaseS、ミニ地図ゲージ基準、交通再投影保持、cue道路名キャッシュ保持、CAD70接続で巡航OFF、ダイアログbackdrop/フォーカス循環/Esc/クルーズ行、リザルトfocus・フリー文脈・平坦表示、文言/ヒント純粋関数/タッチ制限、frame例外境界、history/quicksaveのfree拒否、RouteData.revision、engine停止中統計、minimap force、ドキュメント化石文言、package名/依存固定。
- 検証: typecheck PASS、234件/23ファイル PASS、build PASS、health 5/5 PASS。previewブラウザで既定手動・一時停止・オートクルーズ・dev=15で1.72km走行（タイル境界越え停止なし）・リザルト・設定復帰・新規コンソールエラー0。
- Hayato最終ゲート: 初回FAIL（briefに決断の軌跡表が無い＋log誤記）→軌跡表追加・誤記修正→PASS。
- task commit `ca76e07`。

## 判断
- 非スコープ: FreeRideSession抽出、Worker化、アプリシェルprecache/manifest、第三者通知、bfcache BLE、高緯度スナップは次以降の課題に残す。
- SWキャッシュ名を v2→v3 に上げて既存の壊れたキャッシュを切る。`mapcache.ts` と同期。
- 失敗タイル再試行は指数バックオフにしたが、404系も再試行対象のまま（軽微な残リスク）。

## 検証と残ったモヤモヤ
- 実機Pad各機種/OS・実機CAD70・オフライン実機・Safariは未確認。
- 失敗タイル再試行はオフライン時上限30秒で継続し、画面は2.5秒後から通信確認メッセージ。SWのcache.putとremoveCachedRoadTileの理論的競合は軽微リスクとして残る。
- バックグラウンドのpreviewサーバー/tabは検証に使用（プロセス停止はしていない）。
