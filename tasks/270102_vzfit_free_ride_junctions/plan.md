# plan: フリー走行の交差点接続修正

1. [x] 実タイル3×3解析で未接続交差（内部交差209・T字192）を確認
2. [x] `src/free_ride.ts`: `MainRoadGraph` にエッジ空間グリッド（`edgeGrid`）を追加。頂点解決で既存線分内部への2.5mスナップ＋分割、線分追加時に既存ノード内部・既存エッジ交差を検出して交差ノードを挿入・既存エッジを分割し、同一層/brunnelのみ接続。oneway/classWeight/restrictedを分割時に保持
3. [x] テスト3件追加: 内部交差の接続と左右候補、T字端点の分割、層違い内部交差の非接続
4. [x] 検証: typecheck、テスト238件/23ファイル、build、health 5/5、previewブラウザでフリー走行起動・左選択・新規エラー0
5. [x] README/brief/plan更新、Hayato最終ゲート、commit/push、SC
