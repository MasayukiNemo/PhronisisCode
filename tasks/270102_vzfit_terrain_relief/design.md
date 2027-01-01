# 地形起伏PoC 設計統合（6神統合・確定版）

## 前提・既知履歴

- 既存記録: `tasks/261230_vzfit_cycling/brief.md:95` に「実DEM地形（Terrariumをzoom24.7で試すと地形がブロック状に崩壊）」で不採用の履歴。今回のPoCはこの再検証を含む。
- 絶対条件: 現在うまく動いている環境を壊さない。既定OFF、明示ON/OFF、既存のシンプル/情景・画質/FPS・固定ルート/フリー走行・履歴/クイックセーブ・SWキャッシュv3を不変にする。

## 6神の結論

- Gaia（構成・境界）: 新規 `src/relief.ts` に純粋設定（`ReliefMode='off'|'hillshade'|'terrain'`、`vzfit.relief.v1`）、`resolveRelief`、source/hillshade/terrain定義、DIの`ReliefController`を集約。`MapView`は要求保持＋`load`適用＋error中継のみ。`quality.ts`の`isRideCulledLayer`に`relief-`除外1行。`scenery.ts`/`quicksave.ts`/`sw.js`/`mapcache.ts`は不変。source→hillshade→terrain追加、terrain null→layer→source解除の順序保証、例外時ロールバック。
- Hermes（DEMソース・外部I/O）: 採用はAWS Terrain Tiles（Mapzen/Tilezen、Terrarium、`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`、z0-15、CORS `*`、キー不要、名古屋実測あり、NAスパイクなし）。`raster-dem`は`tileSize:256`と`maxzoom`明示が必須（既定512/max22は事故）。MVPは`maxzoom:14`・`encoding:'terrarium'`。地理院`dem_png`/`dem5a_png`・GSJは独自符号化（NA/負値の2の補数）でMapLibre直接不可、変換前提のため見送り。MapLibre demo terrainはアルプスのみで名古屋404、NextzenはAPIキー必須のため不可。SWは`tiles.openfreemap.org`のみのまま変更せず、DEMはオンライン取得のみ（将来は別名`vzfit-dem-v1`等で別キャッシュ）。probe＋失敗時平坦フォールバック。帰属: Mapzen/Tilezen (AWS Open Data); SRTM/USGS, GMTED2010, ETOPO1。
- Daedalus（実装・性能）: MapLibre 6.23.1のterrainは深度FBO＋1024²RTT＋128²メッシュで、pitch88/zoom24.7は眼高約0.2m、カメラ埋没・カメラ補正・RTT follow-upと既存30fps同期`redraw()`の競合・GPUメモリ増のリスクが大きい。名古屋平坦市街ではhillshadeの見た目効果も小さい。`EXT_color_buffer_float`必須。`centerClampedToGround`既定true、`updateRide`の同一状態スキップが停車中トグルで再描画されない点に注意。走行フルterrainを既定/標準にしない。
- Metis（UX・文書）: 視点パネル「地図表示」直下に「起伏（実験）: OFF/陰影/起伏」、既定OFF、情景モード限定、シンプルでは無効＋理由表示、シンプル切替で自動OFF。注記は「固定ルートは見た目のみ、フリー走行は3D起伏ON開始時のみDEM標高を起伏ガイドと坂速度に使う」に更新（旧「フリー走行は平坦固定」は削除）。ON時probe/読み込み中/失敗/オフラインを状態表示し、失敗時は自動OFF＋平坦継続。画質/FPSは勝手に変えない。`aria-pressed`/グループARIA/live status、既存デザイン踏襲、README/MAC_SETUPに帰属・既知の制限。
- Artemis（段階・検証）: Stage 0（ベースライン計測・提供元机上検証）→Stage 1（基盤＋hillshadeのみ）→Stage 2（terrain低誇張）→Stage 3（定量性能・体感評価と採否判断）。各Stage独立コミット可能な設計、OFFでDEMリクエスト0・style差分0、既存238テスト不変、SW/quicksave不変。性能合格ライン（軽量30fps情景で平均fps-2以内、p95+10%/+4ms以内、新規50ms超long task 0、5分で単純増加なし）、E2Eシナリオ（OFF不変、ON/OFF復元、固定/フリー、走行中トグル、低速回線、DEM遮断、オフライン、リロード、キルスイッチ）。
- Athena（E2E・失敗モード）: 既知のzoom24.7崩壊履歴を再確認。既存キー/QuickSave v1/SWキャッシュ`vzfit-map-v3`不変、DEMはSW対象外。`setTerrain(null)`とsource/layer解除の完全復元、`relief-`の走行カリング除外、停車中トグルでの`hasRideState=false`＋`redraw()`、DOMマーカー/ルート線の地形追従は要目視、ミニ地図には適用しない。エラーは`sourceId===relief-dem`のみ集約し自動OFF。オフラインは地図・走行継続でDEMは平坦。フリー走行のDEM取得はterrain ON開始時のみ行い、失敗・遅延しても走行開始/延長を止めず、開始時に間に合わなければその走行は平坦（OFF扱い）で継続する。

