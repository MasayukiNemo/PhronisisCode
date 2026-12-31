# 20261231 VZfitブラウザサイクリング改善（追加15〜23）

## 発火点

根本さんから `tasks/261230_vzfit_cycling/app` の VZfit 風ブラウザサイクリングアプリへ連続した改善依頼。CAD70 の接続・ルート品質・シナリオ・走行画面の見え方・上り坂の体感・状態保存・Mac での実行手順までを一連のタスクとして回した。

関連する先行コミット（同じ 2026-12-31 の前段）: `0e096d6`（勾配の地平線表現）、`edf3729`（複合キュー）、`00a8fe1`（速度線撤去）、`d9323b1`（神々探索の軽量化）、`411be9f`（CAD70停止時減速）、`181b662`/`0153e24`（道路幅の拡大）。

## 流れ

### 7f7909c: 追加15〜18（CAD70再接続・Valhalla・シナリオ刷新・往復）

- 追加15: 任意ローカルBLEブリッジ `tools/cad70_bridge.py` / `.bat`。bleak で CAD70 を自動スキャン・接続し `http://127.0.0.1:8765/cadence` で RPM を公開。アプリは約0.8秒間隔で検出し、リロード後のデバイス選択不要で自動使用。未起動時は Web Bluetooth へフォールバック。初回 probe 失敗で停止し、一度使ったら `localStorage vzfit.bridge.v1` を記憶して2秒間隔で再試行。
- 追加16: ルーティング主を Valhalla bicycle（`use_roads=0.9`・`use_living_streets=0.1`）＋ `/height` 標高へ変更。フォールバック Valhalla→BRouter→OSRM→直線、各10秒。実測 名古屋駅→鶴舞公園で OSRM 15ターン・Valhalla 既定11・use_roads0.9 8。
- 追加17: シナリオを厳選ペア36本（片道）へ刷新。05_1 を名城公園→鶴舞公園 5.14km に差し替え、距離許容を目標±15%に厳密化。
- 追加18: 各距離に往復・周回3本を追加し計54本（片道6＋往復3×6距離）。往復は始点→目的地→別ランドマークの帰り経由地→始点を Valhalla で生成し、同じ道の逆走ではない。`roundTrip: true` を焼き込み、読込・履歴復元時のループ除去を通さず保持。同距離21ランドマーク重複なし、全54本±15%以内。Hayato ゲート PASS。

### 1fa5ad8: 追加19〜22・修正13（ズーム・駅/バス停・案内板・上り坂・クイックセーブ）

- 追加19: 走行ズーム範囲を14〜25へ拡大。
- 追加20: `src/transit.ts`。読み込み済み OpenMapTiles `poi` タイルから駅（class=railway）・バス停（class=bus）を抽出し、駅350m/バス停70mのルート沿いを地図上に名前付きラベル表示。同名同種150m統合、周回路は複数通過を保持（地図ラベルは重複排除）、新規追加分のみ増分投影。MapLibre は末尾レイヤから配置するため station-label を bus-label の後に追加して駅優先を実現。取得は開始時と `sourcedata` のみで追加通信なし。
- 追加21: 左下に現在地案内板 `#signboard`。方位・町名・道路・駅（次/最寄り/通過/なし）・バス停（次/最寄り/通過/なし）・標高・勾配・残り・進捗バーを HUD と同じ5Hzで更新。
- 修正13: 上り坂の速度低下を緩和。`MODEL.uphillGradeExponent=0.5` で抵抗比が1未満のとき平方根を適用（下り・平坦は不変）。80rpmで3% 15.5→20.4km/h、5% 11.0→17.2km/h、8% 7.4→14.1km/h。
- 追加22: `src/quicksave.ts` と `RideEngine.snapshot()/restore()`。走行画面の「クイック保存」でルート・走行状態・カメラ・1漕ぎ・表示設定を `localStorage vzfit.quickSave.v1` に1枠保存し、設定画面の「クイック読込」で同じ位置・時間から再開。30000点超拒否、elapsed下限 s/25、cadenceSum上限 240×elapsed、ele±10000クランプ等の検証付き。
- Metis 実装レビューを招集し P1/P2 を反映（レイヤ順の実測確認、増分マージ・bbox足切り、クイックセーブ検証強化、a11y、レスポンシブ）。Hayato 最終ゲートは帳簿修正後 PASS。

