# macOS 実行手順（Mac の Kai 向け）

このアプリを macOS でセットアップ・起動・検証するための手順。Windows 実機で作ったものだが、アプリ本体と CAD70 ブリッジに Windows 専用コードはない。Windows 専用なのは `tools/cad70_bridge.bat` だけで、Mac では `tools/cad70_bridge.command` または `python3 tools/cad70_bridge.py` を使う。

## 0. 前提

- リポジトリ全体の Mac 初期構築（git clone・hooks の有効化・opencode の起動）は `setup/mac_handover.md` を参照する。この文書は VZfit アプリを Mac で動かすための手順
- macOS（Apple Silicon / Intel のどちらでも可）
- Node.js `^22.12.0` または `^24.0.0`（Node 24 LTS 推奨。`>=26` も可。Vite 8 と vitest 5 の要件）: `node -v`
- Python 3.9 以上: `python3 --version`
- ブラウザ: Google Chrome または Microsoft Edge（Web Bluetooth 用。Safari は Web Bluetooth 非対応）
- ネット接続: 地図タイル（OpenFreeMap）と Valhalla ルーティングに必要。API キー・課金・バックエンドは不要
- リポジトリのチェックアウト済みパスを `<repo>` とする（例: `~/Documents/PhronisisCode`）

## 1. 依存を入れる

```bash
cd <repo>/tasks/261230_vzfit_cycling/app
```

Windows から `node_modules` をコピーしてきた場合だけ、先に削除してから入れ直す。

```bash
rm -rf node_modules
npm install
```

`package-lock.json` には macOS（darwin）用のネイティブ依存も含まれているので、Mac 上で `npm install` すればそのまま入る。

## 2. 起動と基本検証

```bash
npm run typecheck
npm test
npm run build
npm run dev
```

- `npm run dev` → Chrome または Edge で `http://localhost:5173/` を開く
- ダブルクリック起動: `play.command` を Finder でダブルクリックすると、Node の存在確認・初回 `npm install`・サーバー起動・ブラウザ表示をまとめて行う（実行権限が外れている場合のみ `chmod +x play.command`、または右クリック →「開く」）。既に起動中ならブラウザだけを開く。ブラウザは Google Chrome があれば Chrome、無ければ既定のブラウザ。停止はターミナルで Ctrl+C またはウィンドウを閉じる
- CAD70 実測を使う場合は `play.command` とは別に `tools/cad70_bridge.command` を起動する（無くてもデモ走行できる）
- 本番ビルド確認: `npm run preview` → `http://localhost:4173/`
- 期待結果: typecheck PASS、全テスト PASS（件数は実行時に確認）、build PASS
- ヘルスチェック（リポジトリルート基準のスクリプト）:

```bash
python3 ../../../scripts/code_health_check.py --no-color
```

期待結果: `Summary: 5/5 PASS` / `Overall: ALL PASS`

## 3. デモ走行で動作確認（CAD70 不要）

1. シナリオ → 5km → 「桜山・御器所・名古屋市博物館 往復さんぽ」→「このコースを走る」
2. ↑キーを押している間だけケイデンスが上がり、離すと減速する（Mac のキーボードでも同じ）
   - フリー走行の確認: 設定画面の「フリー走行」→ 既定は手動ペダル（↑ / パッドA）で漕いだときだけ進み、上部に大通り優先の分岐案内が出る。C（パッドはY）でオートクルーズをON/OFFでき、ON中は漕がなくても進む。← → で左右分岐、CAD70接続中の ↑ で直進分岐、↓ でおまかせ、Space/Esc または右上「一時停止」で一時停止メニュー（現在のコース表示・再開/走行を終える）。終了で「おつかれさま（フリー走行）」リザルト。ゲームパッド接続時は A=ペダル / 左スティック・十字左右=分岐 / 左スティック・十字上=直進 / X または下=おまかせ / Y=オートクルーズ / B=ブレーキ / Start=一時停止（固定ルートの一時停止はキーボード Space/Esc または右上ボタン）。タッチのみでは漕げない（キーボードまたはゲームパッドが必要）
   - 一時停止メニューの確認: 固定シナリオ走行中に Space/Esc または右上「一時停止」を押すと、チップ「シナリオ 5km」・シナリオ名（例「ガーデンふ頭から笠覆寺 港と寺町ライド」）・距離/獲得標高が表示され、時間と距離が止まる。Esc で再開、Tab で再開/走行を終えるの間を循環。「走行を終える」で設定画面へ戻る
   - 起伏（実験）の確認（任意）: 走行中の「視点」→ 地図表示を「情景」→ 起伏（実験）の「陰影」または「起伏」をON。起伏ON時は「起伏の誇張」スライダー（0.1〜1.0、既定0.5）で立体感を調整できる。既定はOFFで、OFF時は従来と同一。ON中は実験用DEM（AWS Terrain Tiles）を取得し、失敗・オフライン時は自動でOFFになって地図・走行は継続する。重い場合はOFFへ戻す。フリー走行は、開始時に起伏（3D terrain）ONならDEM標高で起伏ガイド（画面下の標高プロファイル）と坂の速度推定が有効になり、OFF/陰影で開始すれば従来どおり平坦固定。起伏ガイドは150m後方〜350m前方の固定500m窓で、カーソルが右端に届いたとき・曲がり角を曲がったとき・分岐を選んだときに描き直し、縦スケールは3Dの起伏誇張に連動する（左上に標高範囲と倍率を表示）。走行中に切り替えてもその走行の物理は変わらない。シンプルに切り替えると自動でOFFになる
