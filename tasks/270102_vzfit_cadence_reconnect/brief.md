# brief: CAD70 Web Bluetooth 再接続不能の修正（macOS Chrome）

## 背景・課題
根本さん実機報告「ケイデンスセンサーが再接続しないぞ」。条件は Mac の Chrome Web Bluetooth 直接接続（ローカルブリッジ未使用）で、走行中に CAD70 が省電力切断した後、ペダルを回しても再接続しない。

## 原因仮説（調査・実機聞き取り済み）
- 根本さん実機の画面は「CAD70 再接続待機中」のまま → state='connecting' の reconnectLoop 内で止まっている/再試行が成功していない。
- 既存 `ble.ts` の `reconnectLoop` は `attach()` を await し続けるだけでタイムアウトが無い。macOS Chrome の `device.gatt.connect()` は、周辺機がスリープして広告を止めると pending のまま resolve も reject もせず固まることが既知（GoogleChrome/samples#668, Chromium 40833192）。
- 既存 catch と cancelWait は `device.gatt?.connected` が true のときしか disconnect しないため、pending connect（connected=false）をキャンセルできない。
- 現行 Chrome は `device.gatt.disconnect()` で pending な connect をキャンセルできる（whatwg/bluetooth#640, CL 6798921、macOS 対象）。

## 成功基準（必須）
- [ ] 必須: `src/ble.ts` の再接続で GATT 接続〜startNotifications の各待機にタイムアウト（4秒）を設け、タイムアウト時は connected 状態に関わらず `device.gatt.disconnect()` で pending connect をキャンセルし、リスナー/characteristicを掃除して再試行ループを継続する。遅れて解決した connect が状態・リスナーを二重化しない。cancelWait/disconnect でも同様に pending connect を disconnect でキャンセルする
- [ ] 必須: 再接続失敗時に試行回数と理由を console.warn に出す（実機で詰まり箇所を観測可能にする）
- [ ] 必須: `src/ble.test.ts` にハングする connect（disconnect されるまで resolve しない Promise）がタイムアウト後に disconnect でキャンセルされ、次回試行で接続成功する回帰テストを追加。既存の再接続テスト・全テスト PASS
- [ ] 必須: `npm run typecheck` / `npm test` / `npm run build` / `python3 scripts/code_health_check.py --no-color` PASS
- [ ] 必須: Hayato最終ゲート PASS/WARN、task commit/push、SC
- [ ] 任意: 根本さんの Mac Chrome 実機で再接続確認（Kai はモック・ブラウザ模擬まで。実機は根本さん確認待ちとして報告に明記）

## 非スコープ
- ローカルブリッジ（tools/cad70_bridge.py）側の再接続改善
- 通知が止まるだけで gattserverdisconnected が発火しないケースの watchdog（実機表示が再接続待機中＝切断イベント発火済みのため今回は対象外。再発時は追加調査）

## 制約
- 技術スタック: TypeScript / vitest（fake timers）/ Web Bluetooth API
- 参照: GoogleChrome/samples#668, Chromium 40833192, whatwg/bluetooth#640

## 判断の軌跡（実行中に記録）

| 論点 | 選んだ案 | 潰した案 | 理由 |
|------|---------|---------|------|
| タイムアウト時のdisconnect条件 | connected=false でも無条件に disconnect | 既存の connected ガード維持 | pending connect は connected=false のためガードがあるとキャンセルできない（Yuna） |
| タイムアウト長とバックオフ | 接続4秒・既存バックオフ1→5秒維持。実機で遅ければ次タスクで調整 | タイムアウト10秒+5秒 | 就寝中は4秒でキャンセルし再試行、起床後は早く繋がる。実測は根本さん確認で見る（Yuna/Hayato） |
| 観測手段 | 再接続失敗をconsole.warnに出す | UIに試行回数を常時表示 | 画面を汚さずDevToolsで原因を特定できる（Hayatoのログ証拠指摘対応） |
| 通知途絶のみのケース | 今回対象外と明記 | サイレンスwatchdog追加 | 実機表示が「再接続待機中」＝切断イベント発火済みと確認できたため。過剰を避ける |
