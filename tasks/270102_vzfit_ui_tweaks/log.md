# log: VZfit ミニ地図ボタンのホバー視認性と3D走行専用の道路幅

## 実行記録

| 日付 | 内容 | 結果 |
|------|------|------|
| 2027-01-02 | 根本さん「ミニマップの＋、ーボタンがカーソルあてると消える」「地図の道は太くする必要はないけど3D視点の道だけをふとくできるか」→ 原因は汎用`button:hover`がミニ地図ボタンの濃色背景を薄い白に上書きしていたこと。`style.css`に`.minimap-ui button:hover:not(:disabled)`と`.active:hover`の濃色背景ルールを追加 | 実装 |
| 2027-01-02 | `roadwidth.ts`の`allRoads`を2→2.4へ。`map.ts`は`polishStyle`で元のline-width式を`roadBaseLineWidths`に記録し、走行しない間は標準幅のまま`enterRide`で`applyRideRoadWidths(true)`、`leaveRide`で元の式へ復元。style読込前に`enterRide`した場合もload時に適用 | 実装 |
| 2027-01-02 | テスト: `map.test.ts`に走行中のみ拡大しleaveRideで元に戻るテスト・style読込前enterRideテストを追加、`roadwidth.test.ts`にallRoads=2.4を追加。`scenarios.test.ts`の重量テストに15秒timeoutを設定し並列負荷での既知タイムアウト揺らぎを安定化 | 289件/28ファイル PASS |
| 2027-01-02 | typecheck PASS、build PASS、health 5/5 PASS | PASS |
| 2027-01-02 | ブラウザ（dev 5173）: 設定画面の`road_minor` line-width z20=18、走行開始後=43.2（2.4倍）、終了・設定復帰後=18へ復元。ミニ地図の−/＋ボタンはhoverで`:hover`一致・背景rgba(8,14,28,0.96)系・白文字のまま表示（スクリーンショット確認）、エラー0。localStorage復元・タブclose | PASS |

## 判断の軌跡

| 論点 | 選んだ案 | 捨てた案 | 理由 |
|------|---------|---------|------|
| ミニ地図ボタンのホバー | ミニ地図用のhoverルールで濃色背景を維持 | 汎用hoverの削除／ボタンのbackgroundを`!important` | 他のボタンのホバー挙動を変えず、ミニ地図だけ明るい地図上で視認性を保つため |
| 道路幅の適用範囲 | 元のline-width式を保存し3D走行中のみ2.4倍＋階層、leaveRideで復元 | スタイル読込時に全体へ適用したまま／走行中も2倍のまま | 通常2D地図とミニ地図は標準幅のままにし、3D走行の道だけを少し太くする要望に合わせるため。style読込前enterRideもload時に適用 |
| 太さ | allRoads 2→2.4（幹線階層1.7/1.6/1.4維持） | 2倍のまま／大幅拡大 | 3D視点で従来より少し太くしつつ、幹線との階層と見通しを維持するため |
| 既知flaky | scenarios.testの重量テストのみtimeout15秒 | テスト削除／全体のtimeout変更 | 54本の実JSON検証は保持しつつ、並列負荷時の5秒timeout揺らぎだけを解消するため |

## Hayato最終ゲート

| 日付 | 判定 | 内容 |
|------|------|------|
| 2027-01-02 | PASS | 4点: 仕様逸脱PASS（ミニ地図ボタンは`.minimap-ui button:hover:not(:disabled)`と`.active:hover`の濃色背景で可視性維持、道路幅は2D地図・ミニ地図はLiberty標準のまま走行視点のみ2.4倍＋階層1.7/1.6/1.4、leaveRideで元式復元）／バグ致命傷PASS（`roadBaseLineWidths`記録・`rideRoadWidthApplied`冪等・style読込前enterRideもload時適用、289件/28ファイル・typecheck・build・health5/5再現一致）／手続きPASS（map/roadwidthテスト追加、scenarios.testはtimeout15秒のみ変更で検証内容不変、ブラウザで2D=18→走行43.2→復元18とhover時背景・白文字・表示維持・エラー0・後始末を確認）／軌跡PASS（brief/plan/log新規作成、README/plan/各briefの件数・記述更新、実装と文言一致）。非致命注記: 走行判定はpitch/terrain非依存のride状態キー（走行画面は常に3D視点のため現状問題なし）。commit/push→SCへ |
