# plan: VZfit地形起伏表示の実験

1. [x] 6神（Gaia/Hermes/Daedalus/Metis/Artemis/Athena）へ実験段階・リスク・設計を並列相談し `design.md` に統合
2. [x] `src/relief.ts` 新設（型・保存・resolve・hillshade挿入位置・Controller・DEM probe）
3. [x] `quality.ts` の走行カリングに `relief-` 除外を追加
4. [x] `map.ts` に ReliefController 配線（load適用・解除・エラー中継・hasRideState再描画・getCenter）
5. [x] `main.ts`/`index.html` に視点パネルの「起伏（実験）」UI、probe、失敗ラッチ、情景限定、既存設定との独立
6. [x] `relief.test.ts` 16件追加、既存テスト不変、typecheck/test 254件/24ファイル/build/health PASS
7. [x] ブラウザで既定OFF（DEM 0件）、hillshade/terrain適用・解除、シンプル切替、スクリーンショット、エラー0を確認
8. [x] README/MAC_SETUP/plan/brief/log更新、Hayato最終ゲート、commit/push、SC
