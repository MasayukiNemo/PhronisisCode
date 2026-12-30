# ブラウザサイクリング（骨格）

VZfit 風のブラウザサイクリングアプリの骨格。地図で始点・終点を指定すると自転車ルートが自動で引かれ、ケイデンス（CAD70 またはデモの ↑ キー）でコースを進む。

## 起動

```bash
npm install
npm run dev
```

Windows の Chrome または Edge で http://localhost:5173/ を開く（Web Bluetooth は HTTPS または localhost が必要）。

その他のコマンド:

| コマンド | 内容 |
|---|---|
| `npm test` | モデル・CSC パーサ・ルート計算の単体テスト（vitest） |
| `npm run typecheck` | TypeScript 型チェック |
| `npm run build` | 型チェック + 本番ビルド（`dist/`） |
| `npm run preview` | ビルド結果の確認（http://localhost:4173） |

## 操作

1. 始点は名古屋市瑞穂区田辺通四丁目17番地付近がデフォルト。地図をクリックすると終点を指定（ルート表示後のクリックで始点から変更）。「サンプルコース」は田辺通四丁目〜熱田神宮 5.18km
2. プレビューの「このコースを走る」を押す
3. 走行:
   - 「CAD70を接続」で Web Bluetooth のデバイス選択 → iGPSPORT CAD70 を選ぶ
   - 未接続ならデモ走行: ↑ キー、またはゲームパッドの A ボタン（標準配列 button 0。非標準配列は face button 0〜3 のいずれか）
     - 一定リズムでタップ: タップ間隔からケイデンスを換算（直近5回の平均、20〜160rpm。例: 1秒に1回で60rpm）
     - 長押し（0.6秒以上）: 90rpm 固定
     - タップが止まると約2.3回分の間隔（最大4.5秒）で 0rpm へ
     設定パネルにゲームパッドの接続状態・押下中のボタン番号、走行ヒントに「タップ入力: xxrpm」等を表示（接続後、ページ上でボタンを一度押すと認識される）
   - 走行画面はレースゲーム風の低い追従視点: pitch 81°、zoom 19.8、注視点は進行方向 6m 先、上パディング 200px で自機を画面下寄りに置く。自機マーカーはミント色の矢印（回転は進行方位）。開発時は `window.__vz.cam` で pitch/zoom/lookAhead/topPad を調整できる
   - カメラは毎フレーム更新し、視点プリセット切替・スライダー変更・建物切替は τ=0.22秒で滑らかに補間。走行開始時は俯瞰寄り（pitch 40 / zoom 16）から街路視点へグライドして入る
   - 始点Uターン自動調整: BRouter のルートが最初の200m以内に「始点から35m以上離れて25m以内へ戻る」場合を U ターンと判定し、戻り地点付近を新しい始点にして最大3回まで再探索。成功時は始点ピンを移動し、プレビューに「始点がUターンしない位置へ自動調整されました（約XXm移動）」を表示
4. HUD の「推定モデル」で式と定数を表示。「視点」で傾き・ズーム・先読み・上余白をスライダー調整でき、P1〜P3 の3プリセットに保存/適用できる（localStorage に保存）。終点到達でリザルト画面

## 構成

| ファイル | 役割 |
|---|---|
| `src/main.ts` | 画面遷移・HUD・入力・rAF ループ |
| `src/map.ts` | MapLibre GL JS（OpenFreeMap liberty、3D 建物）・ルート描画・追従カメラ |
| `src/routing.ts` | BRouter 自転車ルート取得・直線フォールバック・シード読込 |
| `src/route.ts` | 距離・標高・方位・勾配の幾何計算 |
| `src/model.ts` | 推定パワー・抵抗・平衡速度・仮想慣性（純粋関数） |
| `src/engine.ts` | 走行シミュレーション（固定ステップ 1/30s） |
| `src/csc.ts` | BLE CSC 0x2A5B のパースとケイデンス算出 |
| `src/sensors.ts` | Web Bluetooth（CAD70）とキーボードデモの入力源 |
| `src/profile.ts` | 標高プロファイル SVG |
| `src/config.ts` | モデル定数・UUID・エンドポイント |

## 推定モデル

- 推定パワー: P = 200W × min(ケイデンス, 160) / 100
- 抵抗: F = m g sinθ + Crr m g cosθ + ½ ρ CdA v²
- 平衡速度: P/v = F を数値解（上限 90km/h）
- 慣性: 平衡速度へ時定数 τ で追従（加速 1.2 秒 / 惰性 2.5 秒）
- 定数: m=85kg, Crr=0.005, CdA=0.40, ρ=1.2, g=9.81、勾配 ±15% クランプ、前方 60m 平均
- センサー: 2.5 秒通知が途切れたら 0rpm、ケイデンス平滑 τ=0.8 秒

実測はケイデンスと時間のみ。速度・パワー・距離は仮定モデルからの推定値（UI に「推定」表記）。

## データ・帰属

- 地図: MapLibre GL JS + OpenFreeMap（`https://tiles.openfreemap.org/styles/liberty`、3D 建物レイヤを含む）。© OpenFreeMap, © OpenMapTiles, Data from OpenStreetMap contributors
- ルート生成: BRouter 公開サーバー `https://brouter.de/brouter`（profile=trekking）。コミュニティ運営・無保証のため、失敗時は直線の簡易コースにフォールバック
- `public/seed/nagoya.json`: 上記 BRouter で生成した固定シード（田辺通四丁目〜熱田神宮 約5.0km）。始点は田辺通四丁目17番地付近（136.9468, 35.1245。住所代表点 136.947083, 35.12455 だと BRouter が開始直後にUターンするため約25m西へ調整）
- 地図から駐車場の「P」アイコンと道路番号シールド（「30」等）を非表示（POI シンボルレイヤーの filter に parking 系クラス除外、shield レイヤーは visibility none）
- 3D建物は liberty 既定の `fill-extrusion-opacity: 0.8` を 1 に変更して不透過で描画（遠景の半透過を解消）
- 視点調整パネル: pitch 60〜89、zoom 17.5〜25、先読み 0〜40m、上余白 0〜600px。建物は 通常 / 低い（高さ×0.35）/ なし を切替。プリセット初期値 P1=81°/19.8/6m/200px/建物通常、P2=85°/20.5/4m/100px/建物低い、P3=76°/19.4/10m/280px/建物通常。保存先は localStorage `vzfit.camPresets.v1`（building フィールド。旧プリセットは building=1 として読込）
- MapLibre の上限は maxPitch 89 / maxZoom 25。OpenFreeMap のベクタタイルは z14 までなので zoom 21 を超えるとオーバーズームで地図が粗くぼやける（建物の近接確認用）
- 地図タイル・ルート API は無料・API キー不要。公開アプリ化する場合は各サービスの利用規約と帰属表示を確認する

## 既知の制限（骨格段階）

- CAD70 の Web Bluetooth 実機確認は未実施（接続 UI・パーサ・テストは実装済み）
- 走行結果の保存なし（リザルト表示のみ）
- 住所検索・往復周回・変速・心拍・推定カロリーは非スコープ
- 地図クリックで 2 点が近すぎるとルートが極端に短くなる
- 3D タウン（fable52-gta6 / poruruba/openworld_citymap ベース）は P3 候補。View 差し替えで将来追加する
