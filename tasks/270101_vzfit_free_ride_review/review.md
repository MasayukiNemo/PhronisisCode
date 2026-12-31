# VZfitフリー走行モード中心コードレビュー（6神統合）

- 実施日: 2027-01-01
- 対象: `tasks/261230_vzfit_cycling/app` のフリー走行実装（`src/free_ride.ts` / `src/road_tiles.ts` / `src/map.ts` / `src/main.ts` / `src/route.ts` / `src/engine.ts` ほか）と、固定ルート・履歴・クイックセーブ・BLE/CAD70・Service Worker・画面・ドキュメント/テストとの接続
- ベースライン: `npm run typecheck` PASS、`npm test -- --run` 219件 / 23ファイル PASS（free_ride 15件、Kai実測）
- レビュー体制: Gaia / Hermes / Daedalus / Artemis / Metis / Athena を読み取り専用で並列招集。Kaiが重要指摘を実コード・既存テスト・一時再現テスト（実行後削除、appコードはベースラインに復帰）で裏取りして統合した。
- 要件根拠: `tasks/261231_vzfit_free_ride/brief.md` / `plan.md`（追補2件: 既定手動ペダル＋オートクルーズY/C任意ON、周辺z14 3×3直接先読み）、`tasks/261230_vzfit_cycling/brief.md` 追加25

## 総評

- P0（クラッシュ・データ損失・セキュリティ）は6神とも該当なし。履歴・クイックセーブ非保存、固定ルート復帰、SQL/HTML注入面、localStorage分離はコード上維持されている。
- 純粋ロジック（`free_ride.ts` / `road_tiles.ts` / `route.ts` 純関数）の分離とテストは強い。一方で、今回の追補で入れた「タイル読込状態」と「折り返し上限」の状態表現が不完全で、実走行を恒久停止させる P1 が2系統ある。
  - 読込成功した空タイル（主要道路ゼロ）を未読込と誤認し、永久に「地図データを読み込めません」で停まる。
  - `uturnStreak` が上限到達後に二度と解除されない／逆に複数行き止まりの交差点では上限が一度も発火せず無限往復する。Kaiの一時テストで両方再現済み。
- 異常系では「壊れたHTTP 200を成功としてService Workerに固定化」「失敗タイルを毎秒最大9本・バックオフなしで再取得」「開始待ちが最悪約150秒でキャンセル不可」が重なる。
- UXでは、フリー案内が分岐バナーと既存の曲がり角ガイドで二重化、プロファイルが延伸のたびに後退、Spaceキーが一時停止ダイアログ内のボタン操作を奪う、リザルト起点の「もう一度走る」で準備中表示が出ない。
- テストは純粋層に集中し、`main.ts` のフリー統合（開始・分岐・再計画・先読み・終了・再開・固定復帰）は自動テストゼロ。成功基準のUI/遷移項目はブラウザ手動記録のみに依存している。
- 判定: P1 8件、P2 24項目。P1を先に直し、その中でも状態機械2件（P1-1/P1-2）とSW/先読み異常系（P1-3/P1-4）を最初に処置するのが費用対効果が高い。

## 6神の観点と主な寄与

| 神 | 観点 | 主な寄与 |
|---|---|---|
| Gaia | 構成・状態設計・境界 | 空タイル誤認、案内二重ソース、RAF例外停止、500ms queryMainRoads負荷、free状態28変数分散、RouteData可変とengineキャッシュ、履歴/quicksave防御不足、ミニ地図ゲージ基準ずれ |
| Hermes | 外部I/O・タイル・SW・依存 | 実タイル/TileJSON/SW実測。壊れたHTTP200のSW固定化、バックオフなし・9並列、開始最悪150秒/5秒早切り、9タイル一括デコード約112ms、SWキャッシュ無制限、アプリシェル未キャッシュ、テンプレート現行成立確認 |
| Daedalus | 正しさ・バグ・性能 | 一時テストで再現: uturn-limit後の復帰不能、複数行き止まり交差点で上限未発火（無限往復）、空タイル恒久待機。oneway終端で開始不能、開始待ち155秒、待機中ポーリング、待機中統計加算 |
| Artemis | 要件トレーサビリティ・テスト | 成功基準10項目の充足表、main統合テストゼロ、巡航結線・分岐境界・先読みキャッシュ・表示追従・非保存テスト不足、実データfixture未使用と過大宣言、空タイル |
| Metis | 品質・UX・a11y・文書 | タッチ操作不能が未記載、リザルト起点の準備中表示欠落、Spaceキー横取り、非標準パッド+巡航ONの案内欠落、プロファイル後退、ダイアログ/文言/用語/化石ドキュメント多数 |
| Athena | E2E統合・横断リスク | 開始待ちと原因誤表示、uturn-limit/空タイルの出口なし、RAF/開始IIFEの例外境界なし、分岐時の交通キャッシュ全消去、再開表示同期、ミニ地図進捗残り、CAD70切断で巡航再開、開始中の固定ルート生成競合、bfcache BLE |