## 確定方針

1. 既定OFF・新規キー`vzfit.relief.v1`のみ（`off`既定、不正・例外は`off`）。既存のlocalStorage/SW/QuickSave/既存テストは変更しない。
2. `src/relief.ts`＋`MapView.setRelief`＋`main.ts`の単一トグル。UIは視点パネル「起伏（実験）」のOFF/陰影/起伏。情景モード時のみ有効、シンプルでは無効＋理由、シンプル切替で自動OFF・保存off。
3. OFF時はMapLibre relief API呼び出し0・DEMリクエスト0・style差分0。`off`初期状態は`applyRelief`早期returnで完全に既存動作のみ。
4. 採用DEMはAWS Terrain Tiles Terrarium z14、`tileSize:256`、`minzoom:0`、`maxzoom:14`、encoding `terrarium`。`attribution`明記。`relief-hillshade`は建物/道路より前に挿入し走行カリングから除外。
5. hillshade層は常に専用DEMソース`relief-dem-shade`を使い、terrainは`relief-dem`を使う（別ソースでMapLibre警告を回避）。実機で「起伏は感じるが地面がのっぺり」とのフィードバックを受け、terrain時もhillshadeを重ねて地面の陰影を出す（DEMは2系統取得・パース）。terrain誇張は既定0.5（視点パネルの「起伏の誇張」スライダーで0.1〜1.0に調整可、localStorage `vzfit.reliefExaggeration.v1`、起伏ON中は即反映）、hillshade単体/併用のexaggerationは0.85へ強化。加えて「下り坂でカーソルが空中に浮く」との声を受けたが、ソース確認の結果MapLibre 6.23.1のMarkerは`map.project`経由でterrain込み投影済み（平坦なのは`_flatPos`のみ）で手動投影は不要だった。実効原因は勾配演出のアイコン上下逆補正（`riderOffsetPx`）が地形上で浮いて見えることだったため、terrain有効時だけこの上下補正を0にする（位置はMarkerの地形投影に任せる。平坦/起伏OFFは既存挙動を維持）。
6. ON時は現在地のDEMタイルを1枚probe（7秒timeout、`image/png`、非空）してから適用。失敗時は`reliefFailed`ラッチで自動OFF＋理由表示、通常地図・走行を継続。適用後のDEMソースエラーも `isReliefSource(sourceId)`（`relief-dem` / `relief-dem-shade` の両ソース）で自動OFF。オフラインはDEM未取得のため自動OFF（SWキャッシュは増やさない）。
7. 走行中terrainは明示ON時のみ試せる実験とし、Stage 3で定量性能（fps/p95/longtask/GPUメモリ）・坂ルートでの視覚/マーカー追従/崩壊有無を評価して採否を決める。既定ONにはしない。
8. フリー走行は、起伏OFF/陰影で開始すれば従来どおり物理平坦固定・DEM取得なし。3D terrain ONで開始した場合だけDEM標高を経路点に載せ、起伏ガイドと既存坂モデル（勾配・速度・獲得標高）に使う。開始時の状態を走行中は維持し、起伏の途中切替では物理を変えない。DEMは開始時最大3秒・延長時最大2秒の待ち上限内で取得し、開始時に間に合わない場合はその走行を従来どおり平坦で継続する（延長時の不足ノードは0mにせず直前の標高で補間し、DEM到着後に再取得）。固定ルートの物理には使わない。
9. クイックセーブには保存しない。画質/FPSは自動変更しない。ミニ地図には適用しない。SW/mapcache/quicksave/scenery/play.bat/依存は不変。
10. ロールバックは`vzfit.relief.v1`をOFFにするか、`relief.ts`関連差分をrevertすれば従来環境に戻る。Stage 3の採否・既定値変更は別判断・別コミット。
11. フリー起伏ガイド（`src/free_profile.ts`/`profile.ts`/`dem_tiles.ts`）: 3Dと同じAWS DEMを経路沿い10m間隔で再サンプルし、横は現在地150m後方＋350m前方の固定500m窓、縦は3Dの起伏誇張に連動した固定スケール（`PROFILE_VERTICAL_GAIN=1`、窓内が収まらない場合のみ縮小）で描く。`spanM`/`terrainExaggeration`未指定の固定ルートは従来の自動スケールのまま。窓の再作成は右端到達（3m手前）・35°以上の曲がり角通過・分岐再計画（窓内なら同一範囲で差し替え）のみで、経路延長では行わない（地図ライン・ミニ地図のみ更新）。延長と表示窓の分離により、旧実装の約120mごとのリスライス・縦横スケール変動を解消した。DEM欠損ノードは`eleKnown=false`で直前標高を使い、タイル境界は端値クランプのため3Dと数m差が出る場合がある。プロファイルは表示専用で、エンジンの勾配・獲得標高・経路点は変えない。
12. 一時停止UI（`main.ts`/`index.html`/`ride_info.ts`）: `ridePaused`を固定/フリー共通にし、Space/Esc/右上「一時停止」で開く。現在コースは`rideOrigin`（scenario/history/quick/generated）とフリー開始地点から純粋関数`buildPauseRideInfo`で生成し、固定シナリオはチップ「シナリオ 5km」＋タイトル＋距離/獲得標高、フリーは開始地点町名/座標＋DEM/平坦＋現在距離を表示する。固定ルートではフリー専用の操作表・オートクルーズを隠し、「走行を終える」で設定画面へ戻る（従来の終了先を維持）。一時停止中は`ridePaused`でエンジン更新・描画を止め、再開時に`lastFrameAt`をリセットする。フリー専用のパッドStartは従来どおりフリーのみ。

