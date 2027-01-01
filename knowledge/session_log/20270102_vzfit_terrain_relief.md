# 20270102 VZfit地形起伏表示の実験（陰影・3D起伏・既定OFF）

## 発火点
根本さん「地面の起伏表示をリアルにすると、やはり描画が追い付かないだろうか。だいぶ快適になりかつ最適化もすすんだので、やってみる価値はないか？」→「やってみよう。現在うまく動いている環境は壊さずに、切り替えられるように、という線はまもってくれ。その実験の段階についても、神々で分けて複数の目線で検討するのがいい気がする。」

## 流れ
- 6神（Gaia/Hermes/Daedalus/Metis/Artemis/Athena）を読み取り専用で並列相談し `tasks/270102_vzfit_terrain_relief/design.md` に6神統合の確定版を記録。
- 既知履歴（`brief.md:95` にTerrarium zoom24.7でブロック崩壊の不採用）とDaedalusのRTT/深度FBO/眼高0.2mリスクを踏まえ、既定OFF・明示ONの実験としてStage 0（ベースライン）→Stage 1（基盤＋hillshade）→Stage 2（terrain低誇張0.35）→Stage 3（定量性能・体感評価と採否）を設計。
- 実装: `src/relief.ts`（新キー`vzfit.relief.v1`、`off|hillshade|terrain`、resolveRelief、hillshade挿入位置、ReliefController、AWS Terrarium z14/256pxのprobe）、`quality.ts`の`relief-`走行カリング除外、`map.ts`配線（style load適用、エラー中継、`hasRideState=false`＋redraw）、視点パネル「起伏（実験）」UI、probe失敗/ソースエラー時は自動OFF＋理由表示、情景限定・シンプル切替で自動OFF。
- 既存のSW v3、QuickSave v1、scenery、mapcache、画質/FPS、依存は不変。既定OFFはrelief API呼び出し0・DEMリクエスト0。
- テスト: `relief.test.ts` 16件追加、既存238件不変で254件/24ファイル PASS、typecheck/build/health 5/5 PASS。ブラウザでOFF時DEM 0件、hillshade/terrainのON/OFF解除、シンプル切替、地形ONフリー走行、スクリーンショット、新規エラー0を確認。
- Hayato最終ゲート: 初回WARN（design.mdがHermes待ち暫定版のまま）→確定版更新→PASS。
- task commit `c7b64a4`。

## 判断
- DEMはAWS Terrain Tiles（Mapzen/Tilezen、Terrarium z14、256px、tileSize256/maxzoom14明示）。地理院系は独自符号化で直接不可、MapLibre demoは名古屋404、NextzenはAPIキー必須のため見送り。
- hillshadeとterrainは排他（terrain時はhillshade層を外す）；既定OFF・情景限定・失敗/オフライン時は平坦へ自動復帰。SW/QuickSave/sceneryは触らない。
- フリー走行は物理平坦固定のまま、見た目だけの実験として明示ON可能にし注記を表示。
- Stage 3の定量性能計測（fps/p95/longtask/GPUメモリ）、坂ルートでの視覚・マーカー追従・崩壊確認、DEM遮断/オフライン実機、Macは次段階の残課題。既定ONへの変更は別判断。

## 検証と残ったモヤモヤ
- ブラウザ実測は開発サーバー（5173）で実施。テスト後localStorageのreliefキー削除・mapModeを元のsceneryへ復元。previewの定量計測は未実施。
- 非致命注記: 保存terrainのリロード時はprobe未経由で直接適用（エラーハンドラで自動OFFに収束）、切替probe中の旧effective表示。
- 追加のStage 3予備計測（dev 5173・情景・軽量・30fps・フリー走行・約4秒・各1回）: 陰影はOFFと同程度だが、3D起伏はrAF p95 66.8→50.0ms、render p95 82.5→70.4ms、>50ms 14→8件/4秒と明確なフレーム落ち。正式な3回計測・GPUメモリ・坂ルートは未実施。
- 根本さん実機フィードバック（5km ガーデンふ頭から笠覆寺 05_4）: 「なにも問題ない。陰影はよくわからなかった、起伏でも重さをかんじなかった」。動作問題なし。hillshadeは平地〜低丘陵で分かりにくく、terrainの体感負荷はなし。既定OFF・情景限定は維持し、hillshadeの扱いと既定変更は次判断。
- 追加フィードバック「起伏に陰影つけるともっとらしくなる？なんとなく起伏は感じるが地面がのっぺりしてる」→ 起伏（terrain）時もhillshadeを重ねるよう変更。hillshade専用DEMソース`relief-dem-shade`とterrain用`relief-dem`に分けてMapLibreの同一ソース警告を回避し、hillshade exaggerationを0.45→0.65へ強化。テスト256件/24ファイル、build/health PASS、ブラウザで両ソース・hillshade・terrain・警告/エラー0を確認。Hayato WARN（log判断表とdesignの旧記述）→docs更新でPASS。