## P0

なし。

## P1（優先修正候補）

### P1-1 空タイル（主要道路ゼロの読込済みタイル）を未読込と誤認し、恒久待機する

- 出所: Artemis P0-1 / Gaia P1-1 / Daedalus P1-3 / Athena P2-3 / Hermes P2-3
- 該当: `src/free_ride.ts:221-234`（`tilesByZoom` は feature の `f.tile` からしか記録しない）、`src/free_ride.ts:243-245` と `src/road_tiles.ts:37-44`（クラス不一致・非LineStringは feature を返さないため、道路ゼロのタイルは `[]`）、`src/free_ride.ts:407-436`（`isAtFrontier` は `tilesByZoom` に無い隣接タイルを未読込とみなす）、`src/free_ride.ts:639-655`（frontier なら折り返しより待機を優先）、`src/map.ts:589-596`（空配列も成功としてキャッシュ）、`src/main.ts:958-960`（`features.length > 0` のときだけグラフへ追加）
- 根拠（Kai確認）: 主要道路ゼロの隣接タイルを取得成功してもグラフへ1件も渡らず、そのタイルは永久に未登録。境界に達すると status は毎回 `waiting-tiles` になり、2.5秒後から「地図データを読み込めません（通信を確認してください）」を出し続ける。通信は成功しており原因表示も誤り。仕様「未読込タイル待ちと読込済み途絶を区別」「読み込み中のまま恒久停止しない」（brief:49）に反する。開始ループでも空タイル9枚だと `rider.start()` が false のまま25回失敗し得る。
- 修正案: `MainRoadGraph` に `markTilesLoaded(z, x, y[])` を追加し、feature ループからタイル登録を切り離す。`MapView.prefetchMainRoadTilesAround` は成功タイルキー集合（失敗タイルは含めない）も返し、`FreeRider.addRoadFeatures(features, loadedTiles)` で記録する。空タイルは「読込済みだが先に主要道路なし」として折り返し／`uturn-limit`／専用ステータスへ進め、待機文言も「読込中」「通信失敗」「主要道路なし」の3状態に分ける。テストは空タイルで `waiting-tiles` にならないこと、失敗タイルは未loadedのままであることを追加。

### P1-2 折り返し上限（uturnStreak）の状態機械が「復帰不能」と「上限未発火」の両方に壊れている

- 出所: Daedalus P1-1 / P1-2（Kai一時テストで再現） / Athena P2-3 / Artemis P2-3
- 該当: `src/free_ride.ts:629-665`（`candidates.length >= 2` で streak リセット、`uturnStreak >= uturnCap` で break、リセットは `start()` 592 と `chooseBranch()` 726 のみ）、`src/main.ts:988-990`（uturn-limit は待機ヒントのみで復帰契機なし）
- 根拠（Kai再現、一時テストは削除済み）:
  - 復帰不能: 直線 primary の行き止まりで `extendIfNeeded` が `uturn-limit` になった後、行き止まり側ノードへ新しい主要道路を追加しても `extendIfNeeded` は `{extended:false, status:'uturn-limit'}` のまま（Kaiテストで `r2.extended === false`）。`uturnStreak` が3のまま残り、折り返しも先へ進む評価もできない。
  - 上限未発火: 十字路の3方向が行き止まり（primary）のグラフで `extendIfNeeded` を200回呼ぶと、`usedUturn` が毎回 true・`uturn-limit` は一度も発生せず走行距離が伸び続ける（Kaiテストで `limited === false`）。交差点通過のたびに streak が0へ戻るため。
- 仕様: 「行き止まりの連続（同じ区間の往復）は上限を設けて停車・案内」「タイル追加後に自動再開」（brief:20,27）。
- 修正案: streak を「未進展の折り返し回数」として再定義する。具体的には (a) 交差点通過ではなく「未訪問エッジへ進んだ／一定距離前進した」でリセット、(b) 既訪問エッジの再走破や新規エッジ追加がない折り返しは加算、(c) グラフに新規エッジが追加されたら上限を解除または減算して再評価、(d) `uturn-limit` の待機文言に一時停止メニューから終了できる旨を明記。再現テスト2件（uturn-limit後の新道路追加で再開、分岐付き複数行き止まりで上限発火）を常設する。

### P1-3 壊れたHTTP 200（HTML・空ボディ・ランダムバイト）が成功扱いされ、Service Workerに固定化される

