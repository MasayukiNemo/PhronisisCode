# plan: フリー走行の川の橋接続・直進選択・3D走行の道路幅増

1. [x] `free_ride.ts` の立体交差共有端点の許容距離を`nodeSnapM`へ（橋端点のタイルずれ2.28mを吸収）
2. [x] `BranchDirection`/`BranchOptions`/`chooseBranch`/`extendIfNeeded`/ヒントに`straight`追加。パッド上（十字12/axisY<=-0.6）とCAD70接続中のキーボード↑を配線
3. [x] `roadwidth.ts` の`allRoads`を3.5へ。既存の走行中のみ適用・`leaveRide`復元を維持
4. [x] 単体テスト追加（橋端点2mオフセット接続、右→直進切替/直進無しno-route、ヒント、パッド上直進、allRoads=3.5）→ 290件/28ファイル
5. [x] typecheck/build/health PASS、ブラウザで実データ橋通過・パッド右→直進・道路幅18→63→18復元を確認、後始末
6. [x] README/MAC_SETUP/index/plan/brief更新、Hayato最終ゲート、commit/push、SC
