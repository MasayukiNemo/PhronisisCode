# log: VZfit地形起伏表示の実験

## 実行記録

| 日付 | 内容 | 結果 |
|------|------|------|
| 2027-01-02 | 根本さん「やってみよう。現在うまく動いている環境は壊さずに、切り替えられるように」「実験の段階についても神々で分けて複数の目線で検討」→ タスク作成、6神を読み取り専用で並列招集 | 6神相談開始 |
| 2027-01-02 | 6神全員受領。詳細は `design.md`。要点: 既知のzoom24.7崩壊履歴、DEMはAWS Terrain Tiles Terrarium、`tileSize:256`/`maxzoom`必須、新キー`vzfit.relief.v1`、ReliefController分離、情景限定、失敗時自動OFF、SW/quicksave/scenery不変、Stage0→1→2→3の段階、性能合格ライン | 設計確定 |
| 2027-01-02 | Stage 0: typecheck PASS、238件/23ファイル PASS、build PASSのベースライン記録 | 完了 |
| 2027-01-02 | Stage 1/2実装: `src/relief.ts`（型・保存・resolve・hillshade挿入位置・ReliefController・DEM probe）、`quality.ts` relief-除外、`map.ts` 配線、`main.ts`/`index.html` の視点パネル「起伏（実験）」（OFF/陰影/起伏、既定OFF、情景限定、probe、失敗ラッチ、シンプル切替でOFF）、README/MAC_SETUP更新 | 実装完了 |
| 2027-01-02 | 検証: typecheck PASS、254件/24ファイル PASS（既存238不変＋relief16件）、build PASS、health 5/5 PASS | PASS |
| 2027-01-02 | ブラウザ（dev 5173）実測: 起動時 relief=null・DEMリクエスト0。情景モードで陰影ON→raster-demソース/hillshadeレイヤ追加・status「陰影を表示中」・localStorage hillshade。起伏ON→terrain `{source:'relief-dem',exaggeration:0.35}`・hillshade層削除・status「起伏を表示中」。OFF→source/layer/terrain null・localStorage off。シンプル切替→自動OFF・ボタンdisabled・「情景モードで使えます」。スクリーンショット取得。新規コンソールエラー0（既知8765のみ）。テスト後localStorage reliefキー削除・mapMode元のsceneryへ復元 | PASS |
| 2027-01-02 | 未実施: 走行中の定量性能計測（fps/p95/longtask/GPUメモリ）、坂ルートでの視覚確認、DEMブロック/オフラインの実ブラウザ確認、Mac実機。Stage3の採否判断は次段階 | 残課題 |
| 2027-01-02 | Stage 3予備計測（dev 5173・情景・軽量画質・30fps・フリー走行・約4秒・各1回、`__vz.relief.setMode`で切替）: OFF rAF avg20.2ms/p9533.4/over50 2、render avg35.0/p9555.6/over50 7（初回ノイズ含む）。陰影 rAF avg19.0/p9533.4/over50 3、render avg32.1/p9544.0/over50 4。起伏は適用3秒後 rAF avg32.5/p9566.8/max416.6/over50 14、render avg36.0/p9582.5/over50 19。さらに5秒待った後 rAF avg23.2/p9550.0/over50 8、render avg34.2/p9570.4/over50 12。DEV 17タイル取得。陰影はOFFと同程度、起伏は明確にフレーム落ち（この環境では重い）。単発予備値なので3回中央値・GPUメモリ・坂ルート・長タスクは未実施 | 予備データ（Stage3本計測は残） |
| 2027-01-02 | 根本さん実機フィードバック: 5km「ガーデンふ頭から笠覆寺」（05_4・獲得標高59m目安）を試し「なにも問題ない。陰影はよくわからなかった、起伏でも重さをかんじなかった」。エラー・操作不能なし。陰影は平地〜低丘陵・高zoomでは変化が分かりにくい。起伏は体感上の重さなし（予備計測のフレーム落ちは体感されず、単発dev計測/環境差の可能性）。既定OFF・情景限定は維持し、Stage3本計測・hillshadeの扱い（廃止/強化/補助）は次判断 | ユーザー確認済み |
| 2027-01-02 | 追加フィードバック「起伏に陰影つけるともっとらしくなる？なんとなく起伏は感じるが地面がのっぺりしてる」→ terrain時もhillshadeを重ねる方針へ変更。hillshade専用DEMソース`relief-dem-shade`（terrainは`relief-dem`）に分けてMapLibreの同一ソース警告を回避。hillshade exaggerationを0.45→0.65へ強化、terrain時も常にhillshade層を表示。テスト18件に更新（分離ソース・併用・解除順序・失敗時両ソース掃除） | typecheck PASS、256件/24ファイル PASS、build PASS、health 5/5 PASS。ブラウザでterrain時に両ソース＋hillshade層(source relief-dem-shade)＋terrain有効、警告・エラー0を確認 |