- 出所: Hermes P1-1（実測・仕様調査） / Hermes P2-4 / Artemis P1-4
- 該当: `public/sw.js:65-72`（`res.ok` だけで無条件に `cache.put`、Content-Type・本文検証なし）、`src/road_tiles.ts:73-76`（`fetchRoadTile` は `res.ok` と `decodeRoadTile(strict=true)` のみ判定）、`src/road_tiles.ts:22-38`（空バイト・ランダムバイトは `VectorTile` が例外を投げず `layers=0` になる。既存 `free_ride.test.ts:85-88` も空/不正データに `[]` を期待）、`src/map.ts:591-594`（メモリキャッシュだけ削除しCache Storageは消さない）
- 根拠: Hermesの実測で、HTML 200と3分の1切り詰めは throw するが、空ボディ・ランダムバイトは throw せず `layers=0`。キャプティブポータル等のHTML 200（throw → 毎秒再試行、かつSWがHTMLを返し続ける）と、空/ゴミ200（例外なし → `Promise<[]>` が正常キャッシュされ永久に再取得されない）の両方で自己回復不能。`sw.js` は現行 `vzfit-map-v2` で帰属・版掃除以外の検証がない。
- 修正案: `sw.js` でキャッシュ前に Content-Type を検査（MVT/protobuf/octet-stream等のみ。style/json・fontは別扱い）、`fetchRoadTile` で `content-type` と `byteLength > 0` を検証し、不正時は `caches.open(CACHE_NAME)` → `cache.delete(url)` でSWからも除去する。`decodeRoadTile` は `transportation` レイヤが無いだけの正当な空タイルと破損を区別するため、Content-Type＋本文長の検証を主防衛にする。fetchモックの単体テスト（HTML 200、空200、503→再試行、SWキャッシュ削除）を追加。

### P1-4 タイル先読みの再試行・並列・キャッシュ運用（バックオフなし・9並列・無制限）

- 出所: Hermes P1-2 / P1-5 / P2-2 / P2-6、Gaia P1-4 / P2-9、Metis（タイルキャッシュ運用）、Artemis P2-7、Daedalus P2-3
- 該当: `src/map.ts:582-599`（3×3を最大9本同時fetch、失敗即削除）、`src/main.ts:951-965`（残り380m未満/待機中に1秒ごとに再評価、失敗タイルは毎秒最大9本再fetch）、`src/map.ts:511`（`roadTileCache` 上限なし・フリー終了/`leaveRide` でクリアなし）、`src/map.ts:514-558`（`resolveRoadTileConfig` 失敗をキャッシュしないためオフライン時は毎秒5秒タイムアウトのplanet取得が重なり得る）、`public/sw.js:1-20,65-72`（Cache Storageに件数/容量上限なし、版更新で旧 `/planet/<version>/` が孤児化、`cache.put` 失敗握り潰し）
- 根拠: Hermesの実測で1タイル展開200〜430KB、3×3合計約3.4MB。OpenFreeMapのオフライン基準は「1ダウンロード≦3,000タイル/50MB、≦4並列、自動リトライなし」（Hermes確認）。現実装は自動・1秒周期・9並列で基準から外れる方向。SWキャッシュも上限がなく、版付きパス更新で旧版が残る。メモリキャッシュはフリー終了後も残る。
- 修正案: 失敗タイルに `failedAt` と指数バックオフ（1s→2s→4s…上限30〜60s、ジッター）を持たせ、429は `Retry-After` 尊重、401/403/404は再試行しない。同時実行を4本程度のキューに制限。`roadTileCache` はLRU上限（例64タイル）＋フリー終了/`leaveRide`でクリア、`resolveRoadTileConfig` の失敗は短期ネガティブキャッシュ。SWは件数/容量上限と古い版プレフィックスの掃除を追加。テストはキャッシュヒット/失敗削除/再取得間隔/同時数/半径クランプ。

### P1-5 走行中のメインスレッド負荷（9タイル一括デコードと500msごとの全feature問い合わせ）

- 出所: Hermes P1-4（実測） / Gaia P1-4 / Daedalus P2-3 / Metis（長期走行）
- 該当: `src/map.ts:591-601`（`Promise.all(tasks).flat()` で9タイル一括）、`src/main.ts:955-960`（`.then` で `addRoadFeatures` をメインスレッド実行）、`src/main.ts:947-950` + `src/map.ts:790-808`（500msごとに `querySourceFeatures('openmaptiles', {sourceLayer:'transportation'})` 全件）、`src/free_ride.ts:182-196,219-237`（`featureSignature` が `processed` 判定前に毎回 `geometryLines` で全座標配列を生成・文字列連結）、`src/main.ts:966-968,923-940`（延伸ごとに `sliceRouteWindow`・`buildRouteCues` 全走査・`createProfile` 全SVG再構築）
- 根拠: HermesのNode実測で周辺3×3の展開3.4MB、`VectorTile`＋`toGeoJSON` 合計約112ms。走行フレーム予算は30fpsで33ms。ブラウザ実測は未実施だが、同程度の一括処理が走行中に乗る。`map.ts:299` コメント自身が `querySourceFeatures` を約8ms/レイヤと記載。待機中は毎秒同じ462〜466 featureを再投入し続ける。
- 修正案: デコードをWeb Workerへ移すか、1タイルずつ時間予算付きで分割。処理済みタイルキーを管理して未処理featureだけ渡す。`featureSignature` は `tile + id` があれば先に安価なキーで判定。`queryMainRoads` の定期実行は削除またはイベント駆動/低頻度（5〜10秒）へ。延伸時の再描画は差分または窓に限定し、プロファイルは窓表示にする。

