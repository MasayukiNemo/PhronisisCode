# 20261231 VZfitフリー走行モード（おまかせ自動走行＋Pad任意操作）

## 発火点

根本さん「つぎいこうか。きもちよく遊べるフリー走行モードたのむ。Padでコントロールできるが、つねにPadをにぎってなくてもつかえるでざいんにしてほしい。細い道にははいれなくてもいい」「神々も使って検討しようか」。

## 流れ

- `tasks/261231_vzfit_free_ride/` を起票（brief/plan）。Gaia/Hermes/Daedalus/Metis/Artemisを読み取り専用で並行招集し、Kaiが統合。
- Hermesの実データ・仕様調査: MapLibre `querySourceFeatures` はOpenFreeMap `transportation` のLineString/MultiLineStringをlon/latで返し、隣接タイルでfeature.id重複あり、class/subclass/oneway=1/ramp=1/access=no/brunnel/surface等を確認。Valhalla公開APIはFOSSGIS全体10req/分制約・可用性リスク・`use_roads=0.9`でも細街路を防げないため不採用。
- 採用方式: 既存OpenFreeMapの読み込み済み主要道路（primary/secondary/tertiary/trunk、access=no/bicycle=no/ramp=1/ポリゴン除外）からローカル道路グラフを構築し、外部ルーティングAPIなし・平坦固定で自動延伸。RouteDataを絶対sのままin-place延伸（openEnded）。
- 操作UX（Metis案）: おまかせ自動巡航70rpm＋自動操舵を既定にし、分岐だけ任意で左/右/おまかせ。標準Pad A=ペダル、左スティック/十字左右=分岐、X/下=おまかせ、Y=巡航、B=ブレーキ、Start=一時停止。キーボード↑/←→/↓/C/B/Space/Esc。CAD70接続中は実測のみ。
- Yuna照合: 停車理由の二値化（未読込タイルは待機、読込済み途絶は折り返し/待機）、分岐案内は実際に選択肢が分かれる交差点だけ、立体交差非接続、テンポ基準。Hayato軽量チェックWARN（属性実データ正規化・Pad検証整合・観測可能基準・localStorage範囲）をbrief/planへ反映。
- 実装: `src/free_ride.ts`新設（MainRoadGraph/FreeRider/自動・分岐選択/再計画/巡航/Pad）、route.ts（freeソース・openEnded・appendRoutePoints/truncateRouteAt/sliceRouteWindow）、engine.ts（openEnded非終了）、map.ts（queryMainRoads/updateRideRoute/resetRideTransit/resetSetupView）、main.ts（入口・状態・入力・案内/HUD/ミニ地図/プロファイル更新・一時停止・フリー用リザルト・再開・固定ルート分離）、index.html/style.css（入口・pause dialog・HUDモード・result-hint）。
- テスト: free_ride 12件、route 2件、engine 1件、map 2件を追加し、既存199件不変で216件/23ファイル PASS。typecheck/build/health 5/5 PASS。
- ブラウザ実測（preview prod）: 開始→無操作自動走行23km/h前後・分岐案内・自動右折、キー←で左選択と再計画、Bブレーキ減速→解除復帰、C/Y巡航入切、モック標準Padでスティック選択・Xおまかせ・Y巡航・Bブレーキ・Start一時停止/再開、0.79km走行で複数延伸しても待機/エラーなし、終了→「おつかれさま」リザルト→設定復帰→固定シナリオプレビュー復元→再開、固定ルート走行の非回帰、履歴/クイック保存キーnull。
- Hayato最終ゲート1回目WARN: 必須2点（複数エッジ行き止まりでuturnStreakが前進エッジでリセットされ無限往復、タイル境界待ちでも2.5秒後に折り返し二値化不成立）＋軽微（リザルト画面の失敗通知、chooseBranch更新順序、plan旧表記）。修正: 分岐到達（前方候補2本以上）時のみuturnStreakリセット、フロンティアは常時待機し2.5秒後は通信確認表示のみ、複数エッジ行き止まりテスト・欠落タイル追加で自動再開テスト追加、result-hint追加、chooseBranch検証後更新、addEdge上書き修正。
- Hayato再ゲート: WARN（BLOCKなし・コードはPASS、必須はREADME L35の旧挙動・README/briefの4m表記・plan旧関数名の文書のみ）→READMEを二値化の実態へ修正、2.5mへ統一、plan関数名をappendRoutePoints/truncateRouteAt/sliceRouteWindowへ修正。文書のみのため再ゲート不要で確定。
- タスクcommit/push `fcf35d9`。

## 判断

- 外部ルーティングAPIでの自動延伸ではなく既存タイル道路グラフを採用。レート制限・可用性・細街路除外をクラス指定で満たせ、追加API・依存なしで動く。標高は平坦固定として既知の制限に明記。
- 分岐は主要道路の前進選択肢が2本以上ある交差点だけ案内。選択なしは大通り優先＋直進性＋Uターン回避。選択時は未走行尾のみ差し替え、現在位置・速度・絶対sを維持。
- 「つねにPadを握らなくても使える」はデモ時の自動巡航70rpm既定＋自動操舵＋分岐任意で実現。CAD70接続中は漕ぐ運動を残すため実測のみ。
- 履歴・クイック保存はフリー非対象（固定ルート保存の上書き防止）。終了は一時停止メニュー＋フリー用リザルトにし、固定プレビューは復元する。
- 大規模設計リファクタやフリーの標高・ギア・保存は今回の非スコープ。

## 検証と残ったモヤモヤ

- 検証: typecheck PASS、npm test 216件/23ファイル PASS、build PASS、health 5/5 PASS、ブラウザ実測、Hayatoゲート（再ゲートは文書修正のみで確定）。
- 未確認（実機・環境依存）: 実機ゲームパッドの各機種/OS、実機CAD70併用、実時間10分超の連続走行とメモリ/描画計測、別地域の主要道路グラフ密度、オフライン未キャッシュ地域、GitHub Pages実配信。10分相当は合成主要道路グリッドのシミュレーションで確認。
- 残課題: フリー走行の標高・坂、ギア変速、フリーのクイックセーブ/履歴保存、目的地/周回指定、タッチ用分岐、実機Pad/CAD70での体感確認。既存のP2設計リファクタ等は引き続き残課題。
- 次の一手: 実機Pad/CAD70でフリー走行の操作感を確認し、違和感があれば巡航rpm・分岐プロンプト距離・折り返し上限を調整する。ギアや標高は要望次第。

<!-- status: complete | agent: kai -->