## 判断の軌跡

| 論点 | 選んだ案 | 捨てた案 | 理由 |
|------|---------|---------|------|
| 既定と隔離 | 既定OFF・`vzfit.relief.v1`・情景限定・OFF時はrelief API呼び出し0 | 既存mapModeキーに3値追加／既定ON | 既存環境を壊さず、未知値OFFでロールバック可能にするため |
| DEMソース | AWS Terrain Tiles Terrarium z14、256px、`tileSize:256`/`maxzoom`明示 | 地理院直接／MapLibre demo／Nextzen | キー不要・CORS・名古屋実測・NAスパイクなし。地理院は独自符号化で直接不可 |
| 併用 | 起伏時はterrain＋別ソースhillshadeを併用（実機フィードバックで排外から変更） | 同一ソースでhillshade+terrain併用（MapLibre警告）／hillshadeなし | MapLibreの同一ソース警告を避けつつ、実機で「地面がのっぺり」との声を受け、別DEMソースで陰影を重ねるため（DEMは2系統取得・パース） |
| 安全性 | ON時probe、失敗・エラーで自動OFF＋理由表示、SW/quicksave/scenery不変 | DEMをSWキャッシュ／失敗無視 | 既存キャッシュ・オフライン・走行を守る。DEMキャッシュは別課題 |
| 段階 | 本タスクでStage1/2を既定OFFで用意し、Stage3の定量性能・体感評価は次段階 | 走行フルterrainを既定ON | 既知の崩壊・RTT負荷・カメラ眼高リスクのため、明示ONで比較しOFFで即戻せる状態にする |

## Hayato最終ゲート

| 日付 | 判定 | 内容 |
|------|------|------|
| 2027-01-02 | PASS | 4点: 仕様逸脱PASS（既定OFF・新キー`vzfit.relief.v1`・情景限定・SW/quicksave/scenery/既存238件不変）／バグ致命傷PASS（254件/24ファイル・typecheck再実行一致、ReliefController順序・冪等・ロールバック・他terrain不干渉・エラー自動OFF確認）／手続きPASS（6神並列→Stage設計→実装→検証→ブラウザ実測、残課題明記）／軌跡PASS（design.mdを6神統合・確定版へ更新、Hermes結論と確定方針10項目・Stage3評価項目を反映）。非致命注記: 保存terrainのリロード時はprobe未経由で直接適用（エラーハンドラで自動OFFに収束）、切替probe中の旧effective表示。commit/push→SCへ |
| 2027-01-02 | WARN→PASS | 追補（起伏+陰影併用）4点: 仕様逸脱PASS（shade/terrainソース分離・常時hillshade層・exaggeration 0.65・isReliefSource両ソース・既定OFF/情景限定/SW/QuickSave不変）／バグ致命傷PASS（状態遷移4経路・失敗時両ソース掃除・テスト18件実在）／手続きPASS（256件/24ファイル・typecheck・build・health 5/5・ブラウザ確認と後始末記録）／軌跡WARN（log判断表の「排外」・design 6項のsourceId===relief-demが実装と矛盾）→該当2行を現実に合わせて更新しPASS確定。commit/push→SCへ |