### P1-6 フリー開始フローの待機上限・キャンセル・失敗原因・準備中表示

- 出所: Hermes P1-3 / Athena P1-1 / P2-4 / Artemis P1-1 / P2-4 / Metis P1-2 / Gaia P2-6/P2-7 / Daedalus P2-2
- 該当: `src/main.ts:1477-1566`（`btnFreeRide.disabled=true`、25回ループ、各回 `prefetchMainRoadTilesAround`（タイル最大6秒）＋200ms sleep、async IIFEにcatchなし）、`src/map.ts:569`（`!styleReady` で即 `[]` を返すため、遅い回線でmapロードが5秒超なら25×200ms≒5秒で失敗）、`src/main.ts:1481`（常に `els.setupHint` に準備中を書く）、`src/main.ts:1512-1513`（失敗文言は常に「主要道路の地図データを読み込めません」）、`src/free_ride.ts:546-594`（最近傍ノード1点のみ・restricted除外のためoneway終端付近では即false）
- 根拠: タイムアウト時は最悪 25×(6.0+0.2)≒155秒ボタン無効のまま「準備中」で、キャンセル手段がない（`cancelFreeStartPending` はボタン再有効化のみで押せない）。逆にstyle未読込は5秒で早切り。開始点300m以内に主要道路がない場合も通信エラー文言になる。リザルト画面の「もう一度走る」起点では `#screen-setup` が hidden のため準備中表示が画面に出ず、無反応に見える。oneway終端至近では何度押しても失敗する。
- 修正案: 開始全体に締切（8〜12秒）と `AbortSignal` を導入し、待機中はボタンを「中止」に切替またはEscで `cancelFreeStartPending`。`styleReady` 待ちは `map.once('load')` ベースにする。`prefetch` 結果と `start()` 失敗を分け「近くに主要道路がない」と「取得失敗」を別文言にし、失敗時は設定画面のカメラを元に戻す。準備中表示は `screen==='result'` なら `els.resultHint`、setupなら `els.setupHint` に出すヘルパーに統一。oneway終端は複数候補ノードを試す。開始IIFEにcatchを追加。

### P1-7 フリー走行の案内が二重ソースで、分岐バナー仕様から逸脱する

- 出所: Gaia P1-2 / Metis（曲がり角ガイド二重案内・待機ヒント優先順位） / Daedalus P2-7 / Artemis P1-5
- 該当: `src/main.ts:1862-1922`（`branchActive` は `distanceM <= FREE_RIDE.branchPromptM` の150m以内だけ有効、それ以外は `activeCue(routeCues, s)` が最大250m手前から右左折を表示）、`src/guidance.ts:75-82,96-150`（40°以上の幾何変化でキュー生成）、`src/main.ts:930`（フリーでも `buildRouteCues(r)` を全ルート生成）、`src/main.ts:1872`（待機ヒントは残り35m以内のみ）、`src/main.ts:905`（下部ヒントは残り距離に関係なく待機ヒントへ全面置換）
- 根拠（Kai確認）: 同一交差点で250〜150mは「右折」バナー、150m未満で「右へ｜おまかせ」へ切替。分岐候補1本の強制カーブや折り返しでも既存ガイドが出る。仕様「分岐バナーは前に進める選択肢が2本以上ある主要交差点だけ」「分岐は上部の既存ガイドバナー」に反する。残り380m以内に入ると走行中なのに下部ヒントが「読み込み中…」へ切り替わる。
- 修正案: フリー時は `activeCue` 分岐を抑止し、分岐バナーのみに一本化する（案内開始距離を `branchPromptM` と別定数に分けてもよい）。待機ヒントは停止中（速度≈0）または残り35m以内のときだけ表示し、35を `FREE_RIDE` へ定数化。ガイド副文/下部ヒントを入力種別テンプレートに集約し `← → / スティック`、`↓ / X おまかせ` を併記。

### P1-8 Spaceキーがボタン・一時停止ダイアログのネイティブ操作を奪う