3. 走行画面の確認:
   - 左下の青い現在地案内板（町名・道路・駅・バス停・方位・標高・勾配・残り・進捗バー）
   - 地図上の駅・バス停ラベル（視点パネルでズームを 17.5〜14 程度まで引くと見やすい）
   - 視点パネルのズーム範囲が 14〜25
   - 「クイック保存」→「一時停止」→「走行を終える」→設定画面の「クイック読込」で続きから再開
4. 地図・ルート生成・シナリオ読込・履歴・地図キャッシュも Windows と同じ

## 4. CAD70 実機（推奨: ローカルブリッジ）

ローカルブリッジを使うと、ブリッジが BLE 接続を保持するため、ブラウザをリロードしてもデバイス選択が不要になる。Mac では `.bat` ではなく `.command` か `python3` を使う。

### 4-1. Python 環境（初回のみ）

```bash
cd <repo>/tasks/261230_vzfit_cycling/app
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install bleak
```

以降は `source .venv/bin/activate` した状態で `python tools/cad70_bridge.py` を実行する。`.venv` は `.gitignore` 済み。

### 4-2. ブリッジ起動

- ターミナルから:
  ```bash
  cd <repo>/tasks/261230_vzfit_cycling/app
  source .venv/bin/activate
  python tools/cad70_bridge.py
  ```
- または `tools/cad70_bridge.command` をダブルクリック（初回だけ `chmod +x tools/cad70_bridge.command`、または Finder で右クリック →「開く」）。`.command` は `app/.venv/bin/python` か `tools/.venv/bin/python` があればそれを優先し、無ければ `python3` を使う。
- Mac では Finder から `tools/cad70_bridge.command` をダブルクリック（Terminal.app 経由）して起動するのを推奨する。非 Terminal のシェル（OpenCode や VS Code の統合ターミナル等）から `.venv/bin/python tools/cad70_bridge.py` を直接起動すると落ちることがある（詳細は 4-3）

### 4-3. macOS の Bluetooth 許可

初回起動時に macOS が Bluetooth の許可を求める。「システム設定 → プライバシーとセキュリティ → Bluetooth」で、使っているターミナル（ターミナル / iTerm など）を許可する。許可しないとスキャンが空のまま、または権限エラーになる。Chrome / Edge を直接 Web Bluetooth で使う場合も、Chrome / Edge を Bluetooth 許可対象にする。

Mac 固有の注意: この Mac では、非 Terminal のシェル（OpenCode や VS Code の統合ターミナル等）から `.venv/bin/python tools/cad70_bridge.py` を直接起動すると、数秒後に SIGABRT（`Abort trap: 6`、exit 134）で落ちる。クラッシュログ（`~/Library/Logs/DiagnosticReports/Python-*.ips`）の termination は TCC 由来で「NSBluetoothAlwaysUsageDescription が Info.plist に無い」であり、Homebrew Python 3.12 の venv でも同様に落ちる。一方、Finder から `tools/cad70_bridge.command` をダブルクリック（Terminal.app 経由）すると 20 秒以上安定稼働し `/cadence` も正常応答する。Mac では Terminal.app 経由の `.command` 起動を使い、非 Terminal シェルからの直接 Python 起動は避ける。

### 4-4. 動作確認

```bash
curl -s http://127.0.0.1:8765/cadence
```

起動直後は `{"ok": true, "sensor": false, "rpm": 0.0}` が返る。CAD70 のペダルを 2〜3 回回して起こすと、ブリッジが自動でスキャン・接続し、`sensor` が `true` になると回転に応じた `rpm` が返る。アプリ側は約 0.8 秒間隔でブリッジを検出し、設定画面では「ローカルブリッジ使用中」、走行画面では「CAD70 接続中（ブリッジ）」になる。ブラウザをリロードしてもブリッジが生きていれば選択不要。

注意:
- ブリッジは `127.0.0.1:8765` のみ待ち受ける。アプリ側の接続先も 8765 固定なので、`CAD70_BRIDGE_PORT` を変える場合はアプリ側の対応も必要
- CAD70 は省電力で切れるので、接続しないときはペダルを回して起こす
- スマホの iGPSPORT アプリ・サイコン・他のタブが CAD70 に接続しているとつながらないので切る
- OS の Bluetooth 設定で CAD70 を事前ペアリングしない方が安定する
- ブリッジ未起動時の初回確認でブラウザのコンソールに `ERR_CONNECTION_REFUSED` が出るのは既知（動作に影響なし）。未使用時は約10秒間隔で低頻度再探索するので、後からブリッジを起動してもリロード不要。一度ブリッジを使うと `localStorage` の `vzfit.bridge.v1` を記憶し、以後 2 秒間隔で再試行する。起動直後の `sensor:false` 中は「ローカルブリッジ待機中（デモ走行可）」となり、↑ / パッドA のデモ入力が使える
- ポート使用中なら `lsof -nP -iTCP:8765 -sTCP:LISTEN` で確認して古いブリッジを止める

