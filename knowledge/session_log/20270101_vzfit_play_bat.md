# 20270101 VZfit起動用 play.bat の追加

## 発火点
根本さん「バッチファイル頼む。」再起動後に毎回 `npm run dev` を入力せず、ダブルクリックで遊べるようにする依頼。

## 流れ
- `tasks/261230_vzfit_cycling/app/play.bat` を新規作成。Node確認、初回 `npm install`、既起動（localhost:5173応答）ならブラウザだけ開く、未起動ならバックグラウンドPowerShellで起動を待って既定ブラウザを開きつつ `npm run dev` を前景実行。
- 初回の日本語UTF-8メッセージ版はcmdがCP932として解釈して構文破綻したため、ASCIIメッセージ＋CRLFに修正。
- `cmd /c play.bat` をバックグラウンド起動してVite起動・`http://localhost:5173/` HTTP 200応答を確認し、プロセスツリー停止・ポート解放まで確認。
- README の起動節に `play.bat` の説明を追加。
- Hayato最終ゲートPASS（WARN: 待機判定が200–499、成功時pause残存等の軽微指摘、必須修正なし）。
- task commit `2e179b4`。

## 判断
- バッチ内メッセージは文字化けと構文破綻を避けるためASCIIにした。
- CAD70ブリッジは非スコープ。使う場合は `tools\cad70_bridge.bat` を別途起動する。

## 検証と残ったモヤモヤ
- バッチの起動とHTTP応答は実測済み。CAD70ブリッジ併用時のplay.batからの自動起動は未実装。