- 出所: Metis P1-3 / Artemis P2-10 / Gaia P2-10
- 該当: `src/main.ts:2667-2674`（`freeMode && screen==='ride'` かつ `isEditableTargetForRide` でなければ Space を `preventDefault` して `toggleFreePause`）、`src/main.ts:843-849`（判定は input/textarea/select/contenteditable のみで button/a 等を含まない）、`index.html:323-345`（一時停止ダイアログ内のボタン）
- 根拠（Kai確認）: 一時停止ダイアログでフォーカス中の「走行を終える」に Space を押すと、ボタンが押されず代わりにダイアログが閉じて再開する。走行中に上部ボタン（視点・ミニ地図等）へフォーカスして Space を押しても押せない。README:33「入力欄フォーカス中は奪わない」の意図からも外れる。
- 修正案: `isEditableTargetForRide` を `input, textarea, select, [contenteditable], button, a, [role="button"], summary` へ拡張するか、Space分岐の先頭で `e.target.closest('button,a,[role="button"],summary,...')` なら return。一時停止メニューでは Space/Enter はフォーカス中ボタンに委ね、Esc/Startで閉じる。純粋関数化してテスト追加。

## P2（品質・UX・テスト・ドキュメント）

### 状態設計・例外・開始/終了の境界

- P2-1 フリー状態28変数の分散と4箇所の非対称リセット（`src/main.ts:251-280`, 1393-1408, 1522-1538, 2052-2060, 2088-2100）。`finishFreeRide` は `freePadMemory`/`freePrevSetup` 系を戻さず、`startRide` も一部を戻さない。`startRide`（1389-1458）と `beginFreeRideScreen`（1569-1622）は約40行重複。→ `FreeRideState` / `createFreeState()` / `enterRideScreen(r, {free})` を抽出。
- P2-2 `frame()` と開始async IIFEに例外境界がない（`main.ts:2191-2271`, 1484-1566）。例外1回で `requestAnimationFrame` が再予約されず走行恒久停止。到達可能トリガーは未特定（防御的）。→ rAF再予約を先頭/ finally にし、本体try/catch＋画面内エラー表示、開始IIFEにcatch。
- P2-3 `RouteData` in-place延伸と派生キャッシュの契約が暗黙（`engine.ts:138-143` の `position` キャッシュは `s` のみキー、`minimap.ts:311-312` はroute同一性で早期return、`profile` 事前計算）。→ `RouteData.revision` を `appendRoutePoints`/`truncateRouteAt` で更新しキャッシュキーへ。
- P2-4 履歴/クイックセーブの非保存防御が `main.ts` 呼び出し側のみ（`main.ts:795,1109,1585`、`history.ts:34-54,94` は `'free'` を許可、`quicksave.ts:101-129`）。→ `toHistoryEntry`/`makeQuickSave` で `openEnded || source==='free'` を拒否＋テスト。
- P2-5 `startFreeRide` が画面状態を検証しない（`main.ts:1467-1468` は `freeStarting||freeMode` のみ）。`screen==='ride'` 等から呼ばれると固定ルート状態を無言で破壊（現UIでは到達不能）。→ setup / result(フリー) のみ許可。
- P2-6 開始待機中に固定ルート生成が完了すると履歴追加・プレビュー更新が走る（`main.ts:1488-1518` は成功時にしか `routeSeq++`/`abort` しない、1253-1294）。→ 開始冒頭で中断。
- P2-7 失敗時に `resetSetupView` した設定画面カメラが戻らない（`main.ts:1483`）。→ 成功時のみ移動 or 失敗時復元。
- P2-8 フリー再開「もう一度走る」待機中の無反応・連打（`main.ts:2709-2712`, `1468` の無言return）、一時停止中の上部「終了」ボタンが無反応（`main.ts:2704-2707` + `1624-1625`）、開始中/終了後の画面フィードバック欠落。→ 待機状態のUI表示とポーズ中の終了導線統一。
- P2-9 到達不能分岐・重複（`main.ts:970-972` の `waiting-tiles` は `free_ride.ts:643` 仕様上到達しない、`main.ts:1587` と1608の重複、パッドヒント更新の重複 2136-2139/2157-2161）。

### 表示・UX・アクセシビリティ

