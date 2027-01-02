# plan.md — 実装計画

## アーキテクチャ

- フロント: Vite + TypeScript + 素の DOM + `main.ts` のモジュール状態（初期案の購読ストアは未導入）。テストは vitest
- 地図: MapLibre GL JS + OpenFreeMap（キー不要ベクタタイル）。帰属表示必須。スタイル URL は設定値化
- ルーティング: Valhalla bicycle 主（幹線優先）＋BRouter＋FOSSGIS OSRM bike フォールバック＋大圏直線フォールバック。`src/routing.ts` で抽象化
  - 主: Valhalla `https://valhalla1.openstreetmap.de/route`（costing:bicycle、`use_roads=0.9`・`use_living_streets=0.1`、shape polyline6）＋標高 `/height`
  - 副: BRouter `https://brouter.de/brouter`（profile=trekking、標高付き GeoJSON）
  - 副2: FOSSGIS OSRM `routing.openstreetmap.de/routed-bike`（標高なし）
  - 非常: 大圏直線補間（現在は固定64点）。UI に「簡易コース（坂なし）」明示。経路生成全体は9.5秒予算（Valhalla 4.5s / BRouter 2.5s / OSRM 2.5s、Uターン再探索も予算内）
  - 規約遵守: ユーザー操作時のみ生成、平均10回/分・1req/s 以下、IndexedDB 直近20件キャッシュ、シードコース同梱
- 標高・勾配: Valhalla `/height`（複数チャンクは部分採用）または BRouter 標高、`gradeAt` の前方60m平均勾配（`MODEL.gradeWindowM`）、±15% クランプ
- 進行状態: 累積距離 s の1次元のみ。位置・方位・勾配・残距離は Route から関数で導出。固定ステップ 1/30s
- センサー: Web Bluetooth 直呼び（navigator.bluetooth）。CSC 0x1816 / 0x2A5B を startNotifications。初回通知は基準として破棄。EMA τ=0.8s（下降は τ=0.35s）、0〜240rpm クランプ（推定パワーは160rpmで頭打ち）、2.5秒無通知で 0rpm。通知が続いてもクランク回転数が変わらなければ直近の回転間隔×2.2（1.0〜2.5秒）で 0rpm（回転イベント基準の鮮度判定）。キーボードデモを同じ CadenceSource インターフェースで実装
- 走行モデル（推定・純粋関数）
  - P = 200 × min(cad,160)/100 W（cad=0 で 0）
  - F_res = m·g·sinθ + Crr·m·g·cosθ + 0.5·ρ·CdA·v²、m=85, Crr=0.005, CdA=0.40, ρ=1.2, g=9.81
  - 平衡速度 v_eq: P/v = F_res を [0.1, 25] m/s で数値解（P=0 かつ登りは 0）
  - 慣性: dv/dt = (v_eq − v)/τ、加速 τ=1.2s、惰性 τ=1.2s（停止時の減速を速く。ケイデンス下降 τ=0.35s）。v<0.5km/h かつ cad=0 で v=0 クランプ
  - 当初案のモデル A（v=(cad/60)×D_eff の差し替え保持）は未実装。現在は抵抗・パワー釣り合いモデル＋「1漕ぎの進み」設定。定数は config 1箇所に集約し説明パネルと共有
- 画面: Setup（地図クリックで始点→終点、プレビュー、センサー接続/デモ切替、シードコース）→ Ride（追従地図＋HUD＋標高プロファイル＋モデル説明パネル）→ Result（数値表示のみ）
- View 境界: 当初案の View インターフェース分離は未導入。現在は `MapView` と `MiniMap` を直接利用し、将来 StreetView 等を足す場合は共通インターフェース化を検討
- 配信: GitHub Pages（HTTPS）または localhost。バックエンド・API キーなし

## タスク分解

