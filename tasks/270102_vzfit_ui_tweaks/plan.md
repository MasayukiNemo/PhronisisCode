# plan: VZfit ミニ地図ボタンのホバー視認性と3D走行専用の道路幅

1. [x] `.minimap-ui button:hover` の濃色背景をCSSで明示し、ホバーで消えないようにする
2. [x] `src/roadwidth.ts` の走行倍率を2.4へ上げ、`map.ts` は元のline-width式を記録して `enterRide` で適用、`leaveRide` で復元する
3. [x] map/roadwidthの単体テスト追加（289件/28ファイル）、typecheck/build/health PASS
4. [x] ブラウザ（dev 5173）でミニ地図ボタンのhover表示と、設定画面/走行中/復帰時のline-widthを確認、後始末
5. [x] ドキュメント更新、Hayato最終ゲート、commit/push、SC