- P2-10 フリーのプロファイルが延伸のたびに全再生成され、現在地ドットが左へ飛ぶ（`main.ts:935-936`, `profile.ts:30` が `s/route.total`、フリーは `ele=0` 固定）。→ 表示窓で `createProfile` するかフリー時は距離バー/簡易表示。テストは延伸前後のマーカー位置。
- P2-11 ミニ地図の進捗ゲージ基準が最大約100mずれる（`main.ts:1006-1020`。`minimap.setRoute` は `fromS` が100m動くまで差し替えないのに `minimap.update` は最新窓の `fromS` 基準値を渡す）。→ `Math.max(0, engine.s - freeLastMiniFrom)` を使う。
- P2-12 分岐再計画のたびに交通キャッシュ全消去（`main.ts:927` → `map.ts:831-841` の `resetRideTransit` が `transitStops`/`routeTransit` を空にし、駅・バス停の案内板/ミニ地図ラベルが消える・点滅）。→ `cutS` 以降だけ再投影または既存 stops を再使用。
- P2-13 延伸ごとに曲がり角ガイドの道路名キャッシュを全消去し、遠方の曲がり角は4.2秒で諦めて道路名が永久に出ない（`main.ts:931-934,1900-1919`、`CUE_ROAD_MAX_ATTEMPTS=6`、`location.ts:32`）。→ 延伸では消さず、再計画時のみ。回数ではなく距離基準で再試行。
- P2-14 CAD70接続→切断でオートクルーズが勝手に再開し得る（`main.ts:1656-1665,2219-2225`、`free_ride.ts:737-749`）。接続中に `freeCruiseEnabled` がtrueのまま保持される。→ 接続検知時にfalseへ落とす。
- P2-15 一時停止ダイアログのa11y: `index.html:323-345` は `role="dialog" aria-modal="true"` だが実体divでbackdrop・フォーカストラップ・`inert` なし、操作一覧にEscなし、クルーズ状態/切替表示なし（paused時は `main.ts:2296` で状態が消える）。→ `<dialog>` + `showModal()` またはフォーカストラップ、状態行追加。リザルト表示時は見出しへフォーカス移動（`main.ts:2031-2067`）、見出しをフリー文脈付きに、平坦0mの説明を追加。
- P2-16 文言・用語の不統一と情報欠落: HUDは「自動/休憩」、ソースは「クルーズ中」、ヒントは「オートクルーズ」、APIは `mode:'brake'`（`main.ts:866-879,2299-2314`）。HUDの `off` と `manual` がどちらも「手動」で区別不能。既定ヒントにBブレーキ・↓/Xおまかせ・Escが欠落（`main.ts:911-920`）。非標準パッド+巡航ONは `main.ts:917-919` がC切替/Space一時停止を出さない。入口 `index.html:33-37` の「おまかせ」「自動走行」は手動既定と誤読しやすい。`btn-quit` のラベル「終了」は一時停止メニューを開くだけ（`index.html:182`, `main.ts:2704-2707`）。`#demo-hint` の `aria-live` が10m刻み更新を読み上げる。→ 用語表を1箇所に集約し、ヒントを純粋関数化して全状態×入力をテスト。
- P2-17 タッチ端末ではフリー走行だけでなく走行ペダル自体が操作不能（`main.ts:2667-2694`、`sensors.ts:77-96` のキーボードとGamepadのみ、ポインタ/タッチ操作なし）だが、設定画面のフリー入口は表示され、README/briefの既知の制限には「タッチ用分岐ボタン」しか書かれていない。→ タッチ操作を追加するか、入口・README/briefに「キーボードまたはパッド必須（タッチのみでは漕げません）」と明記。
- P2-18 フリー待機中（速度0）も `RideEngine` の `elapsed`/`cadenceSum` が加算され続け、平均速度・平均ケイデンスが実態とずれる（`engine.ts:79-92`）。→ 待機中は統計を据え置くか待機時間を明記。
- P2-19 固定ルートの「もう一度走る」でミニ地図の進捗が最大1秒前回終了時のまま（`minimap.ts:311-319`, `main.ts:1440-1441`）。→ `resetProgress` または `update(...,0)`。bfcache復帰でBLE/ローカルブリッジが再開しない（`main.ts:2748-2750`, `ble.ts:517-528`）も併せて。

### データ・外部I/O・依存

