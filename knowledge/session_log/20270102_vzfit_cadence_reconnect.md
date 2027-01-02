# 20270102 VZfit CAD70 Web Bluetooth再接続不能の修正

## 発火点
根本さん実機報告「ケイデンスセンサーが再接続しないぞ」。Mac Chrome の Web Bluetooth直接接続（ローカルブリッジ未使用）で、走行中に CAD70 が省電力切断後、ペダルを回しても戻らない。画面表示は「CAD70 再接続待機中」のまま（state='connecting'）。

## 流れ
- タスク `tasks/270102_vzfit_cadence_reconnect` を起票。原因は `ble.ts` の `reconnectLoop` が `attach()` を無期限 await し、macOS Chrome のスリープ周辺機への `gatt.connect()` が pending のまま解決しない既知挙動（GoogleChrome/samples#668, Chromium 40833192）でループが停止すること。既存の catch / cancelWait も `gatt.connected` ガードのため pending connect をキャンセルできなかった。
- Yuna/Hayatoトライアングル→Daedalus実装→MetisレビューPASS（低指摘のstartNotificationsハングテスト追加）→Hayato最終ゲートPASS（planの5秒表記を4秒に修正）。
- `src/ble.ts`: withTimeout(4000ms, clearTimeout必須, TimeoutError)、attachの gatt.connect/getPrimaryService/getCharacteristic/startNotifications を4秒タイムアウト、attach catch・cancelWait・disconnect で connected に関わらず `gatt.disconnect()`（pending connectキャンセル）、reconnectLoopの console.warn（試行回数・理由・次回待機ms）。
- `src/ble.test.ts`: ハングconnect→4秒でdisconnect+warn→再試行成功、cancelWait中pendingキャンセル、startNotificationsハング→再試行成功の回帰テスト3件。README追記。
- 検証: typecheck PASS / test 293件28ファイル PASS / build PASS / health 5/5 PASS。commit `3e07927`。

## 判断
- タイムアウトは4秒＋既存バックオフ1→5秒。実機で遅ければ次タスクで調整。
- 通知途絶のみで gattserverdisconnected が発火しないケースは今回対象外（実機表示が再接続待機中＝切断イベント発火済みと確認）。
- 根本さんのMac Chrome実機での再接続確認は任意・確認待ち（ローカルブリッジ `tools/cad70_bridge.command` はより確実な代替）。

## 検証と残ったモヤモヤ
- モックテストとブラウザ模擬では検証済みだが、macOS Chrome＋CAD70実機でのタイムアウトキャンセル効果は根本さんの再現確認待ち。
- まだ再接続しない場合は DevTools コンソールの `[ble] reconnect attempt N failed ...` 行（理由・待機ms）を共有してもらう。