### 7789ea0: 追加23（macOS実行手順）

- `app/MAC_SETUP.md`: Mac の Kai 向けに、Node.js ^20.19/>=22.12、Python 3.9+、Chrome/Edge（SafariはWeb Bluetooth非対応）、`npm install`〜`typecheck`/`test`/`build`/`dev`/`preview`、CAD70ブリッジの venv+bleak、macOS の Bluetooth 許可、`curl http://127.0.0.1:8765/cadence` 確認、Web Bluetooth 直接接続、変更時ルール、トラブル表、Windows との差分を記載。
- `app/tools/cad70_bridge.command`: macOS 用ランチャー（実行権限 100755、app/.venv→tools/.venv→python3 の順で選択、bleak 未導入時は案内）。
- README、画面文言（「Windows設定」→「OSのBluetooth設定」）、`.gitignore`（`.venv/`）、brief/plan/log を更新。Hayato ゲート PASS。

## 判断

- CAD70 のリロード自動再接続は `getDevices()` が通常設定で未定義のため、ブラウザ拡張・フラグ依存ではなく任意のローカルブリッジで解決した。
- ルートは狭い路地・ターン連発を避けるため Valhalla 幹線優先を主にした。公開サーバーは無保証なので多段フォールバックを維持。
- シナリオは「選択肢として成立する多様性」を重視し、同距離でランドマークを重複させない。往復は逆走ではなく別ランドマーク経由の周回にした。
- 駅・バス停は外部 API を追加せず、既に読み込んでいる地図タイル（POI）から作る。走行中の性能を守るため、対象をルート沿いに限定し、増分投影＋tile 更新時のみ取得にした。
- 現在地案内板は既存 HUD の 5Hz 更新に相乗りし、背景ぼかしを使わない標識風の固定パネルにした。
- 上り坂はパワーモデル本体を変えず、上りだけ抵抗比の平方根で緩和して平坦・下りの整合を保った。
- クイックセーブは「中断して続きから走る」用途に絞り、1枠・明示ボタン・検証付き localStorage にした。

## 検証

- `npm run typecheck` PASS、`npm test` 174件 / 19ファイル PASS、`npm run build` PASS、`python scripts/code_health_check.py --no-color` 5/5 PASS。
- ブラウザ（dev と preview）で、ズーム14〜25、駅3件・バス停6件のラベル描画、案内板の内容と非重複レイアウト、クイック保存→終了→読込で位置・時間・ズーム・transit 表示が復元されること、往復シナリオ05_7の読込・走行を確認。
- 各追加ごとに Hayato 最終ゲート PASS。Metis レビュー（追加19〜22）の指摘を反映。
- Mac 用ランチャーは Git Bash の `bash -n` で構文確認。実機 Mac での実行・Bluetooth 接続は未確認。

## 残ったモヤモヤ

- CAD70 実機でのローカルブリッジ接続と停止時減速の再確認は未実施（HTTP ブリッジと自動テスト・ブラウザ検出までは確認済み）。
- Mac 実機でのアプリ実行・CAD70 ブリッジの Bluetooth 許可まわりは未確認（手順書に明記）。
- 上り坂の速度緩和は数値上は 3% で 20.4km/h だが、根本さんの体感確認が残る。
- SC（Session Commit）は専用のコマンド・フックがなく、`knowledge/session_log/` と `knowledge/handover.md` を更新して commit/push する慣例運用になっている（Orca README の「確定: チャット出力。SC。knowledge記録」に対応）。明文化は未実施。

<!-- status: complete | agent: kai -->
