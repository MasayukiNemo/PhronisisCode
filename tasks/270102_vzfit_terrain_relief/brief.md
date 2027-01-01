# brief: VZfit地形起伏表示の実験（既定OFF・切替可能）

## 背景・課題
根本さん「地面の起伏表示をリアルにすると描画が追い付かないだろうか。だいぶ快適になり最適化もすすんだので、やってみる価値はないか？」→「やってみよう。現在うまく動いている環境は壊さずに、切り替えられるように、という線はまもってくれ。その実験の段階についても、神々で分けて複数の目線で検討するのがいい気がする。」

## 神々の複数視点（詳細は `design.md`）
- Gaia: `src/relief.ts` に純粋設定・解決・DI `ReliefController` を閉じ込め、`MapView` は要求保持＋load適用＋error中継。`quality.ts` に `relief-` カリング除外1行。scenery/quicksave/sw/mapcacheは不変。既定OFF・Stage別ロールバック。
- Hermes: DEMはAWS Terrain Tiles（Mapzen/Tilezen、Terrarium、256px、z0-15、CORS `*`）を採用。MapLibreは `tileSize:256` / `maxzoom` 明示必須（既定512/max22は事故）。地理院系はNA/負値の独自エンコードで直接不可。SWは変更せずDEMはオンライン取得のみ。probe＋失敗時平坦フォールバック。既存SW v3は不変、DEMキャッシュは将来別名。
- Daedalus: MapLibre terrainは深度FBO＋1024²RTT＋128²メッシュ。走行pitch88/zoom24.7は眼高約0.2mでブロック崩壊・カメラ補正・RTT追加フレーム・GPUメモリ増のリスク。`EXT_color_buffer_float` 必須。hillshadeは名古屋平坦市街では効果小。MVPは安全第一で既定OFF・明示ONの実験。
- Metis: 視点パネル「起伏（実験）」のOFF/陰影/起伏、既定OFF、情景限定、失敗時自動OFF＋理由表示、ボタンは実状態と一致、`aria-pressed`/live status、既存画質/FPSは自動変更しない、README/既知の制限に明記。
- Artemis: Stage 0（ベースライン・神々設計）→Stage 1（hillshade/基盤）→Stage 2（terrain低誇張）→Stage 3（実測・採否判断）。既存238テスト不変、SW/quicksave不変、OFFでDEMリクエスト0、失敗・オフラインで走行継続。性能合格ラインとE2Eシナリオ。
- Athena: 既存記録「Terrariumをzoom24.7で試すとブロック状に崩壊」を再確認。既存キー/QuickSave v1/SWキャッシュv3不変、DEMはSW対象外、停車中トグルでも再描画されるよう `hasRideState=false`、走行カリング・ソースエラー集約・ミニ地図非適用。

## 実装した実験機能（Stage 0〜2）
- 既定OFF・新規キー `vzfit.relief.v1`（`off`/`hillshade`/`terrain`、未設定・不正・例外は`off`）。既存キーは不変。
- 走行中の「視点」パネルに「起伏（実験）: OFF / 陰影 / 起伏」を追加。情景モード時のみ有効（シンプルでは無効＋理由表示、シンプルへ切替で自動OFF）。フリー走行でも見た目のみの実験として選べるが、物理は平坦固定のまま（注記表示）。
- 陰影=hillshadeレイヤ（`relief-hillshade`、建物/道路の下、走行カリング除外、別DEMソース`relief-dem-shade`）。起伏=terrain（AWS Terrarium z14、exaggeration 0.35）＋同じhillshade層を別DEMソースで併用（地面ののっぺり感対策。DEMは2系統取得・パース、MapLibreの同一ソース併用警告を回避）。
- ON時に現在地のDEMタイルを1枚probe（Content-Type/PNG/非空/7秒）してから適用。失敗・オフライン・ソースエラー時は自動OFF＋理由メッセージで通常地図継続。DEMは `s3.amazonaws.com/elevation-tiles-prod` のみ、SWは触らず新しいキャッシュも作らない。
- MapViewは要求状態を保持してstyle load後に適用・解除。`setTerrain(null)`→層削除→ソース削除の順を保証、`hasRideState=false`＋`redraw()`で停車中トグルも反映。エラーはsourceId一致時のみ1回warn＋通知。
- 既存のscenery.ts/quicksave.ts/sw.js/mapcache.ts/play.bat/依存は不変。

## 判断の軌跡

| 論点 | 選んだ案 | 捨てた案 | 理由 |
|------|---------|---------|------|
| 既定と隔離 | 既定OFF、`vzfit.relief.v1` の別キー、情景限定、OFF時はrelief API呼び出し0 | 既存mapModeキーに3値追加／既定ON | 既存ユーザーの表示・保存・SWを一切変えず、未知値はOFFに丸めてロールバック可能にするため |
| DEMソース | AWS Terrain Tiles Terrarium z14、256px、tileSize256必須、maxzoom14 | 地理院dem_png直接／MapLibre demo（名古屋404）/Nextzen（APIキー） | CORS `*`・キー不要・名古屋実測あり・NAスパイクなし。地理院は独自符号化でMapLibre直接不可 |
| 適用対象 | 情景モード、OFF/陰影/起伏の3値、起伏時はterrain＋hillshadeを別DEMソースで併用 | シンプルでも有効／hillshadeとterrainを同一ソース併用／起伏時はhillshadeなし | シンプルの地平・既存表示を守る。同一ソース併用はMapLibreが別ソース推奨の警告を出すため別ソースにし、実機で「地面がのっぺり」との声を受けて起伏時も陰影を重ねるようにした |
| 安全性 | ON時probe→失敗/オフライン/エラーで自動OFF＋通常表示継続、SW/quicksave/scenery不変、停車中再描画保証 | DEMのSWキャッシュ追加／失敗を無視して継続 | 既存キャッシュ・走行・オフラインを壊さない。DEMキャッシュは容量・SW v4の別課題にする |
| 実験段階 | Stage0基盤→Stage1 hillshade→Stage2 terrain低誇張（本タスクで実装・既定OFF）、Stage3の定量性能/体感評価は次段階 | 走行フルterrainを既定ONで導入 | pitch88/zoom24.7の既知崩壊・RTT/メモリ負荷リスクがあるため、まずユーザーが明示ONで比較・OFFで即復帰できる状態にする |

## 検証
- typecheck PASS、テスト256件/24ファイル PASS（既存238件不変＋relief 18件）、build PASS、health 5/5 PASS。
- preview/開発ブラウザ実測: 既定OFFでDEMリクエスト0、ONでAWS DEM取得（hillshade/terrain適用）、OFFでsource/layer/terrain完全解除、シンプル切替で自動OFF＋ボタン無効＋理由表示、地形ONのスクリーンショット取得、新規コンソールエラー0（既知の未起動ブリッジ8765のみ）。
- 未確認・残課題: 走行中の定量fps/p95/長タスク/GPUメモリの3回計測、坂ルートでの見た目・マーカー追従・ブロック崩壊有無、オフライン/遮断時のブラウザ実測、実機Mac。Stage3の採否は次段階。DEMキャッシュ、SW/PWA対応、Worker化、フリー走行のDEM物理反映は非スコープ。
