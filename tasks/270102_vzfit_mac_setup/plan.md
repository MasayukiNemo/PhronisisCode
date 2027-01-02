# plan.md — 実装計画

## アーキテクチャ
- Mac 用起動ランチャーは `tasks/261230_vzfit_cycling/app/play.command`（macOS は `.command` をダブルクリックで Terminal 実行）。Windows `play.bat` と同じ責務: Node 存在確認（バージョン強制なし） → node_modules 不足なら npm install → localhost:5173 既起動確認 → 未起動ならブラウザ待機オープン + `npm run dev`。
- ブラウザは Chrome（`/Applications/Google Chrome.app`）があれば Chrome で開き、無ければ `open` で既定ブラウザ。起動メッセージに CAD70 実測は `tools/cad70_bridge.command` を別途、と一行案内。
- 実行環境整備: app 配下で `npm install`（node_modules）と `python3 -m venv .venv` + `bleak`。どちらも `.gitignore` 済み。
- CAD70 ブリッジは既存の `tools/cad70_bridge.command` が `.venv` を優先して使う。Mac では Terminal.app 経由（Finder ダブルクリック）を推奨し、非 Terminal シェルからの直接 Python 起動は TCC で SIGABRT するため注意を文書化。

## タスク分解
1. [x] トライアングル（Yuna/Hayato）で仕様確定
2. [x] 招集: Artemis(計画)→Daedalus(play.command実装+ドキュメント更新)→Metis(スクリプト堅牢性レビュー、指摘修正)
3. [x] 実機検証: typecheck/test/build/health、play.command の新規起動・既起動分岐、node_modules 一時退避で初回 npm install 分岐、dev 200、bridge /cadence（Terminal.app経由）、`tools/cad70_bridge.command` 実在
4. [ ] Hayato最終ゲート、commit/push、SC

## 依存関係
```
トライアングル → Artemis → Daedalus → Metis → 実機検証 → Hayato → commit/push → SC
```

## リスク
- `play.command` のブラウザ待機ループが終了後に残る: PID/サブシェル管理をWindows版同様にシンプル化し、起動後に必ず終端する。
- 既起動チェックの誤判定: HTTP 2xx-4xx で判定（play.bat と同一ロジック）。
- 初回分岐の検証で node_modules を壊す: 退避→検証後はそのまま npm install で再構築されることを確認し、テストで健全性を確認。
- macOS Gatekeeper/実行権限: `chmod +x` し git mode 100755 を確認。
- 非 Terminal シェルからの Python ブリッジ起動は TCC で SIGABRT: Terminal.app 経由の `.command` を推奨し、MAC_SETUP に注意を明記。
