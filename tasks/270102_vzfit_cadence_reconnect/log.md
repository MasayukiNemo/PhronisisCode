# log.md — 実行ログ

## 実行記録

| 日時 | 内容 | 結果 |
|------|------|------|
| 2027-01-02 | 実機報告ヒアリング | Chrome Web Bluetooth直接接続、走行中に切断→再接続しない。確認時 127.0.0.1:8765 のブリッジは未起動、play.command の vite は稼働中 |
| 2027-01-02 | 原因調査 | `ble.ts` の reconnectLoop は attach を await し続けタイムアウトなし。macOS Chrome は `gatt.connect()` がスリープ周辺機で pending のまま解決しない既知問題（GoogleChrome/samples#668, Chromium 40833192）。現行 Chrome は `gatt.disconnect()` で pending connect をキャンセル可能（whatwg/bluetooth#640） |
| 2027-01-02 | 実機状態の確認 | 根本さん回答: 画面は「CAD70 再接続待機中」のまま（state='connecting'）。通知途絶のみで切断イベント未発火のケースではないと確認。よって reconnectLoop 内の停止/失敗が原因で、pending connect のタイムアウトキャンセルが対象 |
| 2027-01-02 | トライアングル（Yuna/Hayato） | Yuna: 既存connectedガードではpendingをdisconnectできない点を明記、5秒+バックオフは体感待ちが長い可能性、イベント未発火ケースの確認。Hayato: 実機ログ証拠なし・モックは写経・遅延connectの二重化懸念・タイムアウト値根拠。対応: ユーザー聞き取りで再接続待機中を確認、タイムアウト4秒＋connectedガード撤廃、console.warnで観測可能、遅延解決の掃除、実機確認は任意として明記 |
| 2027-01-02 | Daedalus実装 | src/ble.ts: withTimeout(4000ms, clearTimeout必須, TimeoutError)、attachの4待機をタイムアウト、catchでconnectedガード撤廃しdisconnect、cancelWait/disconnectも無条件disconnect、reconnectLoopでconsole.warn。ble.test: hangConnects fake＋回帰2件。README追記。typecheck PASS / test 292件28ファイル PASS / build PASS / health 5/5 PASS |
| 2027-01-02 | Metisレビュー PASS | 実害なし。タイマー後始末・遅延reject処理・token世代・テストの振る舞い検証を確認。低2点（startNotificationsハングテスト、warn頻度はbrief通り）。startNotificationsハングのテスト追加をDaedalusへ依頼 |
| 2027-01-02 | 招集判断 | Daedalus（バグ修正）・Metis（実装レビュー）を招集。Artemisは計画が単一ファイル修正で自明なため不招集、Gaia/Hermes/Athenaは設計分岐・外部仕様の追加調査・多神統合が不要なため不招集（外部仕様はKaiがweb調査済み） |
| 2027-01-02 | Metis低指摘対応 | startNotificationsハングの回帰テスト追加（ble.test.ts）。再検証: typecheck PASS / test 293件28ファイル PASS / build PASS / health 5/5 PASS |

## 自己検証（80%とは brief.md 成功基準の必須項目に対するテスト/手動確認の通過率）

- 必須項目数: 5 / 通過数: 5 / 通過率: 100%（任意の実機確認は根本さん待ち）
- 検証方法:
  1. ble.ts: 各待機4秒タイムアウト、connectedガードなしdisconnect（attach catch / cancelWait / disconnect）、遅延解決の破棄とtoken世代ガード、再接続失敗のconsole.warnをコード確認
  2. ble.test.ts 回帰テスト: ハングconnect→3999ms未キャンセル→4000ms disconnect+warn→バックオフ後成功、cancelWait中のpendingキャンセル、startNotificationsハング→タイムアウト→再試行成功。npm test 293件/28ファイル PASS（+3）
  3. npm run typecheck PASS、npm run build PASS、python3 scripts/code_health_check.py --no-color 5/5 PASS
  4. Hayato最終ゲート: 下記
  5. 実機確認: 任意項目。根本さんのMac Chromeで要確認（Vite devサーバーは稼働中、HMRで更新済み）

## Hayatoゲート結果（4点バイナリ判定）

- [x] 1. 仕様逸脱（必須がコードで満たされているか）: PASS（withTimeout 4000ms・attach4待機・無条件disconnect・warn・回帰テスト3件をdiffで確認、293件28ファイルPASS一致）
- [x] 2. バグ・セキュリティ致命傷（クラッシュ/XSS/SQLi等）: PASS（遅延reject/solveの掃除、loopToken世代ガード、disconnectのtry/catchあり）
- [x] 3. 手続き違反（必須ファイル欠落/招集記録なし）: PASS（brief/plan/log、トライアングル・招集記録、Metisレビューと低指摘対応あり）
- [x] 4. 軌跡の品質（brief軌跡表の4列が非空）: PASS（軌跡表4列非空）
- Hayatoコメント: plan.mdの「5秒を目安」が4秒実装と矛盾、checkbox未記入の軽微残骸。実機未確認を任意と明記しているのは正しい。
- 判定: PASS（WARN相当の軽微残骸はplan.mdを4秒に修正しcheckboxを更新して反映済み）

## エスカレーション

- status: ok（実機確認は根本さん待ち）
