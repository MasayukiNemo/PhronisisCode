# brief: VZfit Mac実行環境の整備

## 背景・課題
根本さん「フロニシスコード起動。このMacでもVZfitもどきを遊べるように整備してくれ」。
Windows には `play.bat` があるが Mac には同等のワンクリック起動がなく、この Mac の `node_modules` / `.venv`(bleak) も未導入だった。Mac で「ダブルクリックで遊べる」状態に整える。

## 目的
この Mac で VZfit 風ブラウザサイクリングを起動・プレイできる状態にする（CAD70 実測は `tools/cad70_bridge.command` で別起動）。Mac 用のワンクリック起動ランチャーを追加し、手順書の実差分を現行に合わせる。

## 成功基準（必須）
- [ ] 必須: Mac で `npm run typecheck` / `npm test` / `npm run build` が PASS（基準: 全件PASS、着手時実測 290件/28ファイル）
- [ ] 必須: `tasks/261230_vzfit_cycling/app/play.command` を追加。Node存在確認（バージョン強制なし）・初回 `npm install`・既起動時はブラウザのみ・起動待ち後に `http://localhost:5173/` を Chrome優先（無ければ既定ブラウザ）で開く・Ctrl+C/クローズで終了・起動メッセージに `tools/cad70_bridge.command` の一行案内・実行権限付き（git mode 100755）
- [ ] 必須: dev サーバー起動と HTTP 200 応答、CAD70 ブリッジ（`.venv` の bleak）の `curl /cadence` 応答を実機確認
- [ ] 必須: `MAC_SETUP.md` と `README.md` に `play.command` を追記、`setup/mac_handover.md` の Node 要件の旧記載を現行 package.json に合わせる（実差分のみ）
- [ ] 必須: Hayato最終ゲート PASS/WARN、task commit/push、SC
- [ ] 必須: CAD70ブリッジのMac固有TCCクラッシュ（非TerminalシェルからのPython直接起動でSIGABRT）の注意と `.command`（Terminal.app経由）推奨を `MAC_SETUP.md` の起動・Bluetooth許可・トラブルシューティングに反映

## 非スコープ
- CAD70実機のBluetooth接続確認（根本さん側）
- GitHub Pages 配信、アプリ本体の機能変更
- `play.command` からの CAD70 ブリッジ自動起動（`tools/cad70_bridge.command` を別途使う）

## 制約
- 技術スタック: bash(zsh互換)。このMacの実測値: Node v26.0.0 / npm 11.12.1 / Python 3.9.6 + bleak / Google Chrome あり
- 参照: `tasks/261230_vzfit_cycling/app/MAC_SETUP.md`、`tasks/270101_vzfit_play_bat/brief.md`

## 判断の軌跡（実行中に記録）

| 論点 | 選んだ案 | 潰した案 | 理由 |
|------|---------|---------|------|
| Node確認の厳しさ | 存在確認のみ（play.batと対称） | バージョン範囲強制 | 既存環境を弾かず Windows 版と挙動を揃える（Yuna） |
| ブラウザ起動 | Chrome優先、無ければ `open` 既定 | Edge検出を追加 | Chrome/Edge両対応は仕様外の追加。Yuna合意はChrome優先のみ（Hayato） |
| 初回 npm install 分岐の検証 | node_modules を一時退避して実機で分岐確認 | 未検証と明記して通す | 成功基準を満たすため工程に明記（Hayato） |
| 文書更新の範囲 | MAC_SETUP/README追記＋mac_handoverのNode旧値のみ修正 | 全手順書の総点検 | 実差分のある箇所に絞る（Yuna） |
| ブリッジのTCCクラッシュ対処 | 既存 `.command`（Terminal.app経由）を推奨し注意を文書化 | .appラッパー新設／Homebrew Pythonへ変更 | .appはDocumentsのTCCで自前venvを読めず、Homebrew Python 3.12も同様にSIGABRT。Terminal.app経由は20秒以上安定し `/cadence` 応答を実測 |
