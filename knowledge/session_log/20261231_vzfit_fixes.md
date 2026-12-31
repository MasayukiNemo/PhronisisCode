# 20261231 VZfitレビュー指摘の順次修正

## 発火点

根本さん「でてくるもんやな。順に対応しよう」。前タスク `tasks/261231_vzfit_review` の6神統合レビュー（P0なし・P1 10件・P2 37件）を受け、推奨修正順序に従ってP1全10件＋高優先P2を実装した。

## 流れ

- 課題を `tasks/261231_vzfit_fixes/` に起票（brief/plan/log）。実装修正タスクのため6神・Metisは不招集、Kaiが直接修正し、Hayato最終ゲートのみ実施。
- バッチA: MapViewの未ロード時カリング保留＋load時同期と`clearRoute`の`pendingRoute`消去、BLEブリッジ`sensor:false`時の`bridgeWaiting`／デモ入力継続、`btnInfo`とミニ地図の復帰、sensorsの入力フォーカス時↑無視＋hold解放時のタップ残留防止、Wake Lockのrelease購読・世代トークン・disableレース、MAC_SETUPのNode要件とpackage.json engines、狭幅レイアウト用CSS。
- バッチB: ルーティング全体9.5秒予算（Valhalla 4.5s/BRouter 2.5s/OSRM 2.5s）・Uターン再探索も予算内・部分標高採用・座標範囲検証・非AbortError理由伝播、シナリオ再生成ツールのroundTrip出力と実JSON54本の整合テスト＋loadStaticRoute実JSONテスト、history/route検証強化、行って戻るループ除去の3x3空間グリッド化、minimap progressS/同一参照skip/署名先行/非表示skip、lastLocの道路・町名別未解決フラグ、startRide abort/失敗時クリア、ascent等メタデータ保持、履歴既定名除外、バス停文言統一。
- バッチC: Service Worker v2・activateで旧キャッシュ削除・waitUntil・style/planet network-first、mapcache 10秒タイムアウトと159タイル注記、maplibre-gl 6.23.1固定・worker sourcemap注記除去、PythonブリッジCSC wheelフラグ（offset+6）と初回probe失敗後10秒再探索、a11y（aria-pressed/role/aria-live/aria-expanded/Esc）・文言・見出し・履歴全消去確認・ミニ地図幅クランプ、README/MAC_SETUP/plan/log更新。
- 検証: typecheck PASS、`npm test` 199件/22ファイル PASS（+20件、map.test.ts/wakelock.test.ts新規）、build PASS、health 5/5 PASS。previewブラウザでシナリオ5km読込→走行、btnInfoでミニ地図非表示→再表示、iframe幅1200/1100/1000/980/900/760/600でHUD/ride-top/guide/minimapの重なりゼロ、モックブリッジsensor:falseで「ローカルブリッジ待機中（デモ走行可）」→停止後デモ復帰を実測。
- Hayato最終ゲート: WARN（コード修正・回帰テスト・ブラウザ実測はPASS、必須修正はreview.md対応状況の表記とbriefスコープのP2-37追記のみ）→P2-21一部対応・P2-16範囲限定・P2-26残課題を明記し、brief/plan/logの残課題も整合させて確定。
- タスクcommit/push `0c96719`。

## 判断

- 対応順はreview.mdの推奨順に従い、まず実害が明確なP1から着手。P1は全10件解消。
- ルーティングは「10秒以内」の成功基準を守るため、各リクエスト10秒のままではなく全体9.5秒予算＋プロバイダ別配分に変更。時間切れは直線または既得ルートで返す。
- 大規模設計リファクタ（main.ts分割、MapView/MiniMap共通化、設定スキーマ・storage key共通化、クイック読込二重初期化、rAF停止、テストヘルパ共通化）とブリッジCORS/Host制限は回帰リスクを避けるため別タスクに残した。
- 追加で見つけたlastLocのフラグが移動後に古い値を残す問題と、dispose時のブリッジ状態をコードレビュー中に修正した。

## 検証と残ったモヤモヤ

- 検証: 上記のとおり自動テスト199件/22ファイル、typecheck/build/health、ブラウザ実測、Hayatoゲート。テスト内訳はmap 4、wakelock 3、sensors +2、ble +2、routing +5新規＋既存1更新、scenarios +2、history +1、route +1。
- 未確認（実機・環境依存）: 実機CAD70接続、Mac実機、低速回線リロード再現、GitHub Pages実配信、公開APIでのルーティング実測。600px幅で「大きめ」ミニ地図と長い案内バナーの組み合わせは今回未確認（既定の小さめは実測ゼロ）。
- 残課題: review.md P2-1〜10の設計整理、P2-16の履歴点数・プロファイル間引き、P2-21のブリッジ停止UI・GATT切断・NotFoundError・再接続上限、P2-22ブリッジCORS/Host制限、P2-26ルーターURL差し替え。
- 次の一手: 残課題は別タスクで優先度を決めて実施。P1修正の実機確認（特にCAD70ブリッジとMac）は根本さん側の環境で行う。

<!-- status: complete | agent: kai -->