## 5. CAD70 を Web Bluetooth で直接つなぐ場合（ブリッジなし）

Chrome または Edge で `http://localhost:5173/`（または `4173`）を開き、CAD70 を起こしてから設定画面の「CAD70を接続」→ デバイスを選ぶ。初回は macOS の Bluetooth 許可が必要。`navigator.bluetooth.getDevices()` は通常設定では使えないため、ブリッジなしだとリロード後に選び直しが必要。Safari は Web Bluetooth 非対応なので、地図・デモ走行・クイックセーブは動いても CAD70 実測接続には使えない。

## 6. 変更時のルール（リポジトリ共通）

- 作業前に `AGENTS.md` と `.opencode/rules/phronisis_code.md`、`shared/phronisis_code/orchestration_flow_code.md` を読む
- タスクの記録は `tasks/261230_vzfit_cycling/brief.md` / `plan.md` / `log.md` と `app/README.md` を更新する
- 完了前に typecheck / test / build / `code_health_check.py` を通し、Hayato の最終ゲートを受ける
- `tasks/261002_diarization/` の未追跡ファイルはこのタスクと無関係なのでステージしない

## 7. トラブルシューティング

| 症状 | 原因・対処 |
|---|---|
| `zsh: command not found: npm` | Node.js が未導入か PATH 外。Node 22 LTS を入れてターミナルを開き直す |
| Vite / vitest が Node バージョンで失敗 | Node が古い。`^22.12.0` または `^24.0.0`（`>=26` も可）にする |
| `npm install` でネイティブ依存が壊れる | Windows の `node_modules` をコピーした可能性。`rm -rf node_modules && npm install` |
| `python3: command not found` / 古すぎる | Python 3.9 以上を python.org または Homebrew で入れる。`python3 --version` 確認 |
| `ModuleNotFoundError: bleak` | `source .venv/bin/activate` を忘れているか未インストール。`python -m pip install bleak` |
| ブリッジのスキャンが空・権限エラー | システム設定の Bluetooth 許可を確認。iGPSPORT アプリ等の接続を切る。CAD70 のペダルを回して起こす |
| ブリッジが `Abort trap: 6` / exit 134 で落ちる（`Python-*.ips` に NSBluetoothAlwaysUsageDescription） | 非 Terminal シェルから直接起動した場合の TCC 制約。Finder から `tools/cad70_bridge.command` をダブルクリックして Terminal.app 経由で起動する |
| アプリがブリッジを使わない | `curl -s http://127.0.0.1:8765/cadence` が返るか確認。ページを再読込。CORS/PNA ヘッダはブリッジ側で返却済み |
| `Cannot listen on 127.0.0.1:8765` | 既にブリッジが起動中。`lsof -nP -iTCP:8765 -sTCP:LISTEN` で確認して止めるか、そのまま使う |
| Safari で CAD70 が見つからない | Safari は Web Bluetooth 非対応。Chrome または Edge を使う |
| 地図タイルが出ない | ネット接続を確認。OpenFreeMap は API キー不要だが通信必須。少し待って再読込 |
| 3Dの起伏と画面下の起伏ガイドの形が違う | 仕様。3Dは「起伏の誇張」で高さを変えた見た目、起伏ガイドは同じDEMを10m間隔で再サンプルし誇張に連動した固定スケールで描く。右端到達・曲がり角・分岐選択で描き直す。固定ルートはプロファイル（Valhalla等）と3D（AWS DEM）のデータ源が違う |

## 8. Mac と Windows の差分まとめ

- 起動スクリプト: アプリ本体は Windows が `play.bat`、Mac が `play.command`。CAD70 ブリッジは Windows が `tools/cad70_bridge.bat`、Mac が `tools/cad70_bridge.command` または `python3 tools/cad70_bridge.py`
- Python コマンド名: Windows は `python`、Mac は `python3`（venv 内は `python`）
- Bluetooth 許可: Windows は OS 設定/ブラウザ側、Mac は「システム設定 → プライバシーとセキュリティ → Bluetooth」でターミナル/Chrome/Edge を許可
- ブラウザ: どちらも Chrome / Edge 推奨。Safari は Web Bluetooth 非対応
- `localStorage` のデータ（履歴・クイックセーブ・設定・ブリッジ記憶）は OS ではなくブラウザのオリジン（`localhost:5173` / `localhost:4173`）ごとに保存される。Mac では最初は空の状態から始まる
- パス区切りは `/`、改行は LF。アプリ内のパスは相対パス（`base: './'`）なので Mac でもそのまま動く
