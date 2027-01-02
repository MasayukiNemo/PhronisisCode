# 20270102 VZfit Mac実行環境の整備

## 発火点
根本さん「フロニシスコード起動。このMacでもVZfitもどきを遊べるように整備してくれ」。
既存の Windows 向け `play.bat` はあるが Mac 用ワンクリック起動が無く、この Mac は `node_modules` / `.venv`(bleak) も未導入だった。

## 流れ
- この Mac に Node v26.0.0 / npm 11.12.1 / Python 3.9.6(CLT) / Chrome を確認。`tasks/261230_vzfit_cycling/app` で `npm install` と `python3 -m venv .venv` + bleak を導入。
- タスク `tasks/270102_vzfit_mac_setup` を起票（brief/plan/log）。Yuna照合→Hayato刺突→Artemis計画→Daedalus実装→Metisレビュー→Kai実機検証→Hayato最終ゲートPASS。
- `tasks/261230_vzfit_cycling/app/play.command` を新規追加（mode 100755）: Node存在確認のみ・初回 `npm install`・既起動ならブラウザのみ・Chrome優先で開く・Ctrl+Cでexit 130・起動メッセージに `tools/cad70_bridge.command` の絶対パス案内・待機サブシェルはtrap/60秒で終端。
- 文書更新: `app/MAC_SETUP.md`（play.command、ブリッジのTCC注意、トラブルシュート、差分まとめ）、`app/README.md`（起動節）、`setup/mac_handover.md`（Node要件を package.json engines `^22.12.0 || ^24.0.0 || >=26.0.0` に修正）。
- 実機検証: typecheck / 290件28ファイル test / build / health 5/5 PASS。play.command の新規起動（HTTP 200）・既起動・初回 npm install（node_modules退避→再生成）・Node無し・Ctrl+C（exit 130・ポート解放）を確認。ブリッジは Finderダブルクリック相当（`open tools/cad70_bridge.command`→Terminal.app経由）で20秒以上安定し `/cadence` 応答。
- commit `2f25d1e`（task commit）。push は remote URL に残っていた失効トークンで認証失敗したため、`git remote set-url origin` で資格情報なしURLに戻し `gh auth setup-git` 経由で push 成功（origin/master と HEAD 一致）。

## 判断
- Node は存在確認のみ（Windows play.bat と対称、バージョン強制しない）。ブラウザは Chrome 優先のみ（Edge 検出は追加しない）。
- 初回 npm install 分岐は node_modules を一時退避して実機検証し、再構築後にテスト再実行で健全性確認。
- ブリッジの SIGABRT は非 Terminal シェルから `.venv/bin/python tools/cad70_bridge.py` を直接起動した場合に起きる TCC 制約（`~/Library/Logs/DiagnosticReports/Python-*.ips` の termination が NSBluetoothAlwaysUsageDescription 不在）。Homebrew Python 3.12 venv でも同様。`.app` ラッパーは Documents の TCC で自前 venv を読めず不採用。既存 `tools/cad70_bridge.command` を Terminal.app 経由で使う方針とし、MAC_SETUP に注意を明記。
- 詳細: `tasks/270102_vzfit_mac_setup/log.md`。

## 検証と残ったモヤモヤ
- Mac 実機での CAD70 実測 Bluetooth 接続（ペダル回転でのセンサー認識）は未確認（根本さん側）。
- Chrome は play.command 検証で起動確認したが、GUI 上のデモ走行（↑キー入力・地図描画）はブラウザでの手動確認が未実施。
- remote URL の旧埋め込みトークンは履歴上ローカル設定に残っていたものを除去した。GitHub 側で当該トークンの失効/ローテーション確認を推奨。
