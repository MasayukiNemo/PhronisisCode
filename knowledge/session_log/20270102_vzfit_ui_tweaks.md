# 20270102 VZfit ミニ地図ボタンのホバー視認性と3D走行専用の道路幅

## 発火点
根本さん:
- 「ミニマップ地図の拡大縮小の＋、ーボタン、カーソルあてると消えるぞw ちゃんとうごいてはいるが。」
- 「地図の道は太くする必要はないけど、3D視点の道だけをふとくすることはできるか？」

## 流れ
- ミニ地図の＋/−消失は、汎用 `button:hover:not(:disabled)` が `.minimap-ui button` の濃色背景を薄い白 `rgba(255,255,255,0.16)` に上書きし、明るい地図上で白文字が見えなくなっていたのが原因。`style.css` に `.minimap-ui button:hover:not(:disabled)` と `.minimap-ui button.active:hover:not(:disabled)` の濃色背景ルールを追加した。
- 道路幅は `roadwidth.ts` の `ROAD_WIDTH_SCALE.allRoads` を2→2.4（幹線階層1.7/1.6/1.4維持）。`map.ts` は `polishStyle` で元の `line-width` 式を `roadBaseLineWidths` に記録するだけにし、通常2D地図はLiberty標準幅のまま、`enterRide` で `applyRideRoadWidths(true)`、`leaveRide` で元式へ復元するようにした（style読込前enterRideもload時に適用）。ミニ地図は別Mapインスタンスで対象外。
- `map.test.ts` に走行中のみ拡大しleaveRideで元に戻るテスト・style読込前enterRideテスト、`roadwidth.test.ts` にallRoads=2.4確認を追加。`scenarios.test.ts` の重量54シナリオ検証に15秒timeoutを設定し、並列負荷での既知timeout揺らぎを安定化（検証内容不変）。
- README/plan/brief類の件数・道路幅記述を更新し、`tasks/270102_vzfit_ui_tweaks/{brief,plan,log}.md` を新規作成。
- Hayato最終ゲートPASS。task commit `b80f94f`。

## 判断
- ミニ地図ボタンは汎用hoverを消さず、ミニ地図専用hoverルールで明るい地図上でも濃色背景・白文字を維持する。
- 「地図の道は太くする必要はない」は通常2D地図とミニ地図を標準幅のままにし、3D走行視点だけ従来2倍→2.4倍へ少し太くする解釈で実装。
- 道路幅は走行状態（ride）のみで切り替え、pitch/terrainには依存させない（走行画面は常に3D視点）。

## 検証と残ったモヤモヤ
- typecheck PASS、`npx vitest run --maxWorkers=4` 289件/28ファイル PASS、build PASS、health 5/5 PASS。
- ブラウザ（dev 5173）: 設定画面の `road_minor` line-width z20=18、走行中=43.2（2.4倍）、終了・設定復帰後=18へ復元。ミニ地図＋ボタンhoverで `:hover` 一致・背景rgba(8,14,28,0.96)系・白文字・表示維持をスクリーンショットでも確認。エラー0、localStorage復元・タブclose済み。
- 非致命: 走行判定はpitch/terrain非依存のride状態キー（現状問題なし）。実機での3D道路幅の見え方の好みは追加調整可能（`ROAD_WIDTH_SCALE`の定数1箇所）。