0. [x] T0 仕様確定（brief 成功基準の確定）— 2026-12-30 根本さん回答5問で確定
1. [ ] T1 BLE 実機スパイク（0.5人日）— 接続 UI・CSC パーサ・ユニットテストは実装済み。CAD70 実機での確認（接続、0→60→0rpm 追従 ±5rpm、2.5秒無通知で 0rpm、逆回転のカウント有無、OS ペアリング有無での chooser 挙動、再接続、タブ非表示時の挙動、生ログ）は未実施
2. [x] T2 ルーティング・地図疎通（0.25人日）— 2026-12-30 ブラウザ（Chrome 158 / localhost）で BRouter CORS・GeoJSON 取得・MapLibre + OpenFreeMap liberty（3D 建物）描画を確認
3. [x] T3 走行モデル一気通貫プロトタイプ（0.5人日）— デモ入力→平滑化→モデル→累積距離 s→地図追従→ゴール→リザルトをブラウザで通し確認。ユニットテスト 24 件（T3 時点）
4. [x] T4 始点・終点→ルート生成→地図描画の統合（0.5人日）— 地図クリック 2 点→BRouter→ルート描画・プレビュー。シード読込も確認
5. [x] T5 走行シミュレーション本実装（0.5〜1.0人日）— 骨格実装・確認（HUD、標高プロファイル、推定バッジ、モデル説明パネル、追従カメラ pitch 58）
6. [x] T6 ゴール判定・リザルト・エラー/退避表示（0.25人日）— ゴール→リザルト確認。終了・コース設定復帰・未接続時デモ退避を実装
7. [ ] T7 実機通し検証と調整（0.25人日）— デモでの通しは確認済み。CAD70 実機 + Web Bluetooth での通し確認待ち
8. [ ] 任意（P3）: Photon 住所検索、履歴保存、実写ストリートビュー、効果音、3D 建物、3DタウンView（fable52-gta6 / poruruba/openworld_citymap ベース）（往復周回は追加18でシナリオ固定コースとして実装済み）
9. [x] 任意（Phase 2・根本さん先行共有 2026-12-30）: ゲームパッド操作＋フリー走行モード（2026-12-31追加25でMVP実装。詳細は `tasks/261231_vzfit_free_ride/`。ギア変速と標高は未実装）
   - 入力（当初案。現行は 2026-12-31追加25のとおり A=ペダル、左スティック/十字左右=分岐、X/下=おまかせ、Y=オートクルーズ、B=ブレーキ、Start=一時停止、ギアは非スコープ）: Gamepad API（標準配列）。左スティック＝交差点での方向指示、Y＝ギアアップ、X＝ギアダウン、B＝ブレーキ（押下中）。キーボード代替も用意
   - フリーラン: 道路グラフ上の現在位置と進行方向を持ち、交差点で左スティックの倒し方向に合う分岐を選び、走りながらコースを延伸する。道路グラフの入手方法（OSM ローカルグラフ / BRouter 都度生成 / Valhalla の分岐指定など）は Phase 2 開始時に検証
   - ギア: 同じケイデンスで進む距離が変わる（ペダル1回転あたりの発展距離で定義）。推定モデル（パワー仮定）との整合を Phase 2 で決める。段数・初期値は未定
   - ブレーキ: B 押下中は強い減速、離すと惰性。停止後は自動で止まる
   - 骨格への影響（今回は未実装）: 入力源を `CadenceSource` から `ControlInput`（cadence + gearUp/Down + brake + steer）へ広げられる構造にしておく。`RideEngine` にギア・ブレーキ状態を足せる余地を残す
   - 先行実装（2026-12-30）: ゲームパッド A ボタン（標準配列 button 0）をデモペダルとして実装済み（`gamepadPedalPressed`、`sensors.test.ts`）。A 押下中はデモと同じ目標 90rpm、離すと惰性。設定パネルにゲームパッド接続状態を表示

## 依存関係

```
T0 → T1 ───────────┐
  └→ T2 → T3 ──────┴→ T4 → T5 → T6 → T7
```

## 実装状況メモ（2026-12-31 レビュー後）

