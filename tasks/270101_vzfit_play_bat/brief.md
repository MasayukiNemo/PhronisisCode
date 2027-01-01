# brief: VZfit 起動用 play.bat の追加

## 背景・課題
根本さん「バッチファイル頼む。」再起動後に `npm run dev` を毎回打たず、ダブルクリックで遊べるようにする。

## 目的
`tasks/261230_vzfit_cycling/app/play.bat` を追加し、Windows でサーバー起動とブラウザ表示を1操作で行う。

## 成功基準（必須）
- [x] 必須: `play.bat` が Node 確認・node_modules 不足時の npm install・既起動時はブラウザのみ・起動待ち後に `http://localhost:5173/` を開く・Ctrl+C/クローズで終了できる
- [x] 必須: README の起動節に `play.bat` を追記
- [x] 必須: バッチの構文/起動確認、Hayato最終ゲート、commit/push、SC

## 非スコープ
- CAD70ブリッジの自動起動（`tools\cad70_bridge.bat` を別途使う）
