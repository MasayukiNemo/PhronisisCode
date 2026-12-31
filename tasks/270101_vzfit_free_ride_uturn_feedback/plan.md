# plan: フリー走行の右左折フィードバック改善と折り返し往復の抑止

1. [x] `config.ts`: `uturnCap` を 1 に、`uturnNodeCap: 2` を追加
2. [x] `free_ride.ts`: 同一ノード折り返し回数と `uturnBlocked` を追加。新規エッジ追加による上限解除は `uturnBlocked` のときだけにし、走行中のタイル追加でリセットされないようにする。選択中分岐は150m手前でも下部ヒントに表示
3. [x] `main.ts`/`style.css`: 分岐選択を距離に関係なく受付、変更時に「左折を選択しました」等のフラッシュ、選択中ガイドの「（選択中）」表記とオレンジ枠、同一選択/選択不可のフィードバック
4. [x] テスト追加（選択中ヒントの遠距離表示）、検証（typecheck/test 235件/23ファイル/build/health/ブラウザ）
5. [x] README/タスク文書、Hayato最終ゲート、commit/push、SC
