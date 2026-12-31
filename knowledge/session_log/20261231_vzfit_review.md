# 20261231 VZfitアプリ全体の6神コードレビュー

## 発火点

根本さん「もう一度神々つかってコードレビューを全体でかけてみようか。前回からだいぶ変わったし」。VZfitアプリ（`tasks/261230_vzfit_cycling/app`）がCAD70ブリッジ、Valhalla、シナリオ54本、走行UI、クイックセーブ、ミニ地図刷新、macOS手順などで大きく変わったタイミングでの全体レビュー。

## 流れ

- 課題を `tasks/261231_vzfit_review/` に起票（レビューと報告まで、コード修正は別タスク）。
- 6神を別観点で読み取り専用並列招集: Gaia（アーキテクチャ・状態設計）、Hermes（外部I/O・ブラウザ・実行環境・クロスプラットフォーム）、Daedalus（正しさ・バグ・性能）、Metis（品質・可読性・UX/a11y・ドキュメント）、Artemis（要件トレーサビリティ・テスト十分性）、Athena（E2E統合フロー・横断リスク）。
- ベースライン: typecheck PASS、npm test 179件/20ファイル PASS。
- Kaiが6神の結果を裏取り・重複統合し `tasks/261231_vzfit_review/review.md` を作成。P0なし、P1 10件、P2 37件、推奨テスト計画・推奨修正順序を記載。
- 主要裏取り（コード・外部仕様・依存engines）:
  - MapLibre `Style.serialize()` は未ロードで undefined（`src/style/style.ts:1573-1578`）→ 読込前 `enterRide` の `getStyle().layers` が落ちる。`clearRoute` の `pendingRoute` 残留も確認
  - ブリッジの `sensor:false` でも `connected` 扱い・`frame` が `demoSource` を読まない
  - `btnInfo` が `syncMiniVisibility` を呼ばず、モデルパネルとミニ地図が同じ top/right で重なる
  - `wakelock.ts` が `release` を購読せずタブ復帰後に再取得しない
  - `sensors.ts` の ArrowUp が入力フォーカスを無視して preventDefault
  - vitest 5.1.2 の engines は `^22.12.0 || ^24.0.0 || >=26.0.0`（MAC_SETUPの`^20.19`は不一致）、package.jsonにenginesなし
  - routingは全体予算がなく最悪30〜120秒、成功基準「10秒以内」と乖離
  - `rebuild-scenarios-index.mjs` が roundTrip を落とす、実JSON54本の整合テスト未常設、index.htmlに「6コース」表記
  - main.ts（約1,900行）など結線部分に自動テストなし
- Hayato最終ゲート: WARN（必須修正はP1-1のP0/P1分類根拠の文言追記のみ）→総評とP1-1に条件付き・保存データは残るためP1と追記し、`**`太字除去・行数表記統一。再レビュー不要との判定。
- タスクcommit `f38f4d8`。Athenaがリポジトリ外に作った確認用一時ファイル（Temp/opencode/vzcheck.cjs）は削除済み。

## 判断

- 今回はレビューと報告まで（コード修正は次タスクで優先順位に従って実施）。全体レビューで論点が広く、修正範囲は根本さんの判断を挟むため。
- 6神は役割分担して全員招集。重複はKaiが統合し、根拠のない推測は除外、未確認事項を明記。
- P0なし。P1-1のクラッシュは条件付き（低速回線＋読込前開始）で保存データは残るためP1。他P1はブリッジ待機中のデモ封鎖、パネル/ミニ地図、狭幅レイアウト、↑キー、Wake Lock、Node要件、ルーティング全体予算、シナリオJSON/再生成ツール、重要パスのテスト不在。
- 推奨修正順序: (1) スタイル読込前enterRide/pendingRoute、(2) ブリッジsensor:false/デモ、(3) btnInfo/狭幅/↑キー、(4) Wake Lock、(5) ルーティング全体予算、(6) Node要件＋シナリオJSONテスト/rebuild、(7) テスト基盤、(8) 設定/クイック読込整理、(9) BLE/SW/キャッシュ堅牢化、(10) ドキュメント同期とアーキテクチャ分割。

## 検証と残ったモヤモヤ

- 検証: Kaiがtypecheckと179件/20ファイルを再実行しPASS。主要P1はコード・MapLibre実装・vitest/vite enginesで裏取り。Hayatoが抜き取り確認（実コード・MapLibre・engines・テスト再実行）し、WARN（文言のみ）→修正済み。
- 未確認（実機・実測待ち）: P1-4狭幅レイアウトの実ブラウザでのピクセル確認、P1-1の低速回線リロード再現、Wake Lockの実機再取得、公開API実通信（brouter.deは本日403）、GitHub Pages実配信、CAD70/ブリッジ/Mac実機、性能再計測。
- 次の一手: `tasks/261231_vzfit_review/review.md` のP1から順に修正タスクを切る。P1修正時は回帰テスト（シナリオJSON整合、MapView/MiniMapモック、WakeLock、sensors入力フォーカス、BLEブリッジ状態遷移、ルーティング全体予算）を同時に追加する。

<!-- status: complete | agent: kai -->
