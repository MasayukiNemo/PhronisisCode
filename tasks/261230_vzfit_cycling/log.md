# log.md — 実行ログ

## 実行記録

| 日時 | 内容 | 結果 |
|------|------|------|
| 2026-12-30 | 起動・handover/profile/rules/flow 読込、git pull | 完了（3a7d8cb） |
| 2026-12-30 | CAD70 実機確認（bleak 3.1.0、CSC 0x1816/0x2A5B） | 成功。ケイデンス 101〜119rpm、約1Hz、flags 0x02（crank のみ） |
| 2026-12-30 | 依頼受領・VZfit 記事確認・前提整理 | 完了 |
| 2026-12-30 | 神々招集（並列）: Hermes（技術調査）、Yuna（B照合）、Gaia（設計）、Artemis（計画）、Hayato（刺突） | 全員完了 |
| 2026-12-30 | Athena 統合（仕様案・質問5問・対立点・スパイク） | 完了 |
| 2026-12-30 | brief.md / plan.md / log.md 作成（仕様叩き台） | 根本さん回答待ち |
| 2026-12-30 | 根本さん回答（5問すべて推奨案）: 疑似3D地図／勾配＋仮想慣性／推定明記で速度・パワー／道具型・遊び優先／リザルトのみ | brief 確定（T0 完了） |
| 2026-12-30 | 参考: poruruba/openworld_citymap（Qiita記事, MIT, fable52-gta6 フォーク）を評価 | 根本さん (a) 選択: MVPは MapLibre 継続、3Dタウンは P3 候補 |
| 2026-12-30 | 骨格実装着手: tasks/261230_vzfit_cycling/app/ に Vite+TS+MapLibre のアプリを作成 | 実装中 |
| 2026-12-30 | 骨格実装: Vite + TypeScript + maplibre-gl 6.23.1、src 11 ファイル + テスト 4 ファイル。npm test 24件 PASS、npm run build PASS | 完了 |
| 2026-12-30 | ブラウザ確認（Chrome 158 / localhost:5173）: OpenFreeMap liberty 3D建物表示、シード読込→ルート描画、地図クリック2点→BRouter CORS成功→描画、デモ走行（↑押下で 90rpm・推定23.7km/h・推定180W）、ゴール→リザルト、モデル説明トグル、終了→設定復帰 | 骨格レベルで動作確認 |
| 2026-12-30 | 修正: maplibre-gl v6 の worker が Vite dev の optimizeDeps で壊れる → `optimizeDeps.exclude: ['maplibre-gl']` で解消 | 解決 |
| 2026-12-30 | 未確認: CAD70 の Web Bluetooth 実機接続（接続・追従・逆回転・OSペアリング・再接続） | 次工程 T1/T7 |
| 2026-12-30 | 根本さん先行共有: Phase 2 でゲームパッド対応のフリーランモード（左スティックで交差点の方向指示、X/Yでギア、Bでブレーキ） | brief/plan の P3/Phase2 に記録。骨格は変更なし |
| 2026-12-30 | デフォルト始点を名古屋市瑞穂区田辺通四丁目17番地付近に変更（国土地理院住所検索: 136.947083, 35.12455）。シードを田辺通四丁目〜熱田神宮 5.18km に差し替え | 実装・ブラウザ確認 |
| 2026-12-30 | ゲームパッド A ボタンをデモペダルとして先行実装（標準配列 button 0、押下中 90rpm、離すと惰性）。設定パネルに接続状態表示 | 実装・確認: テスト28件PASS（sensors.test.ts 4件含む）、build PASS。ブラウザで getGamepads をモックして A 押下→90rpm・推定24.8km/h、離すと減速、設定パネルにパッド名表示を確認 |

### 招集記録