- P2-20 タイルURLテンプレート解決が `{z}/{x}/{y}` の単純置換のみで `{s}`/`{ratio}`/TMS未対応、ホスト・キャッシュ名・クラス一覧が `map.ts`/`sw.js`/`mapcache.ts`/`road_tiles.ts`/`config.ts` に分散。`querySourceFeatures` 由来featureは `tile` を持たず `tilesByZoom` に入らない／prefetch由来と別署名で二重処理（`free_ride.ts:182-196,228-234`、`map.ts:790-808`）。`isAtFrontier` は最大zoomのみ・経度ラップなし、`access=private` 等は未除外。→ 変換/定数/正規化を `road_tiles.ts` 等へ集約し、テスト追加。仕様として残すならREADMEに明記。
- P2-21 オフライン基盤: `sw.js` は `tiles.openfreemap.org` のみ対象でアプリシェル（`index.html`/JS/CSS/worker）未キャッシュ、manifest/アイコンなし、SW登録がload後（`main.ts:2751-2757`）。README:126のオフライン表現は過大。`mapcache.ts:7-8` の `DEFAULT_TILE_TEMPLATE` は版ハードコードで `/planet` 失敗時に版更新後404。→ アプリシェルprecache・manifest・早期登録・版掃除・README修正。
- P2-22 依存と配布: `pbf`/`@mapbox/vector-tile` がキャレット指定（`package.json:17-19`、maplibre-glは固定）、`PbfReader` APIは密結合なので固定推奨。BSD-3/ISC/MITの第三者通知ファイルがdistにない。`public/maplibre-gl-worker.mjs` は手動コピー。`package.json` nameが `vzfit-cycling-skeleton` のまま。→ バージョン固定、NOTICE追加、worker同期スクリプト、名称整理。
- P2-23 長時間走行の単調増加: `pathEdges` 未剪定・`nextBranch` 先頭から毎回走査（HUD/ヒント5Hz）、`route.points`/`routeCues`/`createProfile`/`roadTileCache`/`MainRoadGraph.processed` が増え続ける（`free_ride.ts:603,671-696`、`map.ts:511`、`main.ts:923-940`）。→ 走破済みエッジ剪定またはカーソル、窓描画、LRU、長時間計測。
- P2-24 スナップ座標と `edge.lengthM` の不一致（`free_ride.ts:274-277` は元座標距離で最大2.5m差、`start()` の `minDistanceM=60` 判定に影響）、高緯度ではセル幅が2.5m未満になりスナップ漏れがあり得る（`free_ride.ts:106-107,314`）。日本の都市用途では軽微だが、メートル基準のセル設計へ。

### ドキュメントの化石文言

- `tasks/261231_vzfit_free_ride/brief.md:29`「デモ時は既定70rpm」→「巡航ON時は70rpm、既定OFF、手動rpm>0で上書き、0で巡航復帰」。
- 同 `brief.md:15`「既定は自動なので」→操舵はおまかせ、ペダルは既定手動と明記。`brief.md:38` 非スコープにタッチ操作不能を追記。`brief.md:59`「追加API・依存なし」→「新規外部サービスなし（既存maplibreの推移依存を直接宣言）」。
- `tasks/261231_vzfit_free_ride/plan.md:16`「フリー走行ボタン→自動前進」→ 既定手動で停止→↑/Aで前進、C/Yで巡航。`log.md:14`「無操作で自動巡航」は当時（既定ON）の実測と注記。
- `tasks/261230_vzfit_cycling/brief.md:108`「追加API・依存なし」、`plan.md:38-42` の初期ギア案（Y/X）と現行操作の矛盾に注記。
- `app/README.md:104` の `config.ts` 説明に `FREE_RIDE`/`MAP`/`CAM_LIMITS`/`DEVELOPMENT` を追記。`README.md:143`「実データ値の正規化」は実タイルfixtureテストが無い現状では「正規化ロジックの単体テスト」と表現を落とすかfixtureを追加。`README.md:149`「最大3×3」は `map.ts:581` が半径2（最大5×5）まで許容する実装との差、タッチ制限、キャッシュ永続・バックオフなし・フリー時プロファイル平坦・巡航既定OFFは毎回開始、を既知の制限へ追記。`README.md:34`「同じ始点」はスナップ後の開始地点と補足。

## 成功基準別の充足（Artemis統合）

| 成功基準（brief） | 実装 | 自動テスト | 判定 |
|---|---|---|---|
| SC1 設定から1操作開始・始点スナップ・未読込時案内・例外なし | あり（`main.ts:1467-1567`, `free_ride.ts:546-594`） | 純粋部のみ | 部分（開始待ち/失敗/oneway終端/キャンセル未テスト、P1-6） |
| SC2 主要道路のみ・細街路不使用・候補0で待機/折り返し | あり | あり（合成feature） | 部分（空タイルP1-1、実データfixtureなし） |
| SC3 既定手動・Y/C巡航・自動終了しない・観測条件・分岐間引き | あり | 巡航単体・openEnded・10分シミュ | 部分（巡航→engine結線テストなし、案内二重P1-7） |
| SC4 追補: 初期手動、3×3直接取得で境界越え停止なし | あり | URL/decode/fetch失敗のみ | 部分（prefetchキャッシュ/空タイル/再試行未テスト、P1-1/P1-3/P1-4） |
| SC5 モックPad全操作・非標準・キー代替 | あり | Pad読み取り単体 | 部分（キー横取りP1-8、キー/一時停止/フォーカス未テスト） |
| SC6 再計画の安全性・15mロック・自動選択・二値化 | あり | 基本のみ | 部分（uturn状態機械P1-2、境界/理由コード/oneway=-1未テスト） |
| SC7 延伸後の表示追従・残ラベルなし・二重延伸/リークなし | あり | map/route単体 | 部分（プロファイル後退P2-10、交通/道路名キャッシュP2-12/13、表示テスト不足） |
| SC8 一時停止/終了リザルト(engine.s)/もう一度/設定復帰/固定非破壊 | あり | main統合テストゼロ | 未検証（手動のみ、P1-6/P1-8/P2-8） |
| SC9 履歴/クイック非保存・固定ルート回帰 | コード上あり | 固定ルート既存199件、free非保存テストなし | 部分（P2-4） |
| SC10 純粋ロジック単体テスト・検証実行 | あり（219件/23ファイル） | 実測PASS | 部分（main統合・実データfixture・P1再現テストなし） |

