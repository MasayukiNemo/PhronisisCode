# brief: VZfitレビュー指摘の順次修正（P1全件＋高優先P2）

## 背景・課題

`tasks/261231_vzfit_review/review.md` の6神統合レビューで P0なし・P1 10件・P2 37件が挙がった。根本さん「でてくるもんやな。順に対応しよう」→ 推奨修正順序に従って修正した。

## スコープ（今回対応）

P1全10件:
1. [x] P1-1 地図スタイル読込前の `enterRide` クラッシュ／`pendingRoute` 残留（map.ts）
2. [x] P1-2 ブリッジ `sensor:false` 時のデモ入力封鎖・誤表示（ble.ts / main.ts）
3. [x] P1-3 推定モデルパネルとミニ地図の重なり・`btnInfo` でミニ地図復帰漏れ（main.ts / style.css）
4. [x] P1-4 狭幅でHUD/ride-top/guideが重なる（style.css、ブラウザ実測で調整）
5. [x] P1-5 ライド中の↑キーが入力コントロールを奪う（sensors.ts）
6. [x] P1-6 Wake Lockがタブ復帰後に再取得されない・disableレース（wakelock.ts）
7. [x] P1-7 MAC_SETUPのNode要件不一致・package.json enginesなし
8. [x] P1-8 ルーティング全体予算なし・成功基準10秒と乖離（routing.ts）
9. [x] P1-9 シナリオ再生成ツールのroundTrip欠落・実JSON54本の整合テスト未常設・「6コース」表記
10. [x] P1-10 重要パスの自動テスト不足（今回の修正に対応する回帰テストを追加。main.ts全配線のDOMテスト基盤は次段階）

P2のうち高優先・低リスクのもの:
- [x] P2-11 ミニ地図 progressS リセット、transit GeoJSONを署名比較後に生成、非表示時更新抑制、setRoute同一参照skip
- [x] P2-12 デモ入力のタップ→短い長押し解放後の古いRPM残留
- [x] P2-13 道路名のみ取得時に町名が停止中再取得されない
- [x] P2-14 「もう一度走る」時の駅ラベル残留（enterRideでTRANSIT_SOURCEをEMPTY）
- [x] P2-15 startRideで進行中ルート要求を中断／ルート生成失敗時の旧ルート残留
- [x] P2-16 行って戻るループ除去の空間グリッド化（履歴復元の性能対策）
- [x] P2-17 history/ buildRoute の検証強化（範囲・有限・上限）
- [x] P2-18 経路応答の座標検証・abort判定・height部分成功採用・全ゼロ標高の誤警告
- [x] P2-19 ループ除去時のascent引継ぎ、履歴ラベルの既定ルート名除外
- [x] P2-20 最寄りバス停文言の`busStopLabel`統一
- [x] P2-21 ブリッジ: Python CSC wheelフラグ対応、初回probe失敗後の低頻度再探索、README整合
- [x] P2-23/24/25 Service Workerの版・activate削除・waitUntil・style network-first、mapcacheタイムアウト・159タイル注記、maplibre-glバージョン固定・worker sourcemap注記削除
- [x] P2-27 履歴の全消去に確認
- [x] P2-28〜33 文言・a11y・見出し・ラベル・ヒント・パネルEsc・aria-expanded・aria-pressed・aria-live・ボタンサイズ・ミニ地図幅クランプ
- [x] P2-34〜37 MAC_SETUP 179件表記の一般化とNode要件、index.html 9コース、plan旧設計の更新、README例・コメント・log旧値注記、READMEのプライバシー・ローカル専用・PNA注意書き（P2-37）

## 非スコープ（残課題としてreview.mdに残す）

- main.tsの大規模分割（RideSession/SetupController/HudBinder）とMapView/MiniMapの共通モジュール化（設計リファクタは別タスク）
- 設定スキーマ・storage_keysの全面共通化、クイック読込の二重初期化、rAF停止、テストヘルパ共通化（P2-1〜10）
- P2-16の残り（履歴点数上限・プロファイル間引き）、P2-21の残り（ブリッジ停止UI・GATT切断・NotFoundError・再接続上限）
- ブリッジのCORS/Host制限（P2-22）、P2-26のルーターURL差し替え
- 実機CAD70/Mac実機/低速回線/性能再計測（可能な範囲でブラウザ確認）

## 成功基準

- [x] 必須: P1-1〜P1-10をすべて修正し、各修正に対応する回帰テストまたはブラウザ検証を追加
- [x] 必須: 上記P2修正を反映し、既存テスト179件＋新規テストがPASS、typecheck/build/health 5/5 PASS（最終: テスト199件/22ファイル、typecheck PASS、build PASS、health 5/5）
- [x] 必須: `brief/plan/log/README/MAC_SETUP` の該当記述を更新（件数・Node要件・9コース・旧設計注記）
- [x] 必須: Hayato最終ゲートPASS/WARN（重大な残必須なし）
- [x] 必須: レビューで未確認だったP1-4狭幅・P1-1読込前挙動などをブラウザで可能な限り実測（iframe幅1200/1100/1000/980/900/760/600で重なりゼロ、プレビューでbtnInfo/minimap切替、ブリッジsensor:false待機→デモ表示を実測）

## 判断の軌跡

| 論点 | 選んだ案 | 潰した案 | 理由 |
|------|---------|---------|------|
| 対応順 | review.mdの推奨修正順序どおりP1を上から、その後高優先P2 | P2から先 / 一括全面リファクタ | 根本さん「順に対応」。P1は実害が明確で小さな修正が多く、回帰テストを足しながら進められる |
| ルーティング10秒基準 | 総予算（9.5秒）＋プロバイダ別上限（Valhalla 4.5s/BRouter 2.5s/OSRM 2.5s）＋Uターン再探索は予算内のみ | 各10秒×3のまま仕様文言を変える / 予算なし | 成功基準2「10秒以内」を守る。Valhalla主の品質は予算内で維持し、時間切れは直線/既得ルートで返す |
| main.tsテスト | 今回の修正に対応する純粋関数・MapViewモック等の回帰テスト＋ブラウザ実測 | フルDOMテスト基盤を今回同時に構築 | 修正範囲が広く、基盤構築は別タスクの方が安全。ただし修正ごとの回帰は必ず付ける |
| 大規模リファクタ | 今回見送り、review.mdに残課題として明記 | main.ts分割を同時実施 | 回帰リスクが高く、P1修正と混ぜない |
| P2-16ループ除去 | 3x3空間グリッドで近傍候補のみ比較する方式に変更 | 点数上限を下げるだけ | 既存の除去結果を保ちつつO(n²)を解消できる。既存routeテスト全通過で確認 |