- Hermes: 未知の外部 API（Web Bluetooth、公開ルーティング、地図タイル、ストリートビュー）の事実確認が必要
- Yuna: トライアングル必須。B 照合
- Gaia: 走行画面・ルーティング・モデルに複数案があり設計が必要
- Artemis: 仕様策定手順と MVP タスク分解が必要
- Hayato: トライアングル必須。刺突
- Athena: 5体の出力統合が必要
- Metis: 不招集。理由: 仕様策定段階で実装レビュー対象がない。実装時に招集予定

### 技術疎通メモ（Hermes）

- Web Bluetooth: Chrome/Edge on Windows 既定有効。HTTPS または localhost 必須。requestDevice はユーザージェスチャー必須。getDevices()/watchAdvertisements() は既定無効の報告。非表示タブはタイマー制限・切断報告あり
- BRouter `https://brouter.de/brouter`、FOSSGIS OSRM `routing.openstreetmap.de/routed-bike`、Valhalla `valhalla1.openstreetmap.de` は CORS * で HTTP 200 確認（2026-12-30）
- OpenFreeMap キー不要。Google Dynamic Street View は API キー＋課金必須（5,000 パノラマ/月無料、超過 $14/1,000）

## 自己検証（80%とは brief.md 成功基準の必須項目に対するテスト/手動確認の通過率）

- [ ] 必須項目数: 6 / 通過数: 5（骨格レベル・デモ走行）/ 通過率: 83%
- 検証方法:
  - 成功基準1（CAD70 BLE ±5rpm・2.5秒0rpm・再接続・逆回転記録）: 未確認。接続UI・CSCパーサ・ユニットテスト（csc.test.ts 7件）は実装済み。実機確認待ち
  - 成功基準2（始点終点→ルート10秒以内・フォールバック）: ブラウザで BRouter CORS・描画確認。直線フォールバックは実装済み（ブラウザでの失敗経路は未確認）
  - 成功基準3（漕ぐと進む・止まる・60rpm 20〜28km/h・ゴールでリザルト）: model.test.ts（60rpm≒25.9km/h、5%登り100rpm≒14.4km/h）、engine.test.ts（加速・惰性停止・ゴール）、ブラウザでデモ走行 90rpm→23.7km/h→ゴール→リザルト確認
  - 成功基準4（HUD・推定バッジ・モデル説明パネル）: ブラウザで HUD 数値更新・推定バッジ・モデル説明トグル確認
  - 成功基準5（APIキー・課金・バックエンドなし・localhost動作・デモ退避）: ブラウザで localhost 動作確認。未接続時はデモ走行に退避
  - 成功基準6（シード→開始 3操作以内）: サンプルコース→このコースを走る の2操作で開始確認
  - 未完: CAD70 実機での通し検証（T1/T7）

## Hayatoゲート結果（4点バイナリ判定）

- [ ] 1. 仕様逸脱（必須がコードで満たされているか）: 未判定（実装前）
- [ ] 2. バグ・セキュリティ致命傷（クラッシュ/XSS/SQLi等）: 未判定（実装前）
- [ ] 3. 手続き違反（必須ファイル欠落/招集記録なし）: 未判定
- [ ] 4. 軌跡の品質（brief軌跡表の4列が非空であること）: 未判定
- Hayatoコメント:
  - 仕様段階の刺突7点を受領（推定表記必須、惰性、Web Bluetooth 沼、Street View コスト、VR とのズレ、スコープ膨張、逆回転）。反映済み
  - 骨格中間チェック（2026-12-30）: 実機BLE未確認は「1項目未達」ではなく土台。デモは検証の代役ではない。テスト24件PASSにBLE接続コードパスは含まれない（CSCパース・計算の純粋関数のみ）。次にCAD70実機で「CSC通知→回転数→速度追従→逆回転→再接続」をログ付きで通せ。それまで完了宣言しない
- 判定: 未判定（骨格段階。Bluetooth実機確認後に最終判定）

## エスカレーション

- status: skeleton_built（骨格実装・デモ確認済み。次工程: CAD70実機での Web Bluetooth 検証 T1/T7）
- 根本さんへの相談事項: 実機検証のため CAD70 を起こしてブラウザの「CAD70を接続」から選択する作業が必要