## 推奨修正順序

1. P1-1 空タイルの読込済み集合（`markTilesLoaded`/loadedTiles返却）＋テスト。P1-2 uturnStreak再設計＋Kai再現2件の常設テスト。この2つは同じ状態機械系で、放置すると実走行が恒久停止/無限往復する。
2. P1-3 壊れた200の検証とSWキャッシュ除去、P1-4 バックオフ/並列制限/LRU/SW上限。あわせて P1-5 の負荷対策（まず `queryMainRoads` の500ms定期実行停止と未処理タイル管理、次にWorker/分割）。
3. P1-6 開始フローの締切・キャンセル・原因別文言・準備中表示、P1-7 案内一本化、P1-8 Spaceキー修正。
4. P2-10〜P2-15 の表示/UX（プロファイル、ミニ地図ゲージ、交通キャッシュ、道路名、CAD70、ダイアログa11y）。
5. P2-1〜P2-9 の状態整理と例外境界、P2-4 履歴防御、P2-20以降のデータ/文書整備。
6. 下記テスト計画を常設し、`main.ts` 統合を純粋なセッション状態機械へ切り出す。

## テスト計画（優先度順）

- 空タイル: `markTilesLoaded` で空タイルを読込済みにしたとき `extendIfNeeded` が `waiting-tiles` にならず折り返し/待機へ進む。失敗タイルはloadedにしない。空タイル9枚の開始点で無限リトライしない。
- uturnStreak: uturn-limit後に新規エッジ追加で再開する。分岐付き3方向行き止まりで上限が発火する。上限回数の正確な境界。
- road_tiles/map: 実z14 PBF fixtureで primary/trunk 抽出・minor/polygon除外、HTML200/空200/ランダム200の拒否、Content-Type検証、`prefetchMainRoadTilesAround` の3×3・半径クランプ・キャッシュヒット・失敗削除→次回再取得・同時数・styleReady待ち。
- フリー結線: `resolveFreeCadence` → `RideEngine.update` を300step回し、既定OFFで `s===0`、巡航ONで前進、手動優先、ブレーキ、CAD70優先、`raw` 異常値。`chooseBranch` の `no-route`/`none`/15m境界/連続再計画/`s`・`v` 不変、強制カーブで `nextBranch===null`、oneway=-1/文字列揺れ/MultiLineString/不正座標/スナップ境界。
- main統合（純粋セッション状態機械の抽出後）: 開始成功/リトライ/失敗/キャンセル/二重押し、pause中の入力無効、終了リザルトが `engine.s` 基準、設定復帰で固定ルート/プレビュー/カメラ復元、履歴/クイックセーブ `setItem` 0回、visibility切替のdtクランプ、入力要素/ボタンフォーカス時のSpace/C/矢印。
- 表示: `freeDisplayWindow`/`sliceRouteWindow`/`truncateRouteAt` の窓・補間、ミニ地図ゲージ、プロファイルの延伸前後位置、案内の分岐/待機優先順位、ヒント生成の全入力状態表。

## 未確認・留意

- Kaiが再実行したのは typecheck・テスト219件/23ファイル・一時再現テスト（削除済み）まで。ブラウザ実機確認（プレビュー）は今回未実施で、プロファイル後退・交通ラベル点滅・Spaceキー・タッチ操作はコード根拠の指摘。次タスク修正後にブラウザで再現/解消を確認する。
- Hermesの実測はNode環境での実タイル取得・デコード・TileJSON/SWコード確認。ブラウザでの9タイルデコード時間・SW Content-Type挙動・SafariのCache API/ITPは実機未検証。
- P1-3のSWキャッシュ除去はキャッシュ名 `vzfit-map-v2` の変更に依存するため、実装時は `mapcache.ts` の定数と同期する。
- P2-19のbfcache/固定ルート再開ミニ地図はフリー固有ではないが、同じ走行導線で再発するため併記した。
- 修正は次タスクで行う。本レビューではコード・テスト・ドキュメントの変更、commit、サーバー起動はしていない（一時再現テストのみ作成→削除、作業ツリーはベースラインに復帰）。
