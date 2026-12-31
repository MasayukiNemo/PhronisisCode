# plan: VZfitアプリ全体のコードレビュー

1. [x] 課題確定: brief作成、対象とレビュー観点を確定
2. [x] 6神並列レビュー: Gaia / Hermes / Artemis / Daedalus / Metis / Athena を別観点で起動（全員完了）
3. [x] Kaiによる検証: 主要指摘をコード・MapLibre実装・依存enginesで裏取りし、重複を統合
4. [x] `review.md` 作成: P0なし / P1 10件 / P2 37件、根拠、修正案、推奨アクション、テスト計画
5. [x] Hayato最終ゲート: WARN（必須修正はP1-1のP0/P1分類根拠の文言追記のみ）→追記済み
6. [x] 報告・タスクcommit → 新SC手順でSC（SCは別コミットで、この直後に実行）

## レビュー対象

- `tasks/261230_vzfit_cycling/app/src/**`（main.ts, map.ts, minimap.ts, minimap_model.ts, routing.ts, route.ts, model.ts, engine.ts, ble.ts, csc.ts, sensors.ts, transit.ts, quicksave.ts, history.ts, scenarios.ts, guidance.ts, location.ts, profile.ts, scenery.ts, mapcache.ts, quality.ts, roadwidth.ts, gradefeel.ts, development.ts, minimap.ts, minimap_model.ts, config.ts）
- `app/index.html`, `app/src/style.css`, `app/tools/*`, `app/public/sw.js`, `app/package.json`, `app/vite.config.*`
- `tasks/261230_vzfit_cycling/{brief,plan,log}.md`, `app/README.md`, `app/MAC_SETUP.md`
- テスト一式（`src/*.test.ts`）
