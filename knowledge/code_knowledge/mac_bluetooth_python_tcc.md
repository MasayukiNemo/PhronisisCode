# macOSでPython + Bluetooth(CoreBluetooth)がSIGABRTする件

## 症状
- `.venv/bin/python tools/cad70_bridge.py`（bleak/CoreBluetooth使用）が数秒後に `Abort trap: 6` / exit 134 で落ちる。
- クラッシュログ `~/Library/Logs/DiagnosticReports/Python-*.ips` の termination が TCC で、`NSBluetoothAlwaysUsageDescription` が Info.plist に無い旨を指摘する。
- Apple同梱 Python 3.9.6（com.apple.python3）でも Homebrew Python 3.12 の venv でも同様。

## 回避
- Finder から `.command` をダブルクリックして Terminal.app 経由で起動する（例: `open tools/cad70_bridge.command`）。Terminal.app は Bluetooth の利用目的を持ち、TCC の責任プロセスとして通る。20秒以上の安定稼働を実測。
- OpenCode や VS Code 等の非 Terminal シェルから Python を直接起動しない。
- `.app` ラッパーに `NSBluetoothAlwaysUsageDescription` を入れれば Bluetooth は通るが、リポジトリが `~/Documents` 配下だと Documents の TCC で自前 venv/スクリプトを読めず不採用（2027-01-02実測）。

## 関連
- `tasks/261230_vzfit_cycling/app/MAC_SETUP.md` 4-2/4-3/7
- `knowledge/session_log/20270102_vzfit_mac_setup.md`
