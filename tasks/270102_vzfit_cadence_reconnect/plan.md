# plan.md — 実装計画

## アーキテクチャ
- `BleCadenceSensor.attach()` 内の各 await（gatt.connect / getPrimaryService / getCharacteristic / startNotifications）をタイムアウト（4秒）付きにし、タイムアウト時は connected 状態に関わらず `device.gatt.disconnect()` を呼んで pending connect をキャンセルする。
- 既存の `loopToken` による世代管理を維持し、タイムアウト後の遅延解決が listener/characteristic を残さないよう catch で既存 cleanup を拡張する。cancelWait/disconnect でも connected ガードなしで disconnect する。
- reconnectLoop の catch で試行回数とエラー理由を console.warn に出す。待機バックオフ（1→5秒）は既存維持。
- fake device に「disconnect() されるまで resolve しない pending connect」を追加し、タイムアウト→disconnect→次回成功の回帰テストを書く。

## タスク分解
1. [x] トライアングル（Yuna/Hayato）
2. [x] Daedalus: ble.ts 修正＋ble.test.ts 回帰テスト追加
3. [x] Metis レビュー
4. [ ] 検証（typecheck/test/build/health）、Hayato最終ゲート、commit/push、SC

## 依存関係
```
トライアングル → Daedalus → Metis → 検証 → Hayato → commit/push → SC
```

## リスク
- タイムアウトが短すぎて通常の接続確立を妨げる: 4秒とし、既存の待機・成功テストが通ることを確認。実機で遅ければバックオフと合わせて次タスクで調整。
- 遅延解決した connect が二重接続を作る: catch で強制 disconnect、トークン確認を各 await 後に残す。