## Stage 3予備計測（参考・単発）
- 条件: devサーバー（5173）、情景、軽量画質、30fps、フリー走行、約4秒サンプル、`__vz.relief.setMode`で切替、各1回（3回中央値・GPUメモリ・長タスクは未実施）。
- OFF: rAF avg20.2ms / p95 33.4ms / >50ms 2件、Map render間隔 avg35.0ms / p95 55.6ms / >50ms 7件（起動直後の揺らぎ含む）。
- 陰影: rAF avg19.0ms / p95 33.4ms / >50ms 3件、render avg32.1ms / p95 44.0ms / >50ms 4件。OFFと同程度。
- 起伏: 適用3秒後 rAF avg32.5ms / p95 66.8ms / max416.6ms / >50ms 14件、render avg36.0ms / p95 82.5ms / max410.9ms / >50ms 19件。適用8秒後も rAF p95 50.0ms / >50ms 8件、render p95 70.4ms / >50ms 12件。DEM 17タイル取得。
- 所見: この環境・条件では3D起伏は明確なフレーム落ちがあり、hillshadeは軽い。予備値のため正式な採否は3回計測・GPU/メモリ・坂ルート確認後。

## Stage 3 ユーザー実機フィードバック
- 根本さんが5km「ガーデンふ頭から笠覆寺」（05_4、獲得標高59m目安）で確認: 「なにも問題ない。陰影はよくわからなかった、起伏でも重さをかんじなかった。」
- 所見: 動作上の問題なし。hillshadeは平地〜低丘陵・走行高zoomでは視覚差が分かりにくい。terrainは体感上の重さなし（自動予備計測のフレーム落ちは体感されず、単発dev計測/環境差の可能性）。追加フィードバック「起伏に陰影つけるともっとらしくなる？なんとなく起伏は感じるが地面がのっぺりしてる」を受け、terrain時もhillshadeを別DEMソースで併用するよう変更し、hillshade単体もexaggeration 0.45→0.65→0.85へ強化。既定OFF・情景限定は維持。
- 追加フィードバック「フリーモードだとメイン画面の起伏と起伏ガイドの起伏が合っていない」「一番右にカーソルが到達するか曲がり角を曲がったら起伏マップを再描画」「一時停止時に今プレイしているシナリオを出してほしい」を受け、6神（Gaia/Hermes/Daedalus/Metis/Artemis/Athena）でレビュー。原因は (a) 経路延長のたびの窓リスライスと縦横スケール変動、(b) プロファイルの縦スケールが3D誇張と無関係なmin/max正規化、(c) 道路頂点間の線形補間でDEMの丘を欠落、(d) DEM欠損ノードの0m確定。対策として固定500m窓・右端/35°曲がり角/分岐再計画でのみ再描画・DEM10m再サンプル・3D誇張連動の固定スケール・欠損は直前標高補間・標高範囲/倍率ラベルを実装した。Hermesのソース確認でDEMデコード（Terrarium式）・画素中心補間・z14オーバーズームはMapLibreと一致することを確認（3Dの`queryTerrainElevation`は誇張乗算後の値）。一時停止は固定ルートにも広げて共通メニュー化し、`rideOrigin`からシナリオ/履歴/クイック/生成/フリーを表示する。

## Stage 3で残る評価項目
- 走行中の定量性能（平均fps、p95フレーム間隔、long task、GPU/JSメモリ、DEMタイル数・失敗数）の3回計測
- 坂ルートでの見た目・地形ブロック崩壊の有無、ライダーマーカー/ルート線/ピンの追従
- DEM遮断・オフライン・低速回線の実ブラウザ確認、Mac実機
- 走行フルterrainを残すかhillshadeのみ/プレビュー限定にするかの採否判断
