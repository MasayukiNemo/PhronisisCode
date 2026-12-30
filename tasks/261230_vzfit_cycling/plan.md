# plan.md — 実装計画

## アーキテクチャ

- フロント: Vite + TypeScript + 素の DOM + 極小ストア（購読 + getState/setState）。テストは vitest
- 地図: MapLibre GL JS + OpenFreeMap（キー不要ベクタタイル）。帰属表示必須。スタイル URL は設定値化
- ルーティング: RoutingAdapter で抽象化
  - 主: BRouter `https://brouter.de/brouter`（profile=trekking、標高付き GeoJSON、獲得標高・所要時間つき）
  - 副: FOSSGIS OSRM `routing.openstreetmap.de/routed-bike` または Valhalla（costing:bicycle）
  - 非常: 大圏直線補間（500m ごと）。UI に「簡易コース（坂なし）」明示
  - 規約遵守: ユーザー操作時のみ生成、平均10回/分・1req/s 以下、IndexedDB 直近20件キャッシュ、シードコース同梱
- 標高・勾配: BRouter の標高を 50〜100m 平滑化、前方 50〜100m 平均勾配、±15% クランプ
- 進行状態: 累積距離 s の1次元のみ。位置・方位・勾配・残距離は Route から関数で導出。固定ステップ 1/30s
- センサー: Web Bluetooth 直呼び（navigator.bluetooth）。CSC 0x1816 / 0x2A5B を startNotifications。初回通知は基準として破棄。EMA τ=0.8s、0〜160rpm クランプ、2.5秒無通知で 0rpm。キーボードデモを同じ CadenceSource インターフェースで実装
- 走行モデル（推定・純粋関数）
  - P = 200 × min(cad,160)/100 W（cad=0 で 0）
  - F_res = m·g·sinθ + Crr·m·g·cosθ + 0.5·ρ·CdA·v²、m=85, Crr=0.005, CdA=0.40, ρ=1.2, g=9.81
  - 平衡速度 v_eq: P/v = F_res を [0.1, 25] m/s で数値解（P=0 かつ登りは 0）
  - 慣性: dv/dt = (v_eq − v)/τ、加速 τ=1.2s、惰性 τ=2.5s。v<0.5km/h かつ cad=0 で v=0 クランプ
  - モデル A（v=(cad/60)×D_eff）を差し替え用に保持。定数は config 1箇所に集約し説明パネルと共有
- 画面: Setup（地図クリックで始点→終点、プレビュー、センサー接続/デモ切替、シードコース）→ Ride（追従地図＋HUD＋標高プロファイル＋モデル説明パネル）→ Result（数値表示のみ）
- View 境界: RideScreen は View インターフェース（update({pos, heading, s, speed}) / dispose）にのみ依存。MVP は MapFollowView、将来 StreetViewView を差し替え可能
- 配信: GitHub Pages（HTTPS）または localhost。バックエンド・API キーなし

## タスク分解

0. [x] T0 仕様確定（brief 成功基準の確定）— 2026-12-30 根本さん回答5問で確定
1. [ ] T1 BLE 実機スパイク（0.5人日）— 接続 UI・CSC パーサ・ユニットテストは実装済み。CAD70 実機での確認（接続、0→60→0rpm 追従 ±5rpm、2.5秒無通知で 0rpm、逆回転のカウント有無、OS ペアリング有無での chooser 挙動、再接続、タブ非表示時の挙動、生ログ）は未実施
2. [x] T2 ルーティング・地図疎通（0.25人日）— 2026-12-30 ブラウザ（Chrome 158 / localhost）で BRouter CORS・GeoJSON 取得・MapLibre + OpenFreeMap liberty（3D 建物）描画を確認
3. [x] T3 走行モデル一気通貫プロトタイプ（0.5人日）— デモ入力→平滑化→モデル→累積距離 s→地図追従→ゴール→リザルトをブラウザで通し確認。ユニットテスト 24 件
4. [x] T4 始点・終点→ルート生成→地図描画の統合（0.5人日）— 地図クリック 2 点→BRouter→ルート描画・プレビュー。シード読込も確認
5. [x] T5 走行シミュレーション本実装（0.5〜1.0人日）— 骨格実装・確認（HUD、標高プロファイル、推定バッジ、モデル説明パネル、追従カメラ pitch 58）
6. [x] T6 ゴール判定・リザルト・エラー/退避表示（0.25人日）— ゴール→リザルト確認。終了・コース設定復帰・未接続時デモ退避を実装
7. [ ] T7 実機通し検証と調整（0.25人日）— デモでの通しは確認済み。CAD70 実機 + Web Bluetooth での通し確認待ち
8. [ ] 任意（P3）: 往復周回、Photon 住所検索、履歴保存、実写ストリートビュー、効果音、3D 建物、3DタウンView（fable52-gta6 / poruruba/openworld_citymap ベース）

## 依存関係

```
T0 → T1 ───────────┐
  └→ T2 → T3 ──────┴→ T4 → T5 → T6 → T7
```

## リスク

- Web Bluetooth 非対応・失敗・OS ペアリング競合: 起動時に機能検出、1クリックでデモ走行へ退避、理由表示。T1 で実機確認
- 1Hz 通知の欠損・16bit ラップ: パーサを純粋関数化しテスト。2.5秒タイムアウト、EMA 平滑化
- 公開ルーティング API の停止・規約変更: 3段フォールバック、結果キャッシュ、シードコース、帰属表示
- モデルの恣意性・健康用途の誤解: 「推定」バッジ必須、式と定数の説明パネル、カロリー非表示
- DEM ノイズで勾配が暴れる: 平滑化＋前方平均＋±15% クランプ
- スコープ膨張: MVP 凍結リストと非スコープを brief に明記
- タブ非表示・スリープ中の停止: 走行中は前面表示＋Screen Wake Lock、切断時は一時停止で再接続