- 実装済み: Valhalla主ルート（bicycle幹線優先・`/height`標高・経路生成全体9.5秒予算（Valhalla 4.5s/BRouter 2.5s/OSRM 2.5s）・中断）→BRouter→OSRM→直線フォールバック、始点Uターン自動調整、行って戻るループ除去（ルート全域の自己戻りループ。BRouter実ルート・シナリオ読み込み・履歴復元・シナリオ生成ツールに適用。`roundTrip: true` の意図した往復・周回は読込・履歴復元で保持）、シナリオ54本（各距離9本=片道6＋往復3。片道は厳選した始点→終点、往復は始点→目的地→別ランドマークの帰り経由地→始点。Valhalla幹線優先＋標高で焼き込み、`tools/generate-scenarios.mjs` で再生成可能）、履歴（最大10件、localStorage、容量超過時は古い順に削除）、CAD70 待機/自動再接続/バックオフ、視点3プリセット、ミニ地図、ゲームパッド/↑デモ入力、Screen Wake Lock、maplibre worker の本番ビルド対応、Service Worker＋名古屋地図キャッシュ（Cache Storage）、地図表示のシンプル／情景切替（既定シンプル、実行時 paint/sky/light オーバーレイ、localStorage `vzfit.mapMode.v1`）、走行ナビ（方位＋回転コンパス、現在地の道路名/町名、曲がり角ガイド＋曲がった先の道路名）、走行画面の軽量化（基本27層以外を走行中非表示・背景ぼかし廃止・タイルフィーチャキャッシュ・CSSコンパス・画質 高/標準/軽量 既定=軽量 `vzfit.mapQuality.v1`）、フレームレート安定化（rAF間引き＋MapLibre同期redraw＋fadeDuration0、ミニ地図は簡略レイヤー・DPR1・1秒更新、地名検索のbbox高速化）、BRouter 403/タイムアウト時のFOSSGIS OSRM bikeフォールバック（両方失敗時のみ直線）、「1漕ぎの進み（m/回転）」設定（既定5.6、1.5〜15.0、`vzfit.development.v1`、平坦速度=ケイデンス/60×設定値＋勾配比補正）、勾配の体感（デッドバンド±0.4%＋tanh飽和(基準2.5%)の複合キュー: 地平線シフト±160px相当/pitchは登りのみ最大4°/zoom呼吸/HUD勾配色、τ0.5秒、ライダー矢印は上余白を逆補正。下り速度線は3コマ/秒級の低下を実測したため撤去）、CPU張り付き対策（フレームレート60/30/20/15/10の5段階 既定30、停車中など同一状態ならupdateRideのjumpTo/redraw省略、HUD 5Hz＋差分書き込み、プロファイル更新skip、ミニ地図1秒＋同位置skip）、追加軽量化（神々探索: engine.positionのsキャッシュ、gamepad 50msスロットル、updateRideのpadding同梱＋整数topPad＋数値比較、地名キャッシュの再試行制限＋nameフィルタ、MapコンストラクタpixelRatio・renderWorldCopies/validateStyle/refreshExpiredTiles無効・transition 0ms、innerHeightキャッシュ、rider will-change）、道路の線幅拡大（src/roadwidth.ts: zoom>=18の停止点を全road/bridge/tunnelにallRoads=2を掛け、motorway/trunk/primary×1.7・secondary/tertiary×1.6・link/motorway_link×1.4の階層係数を乗算。rail/route/landuse不変）、CAD70停止時は回転イベント基準の鮮度（回転間隔×2.2を1.0〜2.5s）＋下降τ0.35・惰性τ1.2、CAD70リロード自動再接続の任意ローカルブリッジ（tools/cad70_bridge.py、127.0.0.1:8765/cadenceを0.8秒ポーリング。sensor:false待機中はデモ入力へフォールバック。未起動の初回probe失敗後は10秒間隔で低頻度再探索し、一度使用したらlocalStorage `vzfit.bridge.v1` を記憶して2秒間隔で再試行。ブリッジが無ければWeb Bluetoothへフォールバック）、Valhalla bicycle幹線優先ルート＋/height標高（フォールバックBRouter→OSRM→直線、全体9.5秒予算）、シナリオ54本（各距離9本=片道6＋往復3）。片道36本は厳選ペア（同距離12ランドマーク重複なし）、往復18本は別ランドマーク経由の周回で `roundTrip: true` を保持（同距離21ランドマーク重複なし、全体4.49〜51.71km・目標±15%以内）、走行中のズーム範囲14〜25（`CAM_LIMITS.zoom`）、駅・バス停の地図ラベルと案内（`src/transit.ts`・読み込み済み`poi`タイル・駅350m/バス停70m・複数通過対応・`ride-transit-*`レイヤ）、左下の現在地案内板フレーム（`#signboard`・町名/道路/駅/バス停/方位/標高/勾配/残り/進捗）、上り坂速度の平方根緩和（`MODEL.uphillGradeExponent=0.5`）、クイックセーブ/ロード（`src/quicksave.ts`・`RideEngine.snapshot()/restore()`・`vzfit.quickSave.v1`・保存/読込ボタン）、macOS実行手順（`MAC_SETUP.md`・`tools/cad70_bridge.command`・README/画面文言のOS共通化）、ミニ地図刷新（`src/minimap_model.ts`・`src/minimap.ts`: 地名/主要道路名/駅名ラベル、ルート全体/追従切替、進行方向矢印、完了/残り色分け、全体/追従の縮尺操作8〜21、進捗0.2%分割、`vzfit.minimap.v1`のview保存）、フリー走行モード（`src/free_ride.ts`・`src/road_tiles.ts`・OpenFreeMap既存`transportation`主要道路グラフ＋周辺z14 3×3直接先読み・外部ルーティング非使用・平坦・`RouteData.openEnded`とappend/truncate/slice・既定は手動ペダルでオートクルーズ70rpmはY/C任意ON/ブレーキ/巡航切替・おまかせ自動操舵と主要交差点の左/右/おまかせ分岐・標準Pad/キーボード代替・一時停止メニュー・フリー用リザルト・履歴/クイック保存非対象）
- 未実装（将来または任意）: IndexedDB ルートキャッシュ、速度モデルAの保持、フリー走行のギア変速・クイックセーブ/履歴保存（標高は起伏PoCで3D起伏ON開始時のみDEMを使用）、3DタウンView、GitHub Pages 実配信確認
- テスト: 自動290件（28ファイル。フリー走行レビュー修正タスクで15件、右左折/折り返し追補で1件、交差点接続追補で3件、起伏PoCで20件、起伏誇張・DEMフリー標高・カーソル補正追補で11件、起伏ガイド整合・一時停止コース表示追補で18件、3D走行専用の道路幅適用・復元追補で2件、橋接続・直進選択追補で1件追加）。free_ride（主要道路フィルタ・oneway/oneway=-1・立体交差非接続・頂点を共有しない線分内部交差の接続・T字端点の既存線分分割・層違い内部交差の非接続・自動/分岐選択・ロック/尾の再計画・空タイル読込済み・タイル境界待機と欠落タイル追加後の自動再開・Uターン上限からの新道路再開・分岐付き複数行き止まりの上限・10分相当シミュレーション・巡航既定OFF・Padデッドゾーン/エッジ/非標準・ヒント文言・roadTileUrl/Content-Type/空200/HTTPエラー・タイル境界待機）・relief（既定OFF/保存/解決、ReliefControllerの適用・解除順序・冪等・ロールバック、hillshade挿入位置、カリング除外、DEMプローブ）・route（append/truncate/slice/revision）・engine（openEnded非終了・停止中統計）・map（queryMainRoads/updateRideRoute/resetRideTransit・先読み3×3キャッシュ/失敗バックオフ/同時4本/読み込み済みタイル集合）・history/quicksave（free/openEnded拒否）を追加。フリー走行は既存OpenFreeMapタイルのみで動き、外部ルーティングAPIへは送信しない。ble.ts（回転イベント基準タイムアウト・ローカルブリッジ検出・sensor:false待機とデモフォールバック・初回probe失敗後の10秒再探索・Web Bluetooth接続）・KeyboardCadenceSource（ゲームパッド50msポーリング・入力フォーカス時↑無視・hold解放後のタップ残留防止）・scenarios（メタデータ＋実JSON54本の距離/標高/roundTrip/端点検証）・history（往復 roundTrip の保存/復元・範囲/上限/標高クランプ検証）・mapcache・scenery（表示モード保存・上書き定義・SceneryControllerの適用/復元）・guidance（曲がり角抽出・方位・距離表記・activeCue・turnOntoRoad）・location（道路名/町名・フィーチャ抽出・bbox）・quality（画質設定・pixelRatio上限・フレームレート60/30/20/15/10設定・レイヤーカリング判定）・roadwidth（3D走行視点のみ全道路2.4倍と幹線階層係数、line-width式の拡大、走行終了で標準幅へ復元）・development（1漕ぎの進み設定・正規化・保存）・model/engine（発展設定の速度モデル・positionキャッシュ・停止時減速）・gradefeel（デッドバンド・飽和強度・地平線オフセット・pitch・zoom）・routing（Valhalla polyline6/標高/幹線設定/BRouter・OSRMフォールバック/全体9.5秒予算/Uターン再探索予算/部分標高/非AbortError中断/roundTrip保持）・transit（駅/バス停抽出・150m統合・ルート投影と複数通過・次の駅/バス停/最寄り案内と文言・ラベルGeoJSON）・quicksave（保存/検証/クランプ/復元/要約）・model（上り坂平方根緩和）・engine（snapshot/restore）・route（行って戻るループ除去・座標/有限検証・ascent保持）・minimap_model（view正規化・zoom8〜21クランプ・step・fit+offsetズーム・splitRouteAt）・map（MapLibreモックでstyle未読込enterRide/clearRoute/pendingRoute/transitクリア）・wakelock（release後再取得・disableレース）も単体テスト化済み。ミニ地図の描画自体・main.ts DOM配線・updateRideの同一状態skip・地図ラベル描画はブラウザ模擬検証のみ

## リスク

- Web Bluetooth 非対応・失敗・OS ペアリング競合: 起動時に機能検出、1クリックでデモ走行へ退避、理由表示。T1 で実機確認
- 1Hz 通知の欠損・16bit ラップ: パーサを純粋関数化しテスト。2.5秒タイムアウト、EMA 平滑化
- 公開ルーティング API の停止・規約変更: 3段フォールバック、結果キャッシュ、シードコース、帰属表示
- モデルの恣意性・健康用途の誤解: 「推定」バッジ必須、式と定数の説明パネル、カロリー非表示
- DEM ノイズで勾配が暴れる: 平滑化＋前方平均＋±15% クランプ
- スコープ膨張: MVP 凍結リストと非スコープを brief に明記
- タブ非表示・スリープ中の停止: 走行中は前面表示＋Screen Wake Lock、切断時は一時停止で再接続
