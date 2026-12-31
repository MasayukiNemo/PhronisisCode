# log.md — 実行ログ

## 実行記録

| 日時 | 内容 | 結果 |
|------|------|------|
| 2026-12-30 | 起動・handover/profile/rules/flow 読込、git pull | 完了（3a7d8cb） |
| 2026-12-30 | CAD70 実機確認（bleak 3.1.0、CSC 0x1816/0x2A5B） | 成功。ケイデンス 101〜119rpm、約1Hz、flags 0x02（crank のみ） |
| 2026-12-30 | 依頼受領・VZfit 記事確認・前提整理 | 完了 |
| 2026-12-30 | 神々招集（並列）: Hermes（技術調査）、Yuna（B照合）、Gaia（設計）、Artemis（計画）、Hayato（刺突） | 全員完了 |
| 2026-12-30 | Athena 統合（仕様案・質問5問・対立点・スパイク） | 完了 |
| 2026-12-30 | brief.md / plan.md / log.md 作成（仕様叩き台） | 根本さん回答待ち |
| 2026-12-30 | 根本さん回答（5問すべて推奨案）: 疑似3D地図／勾配＋仮想慣性／推定明記で速度・パワー／道具型・遊び優先／リザルトのみ | brief 確定（T0 完了） |
| 2026-12-30 | 参考: poruruba/openworld_citymap（Qiita記事, MIT, fable52-gta6 フォーク）を評価 | 根本さん (a) 選択: MVPは MapLibre 継続、3Dタウンは P3 候補 |
| 2026-12-30 | 骨格実装着手: tasks/261230_vzfit_cycling/app/ に Vite+TS+MapLibre のアプリを作成 | 実装中 |
| 2026-12-30 | 骨格実装: Vite + TypeScript + maplibre-gl 6.23.1、src 11 ファイル + テスト 4 ファイル。npm test 24件 PASS、npm run build PASS | 完了 |
| 2026-12-30 | ブラウザ確認（Chrome 158 / localhost:5173）: OpenFreeMap liberty 3D建物表示、シード読込→ルート描画、地図クリック2点→BRouter CORS成功→描画、デモ走行（↑押下で 90rpm・推定23.7km/h・推定180W）、ゴール→リザルト、モデル説明トグル、終了→設定復帰 | 骨格レベルで動作確認 |
| 2026-12-30 | 修正: maplibre-gl v6 の worker が Vite dev の optimizeDeps で壊れる → `optimizeDeps.exclude: ['maplibre-gl']` で解消 | 解決 |
| 2026-12-30 | 未確認: CAD70 の Web Bluetooth 実機接続（接続・追従・逆回転・OSペアリング・再接続） | 次工程 T1/T7 |
| 2026-12-30 | 根本さん先行共有: Phase 2 でゲームパッド対応のフリーランモード（左スティックで交差点の方向指示、X/Yでギア、Bでブレーキ） | brief/plan の P3/Phase2 に記録。骨格は変更なし |
| 2026-12-30 | デフォルト始点を名古屋市瑞穂区田辺通四丁目17番地付近に変更（国土地理院住所検索: 136.947083, 35.12455）。シードを田辺通四丁目〜熱田神宮 5.18km に差し替え | 実装・ブラウザ確認 |
| 2026-12-30 | ゲームパッド A ボタンをデモペダルとして先行実装（標準配列 button 0、押下中 90rpm、離すと惰性）。設定パネルに接続状態表示 | 実装・確認: テスト28件PASS（sensors.test.ts 4件含む）、build PASS。ブラウザで getGamepads をモックして A 押下→90rpm・推定24.8km/h、離すと減速、設定パネルにパッド名表示を確認 |
| 2026-12-30 | 実機ゲームパッド不動作の原因: 前回検証でページに仕込んだ getGamepads モックが残っていた（リロードで解除）。あわせて診断表示を追加（接続状態・mapping・押下中ボタン番号、非標準配列は face button 0〜3 をペダル扱い） | リロードで解除。設定パネルの「ゲームパッド:」行で実機の認識状態を確認可能に |
| 2026-12-30 | 走行視点をレースゲーム風に変更: pitch 76°、zoom 17.4、注視点 32m 先、maxPitch 85、自機マーカー拡大・ミント色 | ブラウザでスクショ確認（地平線と3D市街が見える低い追従視点） |
| 2026-12-30 | 根本さん「空飛んでるみたい。もっと寄れ」→ 視点を再調整: pitch 71°、zoom 19.6、注視点 10m 先、上パディング 300px（自機を画面下寄りに）。maxPitch 85 維持 | ブラウザで確認: 自機 y≒画面の68%位置、近接建物が大きく、街路レベルの視点に |
| 2026-12-30 | 根本さん指摘3点対応: (1) 駐車場Pアイコンを POI シンボルレイヤー（poi_r20/poi_r7/poi_r1/poi_transit）のフィルタから parking 系クラス除外で削除 (2) 視点をさらに低下: pitch 81°、zoom 19.8、注視点 6m 先、上パディング 200px (3) シード開始直後のUターン: 住所代表点が BRouter スナップで北へ48m→Uターンしていたため、始点を約25m西の 136.9468, 35.1245 に変更しシード再生成（5.00km・獲得標高7m） | ブラウザでP非表示・低い街路視点・Uターンなしを確認 |
| 2026-12-30 | 道路番号シールド「30」等を非表示（shield 系シンボルレイヤー visibility none）。3D建物の半透過は liberty の fill-extrusion-opacity 0.8 が原因→1 に変更。視点調整パネル追加: pitch/zoom/先読み/上余白スライダー＋P1〜P3プリセット（適用/保存、localStorage `vzfit.camPresets.v1`）、既定値に戻す | ブラウザでシールド非表示・建物不透過・スライダー即時反映・プリセット保存とリロード後の復元・リセットを確認 |
| 2026-12-31 | 根本さん要望: pitch 89°まで、zoom 25まで、手前の建物遮蔽対策。maxPitch 89 / maxZoom 25 に拡張、スライダー範囲を pitch 60〜89・zoom 17.5〜25・先読み 0〜40m・上余白 0〜600px に拡大。建物「通常/低い(×0.35)/なし」切替を追加しプリセットに building を保存（旧プリセットは building=1 で読込）。自機マーカーはDOMオーバーレイで常に前面、道は建物を低く/なしで遮蔽回避 | ブラウザで pitch89・zoom22 反映、建物低い（height×0.35）・なし（visibility none）切替、プリセット保存を確認。既存の保存プリセットは復元済み |
| 2026-12-31 | 根本さん指摘: シナリオを各距離6本・計36本に拡張（距離タブ5/10/20/30/40/50km×6本）。tools/generate-scenarios.mjs で経由地つきBRouter生成を自動化し public/scenarios/<km>_<n>.json と src/scenarios.ts を生成。実測5.13-5.47 / 9.50-10.58 / 19.37-21.55 / 27.84-30.38 / 37.46-41.79 / 46.95-50.67km。地図キャッシュ追加: public/sw.js（tiles.openfreemap.org をキャッシュ優先）、src/mapcache.ts（名古屋中心部 bbox z9-14 をCache Storageへ先読み、上限3000/50MB/4並列、状態表示localStorage）。設定パネルに「名古屋の地図をキャッシュ」ボタン | テスト67件PASS・build PASS。ブラウザで距離タブ6×シナリオ6件、5kmシナリオ(5.13km)読込・履歴追加、キャッシュ実行で159タイル/35.0MB・キャッシュ166エントリ（style等含む）・Service Worker active を確認 |
| 2026-12-31 | 残タスク（PC不要）: ble.test.ts（再接続バックオフ/恒久エラー/キャンセル/非表示倍/切断再接続/CSC通知/記憶/切断停止の8件）、KeyboardCadenceSourceテスト（タップ120rpm・クランプ160・長押し90・パッド）、routing（20秒タイムアウト→直線・外部abort伝播）、history（範囲外座標・容量超過で古い順削除・全滅null）を追加し65件PASS。ScreenWakeLock実装（走行中enable・終了/復帰でdisable、visibilitychangeで再取得）。本番ビルドの preview で maplibre worker が404→public/maplibre-gl-worker.mjs を同梱し setWorkerUrl で解決、preview でシナリオ50km読込・コンソールエラー0を確認 | テスト65件PASS・build PASS・preview確認 |
| 2026-12-31 | シナリオルートモード追加: 5/10/20/30/40/50kmの固定コース6本。完全自動では距離が狙えないため経由地つきでBRouter生成し焼き込み（public/scenarios/05..50.json、実測 5.00/10.36/20.10/29.16/38.07/50.80km）。src/scenarios.ts に定義、設定パネルの「シナリオ」から一覧（距離・タイトル・始点→経由地→終点・説明）を開き選択で即読込。RouteSourceにscenario追加、履歴ラベル「シナリオ」 | ブラウザで6件一覧表示、20km読込(20.12km/獲得標高18m/シナリオ表示)、50km読込(50.81km/118m)、走行開始、履歴追加を確認。最終状態: 5kmシナリオをプレビュー表示 |
| 2026-12-31 | 二巡目レビュー（Daedalus・Metis・Hermes・Artemis）で発見したP1回帰を修正: (1) ble.ts: onDisconnected を state==='connected' のみ処理/attach失敗の切断前にdeviceリスナー除去/cancelWaitは接続有無に関係なくリスナー除去/hasRememberedDevice追加/cancel判定簡素化 (2) main.ts: BLEパネル同期を syncBlePanels に集約し backToSetup/finishRide でも同期、走行中の待機表示を updateRideSourceDisplay で即時反映、走行BLEボタンの pair 時は案内表示、pagehideで dispose (3) routing: タイムアウト/中断を本文読取まで有効化（fetchJsonWithTimeout） (4) map: 建物スケールを requested/applied で再適用可能に (5) lookAheadクランプの係数を 512pxタイル基準 78271.543 に修正 (6) 履歴テスト3件追加（範囲外座標除外・容量超過で古い順削除・全滅でnull） (7) README/planの文言・件数整合 | テスト48件PASS・build PASS。ブラウザ再確認: 待機中に走行開始→走行画面が即「再接続待機中」表示、走行中待機から設定へ戻ると待機パネル表示＆停止可、pair必要時の案内、P1既定で自機矢印画面内(top723/h34)、始点=終点エラー、カメラ復帰、模擬BLE接続/切断/再接続/60rpm実測反映、BRouter20秒タイムアウト→直線フォールバック |
| 2026-12-31 | 1巡目レビュー(5神+Athena+Hayato)のバッチ1修正: (1) usingBle固定を廃止し、走行中の入力は常に sensor.connected で判定。走行画面に BLE 操作ボタン（切断/待機停止/再接続）を追加 (2) ble.ts の世代管理を強化（startWaitのtoken先行確保・attach所有権・途中失敗時の切断・リスナー解除・恒久エラー停止・1→5秒バックオフ・非表示タブで倍） (3) routing: 20秒タイムアウト/AbortControllerで旧リクエスト中断、始点=終点(5m未満)はBRouterを呼ばずエラー表示、全候補失敗時は警告、Uターン判定を analyzeStartUturn に一本化、候補の範囲外参照を修正 (4) map: leaveRide/drawRoute で pitch/bearing/padding をリセット、setPadding は変化時のみ、extrusionレイヤIDキャッシュ、建物スケールの保留適用、dragRotate無効化、map errorログ (5) 自機マーカーを viewport 向きにし、高zoom時は注視点をクランプして画面内に表示 (6) csc 逆回転を0rpm化、engine の非有限入力ガード (7) タップ猶予を4.5秒に統一、CAM_LIMITSでスライダー/正規化/READMEを一致 (8) 履歴は fallback を保存せず、容量超過時は古い順に削除して再保存、座標範囲検証 (9) 履歴×ボタンに aria-label、aria-live 等の最小a11y | テスト45件PASS・build PASS。ブラウザ動作テスト: 始点=終点でエラー表示→別終点で復帰、履歴復元、走行→終了でpitch/bearing/padding=0、P1で自機矢印が画面内(700px台)に表示、模擬BLEで待機中に走行開始→途中接続で実測入力へ自動切替（CSC通知60rpm→HUD追従）、走行中BLE切断→デモ入力フォールバック→再接続、を確認。BRouterは外部サーバーが遅く20秒タイムアウト→直線フォールバックを確認（エラー時も固まらない） |
| 2026-12-31 | 根本さん要望: 既定パラメータを P1（88° z24.7 13m 250px 建物通常）にし、起動時はP1を選択。config の走行カメラ既定値とフォールバックプリセットを P1=88/24.7/13/250、P2=85/21.0/13/130、P3=79/20.4/13/130（建物通常）に更新。起動時 cam=presets[0]、P1行ハイライト、スライダー操作でハイライト解除、適用で移動、既定値に戻す=P1 | テスト42件PASS・build PASS。ブラウザで起動時 cam=P1・P1行active、走行時 pitch88/zoom24.7、P2適用でactive移動、リロードでP1へ戻る、保存プリセット不変を確認 |
| 2026-12-31 | 根本さん指摘: CAD70が省電力ですぐ切れる→待機・自動再接続方式に変更。BleCadenceSensor を src/ble.ts に分離。(1) 一度選んだデバイスを記憶（localStorage `vzfit.cad70.v1` + 同一ページ内 BluetoothDevice 保持、getDevices 対応環境はリロード後も復元） (2) 記憶済みなら chooser なしで待機パネルを表示し、約1秒間隔で GATT 接続を再試行。ペダルを回して起きれば自動接続 (3) 走行中の切断も自動再接続待機し、待機中はデモ入力にフォールバック (4) 待機をやめるボタン (5) chooser は services:[CSC] か namePrefix:'CAD70' で絞る | テスト42件PASS・build PASS。模擬BluetoothDeviceで、既知デバイス待機（失敗2回→3回目で接続）、切断→自動再接続（4回目）、待機キャンセルをブラウザ確認。実機CAD70では未確認 |
| 2026-12-31 | 根本さん指摘: (1) CAD70接続ルーチン: スリープ中は広告しない特性に合わせ、接続ボタンでガイド（ペダルを2〜3回回して起こす→デバイスを選ぶ）を表示する2段階に。キャンセルはエラー扱いしない。接続中は走行ヒントに実測rpm/「ペダルを回すとケイデンスが入ります」を表示。切断時はデモ入力へフォールバック (2) 始点/終点の指定モード切替ボタンを追加（既定=終点、始点選択後は自動で終点へ） (3) 始点・終点・ルートの履歴（最大10件、localStorage `vzfit.history.v1`、重複排除、即復元、個別削除・全消去） | テスト42件PASS（history.test.ts 5件含む）、build PASS。ブラウザで始点ボタン→クリックで始点変更→終点クリックで2.12km生成、履歴行の追加・再読込・リロード後の永続化、BLEガイド表示とキャンセルを確認 |
| 2026-12-31 | 根本さん要望: 右側ミニ地図パネル（小さめ/大きめ/なし切替）＋各サイズの幅・高さ・縮尺設定。2つ目の MapLibre インスタンス（非インタラクティブ、シンボル/3D建物非表示）でルート線と現在位置を追従。ride-top に循環切替ボタン、視点パネルに「小さめ/大きめ」別の幅・高さ・縮尺入力、localStorage `vzfit.minimap.v1`。視点パネル表示中はミニ地図を隠す | ブラウザで小 220×160・大 380×280・なし・サイズ変更 260×200/zoom14.5・保存を確認。テスト37件PASS・build PASS |
| 2026-12-31 | 根本さん要望3点: (1) 場面切替のスムース化: カメラを毎フレーム更新・camNow を τ0.22s で補間、走行開始時は pitch40/zoom16 からグライド、建物切替も補間 (2) ボタンのタップでケイデンス再現: ↑/A を一定リズムでタップ→直近5タップ間隔の平均から20〜160rpm、0.6秒以上の長押しは90rpm、停止で約2.3間隔（最大4.5秒）後に0rpm (3) 始点Uターン自動調整: 最初の200mで始点から35m以上離れ25m以内に戻るルートを検出し、戻り地点付近を始点に最大3回再探索。成功時は始点ピン移動＋警告表示 | ユニットテスト37件PASS（hasStartUturn・routeBetween自動調整のモックテスト含む）、build PASS。ブラウザで走行開始グライド（camNow 40/16→81/19.8）、タップ入力（ヒント106rpm・HUD97rpm）、停止で0、長押し90rpm、GSI始点クリックで「約23m移動」自動調整を確認 |

| 2026-12-31 | 根本さん要望「シンプル地図版を残しつつ、切り替えで、ちょいリアルな情景版」: src/scenery.ts に情景用 paint 上書き（地面・公園・水面・建物・道路）、sky（青→霞）、暖色 light、建物色の式（高さ帯×osm_id剰余）を定義。MapView が初回適用前に元 paint/sky/light を記録し、simple へ戻す際に復元（起動時 simple は無変更）。地図表示の切替ボタンを設定パネルと視点パネルに追加（aria-pressed付き）、localStorage `vzfit.mapMode.v1`。情景時のみ #map 背景を霞色に。ミニ地図はシンプル固定 | テスト77件PASS・typecheck・build PASS。ブラウザで simple 既定→情景（空・霞・暖色建物・配色、preview/走行とも）、simple 復元で Liberty 既定値に完全一致、走行中の視点パネル切替でカメラ/ルート/建物スケール維持、リロードで情景復元、新規コンソールエラー0を確認 |
| 2026-12-31 | 情景版の設計レビュー: Yuna（B照合: 方向一致、sky/fog/lightの初期値保存・polish後の元値記録・建物height非上書きを条件）、Hayato（sky/lightもgetSky/getLightで保存、背景はレイヤー色の上書き＋復元、レイヤー欠落ガード）。paint上書きは bridge/tunnel を含めグループ化、元値は getPaintProperty で undefined のプロパティをスキップ、sky/lightは保存値から復元（light未設定時は既定値）に修正 | 反映済み |
| 2026-12-31 | 情景版の実装レビュー（Metis）: 肯定（単一地図の実行時オーバーレイで要件を構造的に満たす）。P1: apply/restore往復の自動テストがない→適用・復元ロジックを src/scenery.ts の SceneryController（SceneryTarget 最小インターフェース）へ切り出し、偽マップで往復復元・未知レイヤー/プロパティskip・warn1回・同モード再適用なし・部分light/sky復元のテストを追加（73→77件）。P2: 部分light/skyは既定値へリセット後に元値再適用、skip時に一度だけ console.warn、bridge_path_pedestrian_casing 追加、重複ヘルパ統合、#map CSS背景の出典コメント、建物式テストを分岐数/閾値/色数検証に強化、MAP_MODE_KEY 文字列断言、HTMLボタンに初期 aria-pressed 追加 | 反映済み・再検証: 77件PASS・build PASS、ブラウザで全60 override適用・欠落0・simple復元一致・scenery復元・新規エラー0 |
| 2026-12-31 | 最終検証: 全60 paint override が現行 Liberty に実在・ブラウザで適用確認（欠落0、scenery警告なし）。typecheck・test 77件・build・preview（エラー0）PASS。`python scripts/code_health_check.py --no-color` 5/5 PASS | 完了（Hayato WARN・帳簿修正済み） |
| 2026-12-31 | 根本さん要望「今どこを走ってるか・大きな交差点のガイド・方位」: src/guidance.ts（ルート形状から40°以上の曲がり角抽出、8m窓でR30カーブ誤検出回避、近接マージ、始点25m/終点20m除外、activeCue=経路s基準250m先読み・通過4m猶予、16方位、距離表記、ゴール通知120m）、src/location.ts（読み込み済み OpenMapTiles の place/transportation_name から最寄り道路名・区+町丁目を算出、重複排除、class優先・距離上限）。MapView.locate を追加し、main.ts で HUDナビ（回転コンパス針＋方位16+角度、道路名、町名）と上部中央ガイドバナー（方向アイコン＋距離＋方向＋曲がった先の道路名、ゴール旗）を1秒/700msスロットで更新。追加APIなし | typecheck PASS・テスト102件PASS（guidance/location 追加）・build PASS。ブラウザ dev/preview で HUD方位とコンパス回転、道路名・町名の追従（下山町二丁目→田辺通四丁目→師長町）、「50m先 左折」→「40m先 左折」→「まもなく 左折」→次ガイド→非表示、直線55mルートで「まもなくゴール/残り55m」、新規エラー0を確認 |
| 2026-12-31 | 走行ガイドの設計レビュー: Yuna（B照合: 方向一致、35°形状閾値だけでは「大きな交差点」と雑音化、道路名なしでも方向は残す・フォールバックを先に）、Hayato（class優先・距離上限、曲がった先が同じ道名なら出さない、経路s基準、連続小角度はマージ、1秒更新、方位は針+角度で足る）。反映: 8m窓・40°閾値・group/merge、タイル未取得は前回値/座標フォールバック、前後15mの道路名比較、更新1秒、曲がった先が取れない場合は方向のみ | 反映済み |
| 2026-12-31 | 走行ガイドの実装レビュー（Metis）: 肯定（純粋ロジックとDOM配線分離、既存経路未変更）。P1: (1) 近接する逆方向の曲がり角が1つに潰れる→GROUP_GAP 4m・MERGE 12m・同符号のみ統合に変更し、階段状の右→左15mで2件保持、同方向8mは1件に統合のテスト追加 (2) 曲がった先道路名の無限リトライ→MapView.locateRoad（transportation_nameのみ）を追加し、同一路名確定/6回上限でネガティブキャッシュ、前後比較を turnOntoRoad 純関数化 (3) 別道路を拾う余地→道路名の最大距離を40m→25mに短縮。P2: 未取得時の1秒再試行・3回連続失敗で道路名なし/座標表示・コンパス針を毎フレーム更新・aria-liveを操縦種別変更時のみの別領域に分離・狭幅メディアクエリ・haversineをroute.tsに一本化・フィーチャ変換をlocation.tsへ移しテスト追加・catchは初回のみwarn | 反映済み（106件PASS・ブラウザ再確認） |
| 2026-12-31 | 根本さん指摘「動作が重すぎる。最適化か解像度か」→ 実測調査: 環境は Intel Iris Xe / 1936×1202 CSS / DPR1.5（canvas 2904×1803）。scenery と simple のFPSは同等（色・空は主因でない）。CPUプロファイルは MapLibre の draw/renderLayer（111層を毎フレーム走査）と WebGL（program 2231ms/6s）が支配的、`getDash` 等の補助レイヤーも負荷。`locate()` がタイル全件走査で1回17〜38ms（1秒ごと）と判明。対策: (1) 走行中のみラベル・トンネル・境界・空港・線路ハッチ・ice/wetland 等57層をカリングし退出で復元 (2) HUD/上部バー/profile/ガイドの backdrop-filter を廃止し不透明背景化 (3) 道路/地名フィーチャをキャッシュし、移動250m以上または未取得時のみ再抽出（locate 0.5〜2msに。当初 sourcedata の頻発で毎秒再構築17〜50msが残っていたため距離ゲートを追加） (4) コンパス針を CSS transform + will-change に変更 (5) 画質 高/標準/軽量（pixelRatio 上限 2/1/0.75、既定=標準）を視点パネルに追加し `vzfit.mapQuality.v1` に保存。`src/quality.ts` とテスト追加 | テスト111件PASS・typecheck・build PASS。ブラウザ: 既定 標準（PR1.0, canvas 1936×1202）で停止時60fps（p95 16.7ms）・走行時45〜60fps（変更前は30fps前後・p95 66〜116ms）、高（PR1.5）は停止時約39fps・走行時34fps前後、軽量（PR0.75）は状況により41〜59fps。走行中57層非表示→退出で3層（シールドのみ）に復元、地名・ガイド・コンパス動作維持、新規コンソールエラー0。追加調査: 標準・情景での走行中に建物表示/非表示で55〜57fps（建物単体が突出した原因ではない）、ゲームパッド未接続環境で getGamepads は0.003ms/回、キーボード入力の走行で60fps安定（4秒計測 avg16.7ms p95 16.8ms、走行中の querySourceFeatures 0回）。距離ゲート追加後は走行60fps安定を再確認。入力は主因ではなさそう（実パッド接続時は未検証） |
| 2026-12-31 | 根本さん要望「設定した地点にタッチして戻ってくるルートはでないようにくふうできないか」: route.ts に trimEndpointLoops を追加。始点から60m以上進んだ後に始点15m以内へ戻る区間（ループ）を検出して切り詰め、終点に30m以上進んだ地点で終点15m以内に一度入り60m超離れて戻る区間も最初の到達までに短縮（残り30m未満の始点戻りと60m未満の終点再訪は対象外）。routing.ts の routeBetween で BRouterルート（Uターン自動調整の前後両方）に適用し、除去距離を警告表示（例: 始点に戻るループ（約1.2km）を除いて表示しています）。履歴には短縮後のルートを保存 | route.test.ts に6件（通常不変・始点ループ・終点ループ・40m離れは非対象・60m未満の終点ループ非対象・60m未満の始点戻り非対象）、routing.test.ts に1件（BRouter応答の始点ループ除去＋警告）を追加し121件PASS、typecheck・build PASS |
| 2026-12-31 | 根本さん「残ってるように見える」＋スクショ（シナリオ05_1を選択中）: 原因はループ除去を `routeBetween`（BRouter実ルート）にしか適用しておらず、焼き込み済みシナリオ（`loadStaticRoute`）には効いていなかったこと。05_1 の矢印3か所は経由地へ行って戻るループ（292m・178m・137m）で、36本中33本に同種のループ（最大25km）があった。対策: (1) `tools/generate-scenarios.mjs` に trimLoops を追加し、各候補のループを除去した短縮ルートで距離・獲得標高を再計算して採用。短縮後に実際に近くを通る経由地だけ viaNames に残し、タイトル・説明も再生成。重複ルートを除外し、経由地オンリーのタイトルでも可 (2) `loadStaticRoute` と `history.entryToRoute` にも安全網として除去を適用 (3) scenarios.test の viaNames 期待を多様性（2個以上・1個・0個あり）に更新 | 生成ツール実行: 全36本を再生成（5/10/20/30km=BRouterで28本、BRouterが403を返したため40/50kmはFOSSGIS OSRM bikeフォールバックで12本。OSRM分は標高0・獲得標高0m）。全36本で行って戻るループ0件、距離4.55〜5.49 / 9.36〜10.77 / 18.03〜21.14 / 27.16〜30.30 / 36.51〜41.54 / 45.12〜51.72km（各目標±15%以内）、viaNamesは 0個11本・1個16本・2個9本。tools/rebuild-scenarios-index.mjs で scenarios.ts を再構築 | typecheck・build PASS、テスト125件PASS。ブラウザで新5km#1「桜山と瑞穂公園・新瑞橋 街あるき」4.98km/獲得標高64mを読込、ループなしのルートを確認 |
| 2026-12-31 | 根本さん追記（矢印付き画像）「この矢印の先のような、タッチして戻る、をなくせないか」: 前回の端点ループ除去を route.ts の `removeTouchAndReturnLoops` に一般化。ルート上の任意の地点から30m以上離れて15m以内の同じ地点へ戻る区間を、最長のものから最大24回まで検出し、2点を短くつなぐ形で除去（始点・終点の戻り、途中の行って戻るスパー、交差点でのブロック迂回が対象）。15m超離れた合流や30m未満の小ループは誤切断防止のため対象外、単一ループのみのルートは1点に潰さないガード付き。routing.ts は除去件数と距離を「行って戻るループ（Nか所・約XXm）を除いて表示しています」と警告 | route.test.ts 9件（通常不変・始点ループ・終点ループ・途中スパー・ブロック迂回・複数ループ・16m離れ非対象・30m未満非対象・単一ループ保持）＋routing.test.ts 1件を追加し124件PASS、typecheck・build PASS |
| 2026-12-31 | 根本さん「DELL Optimizerでウルトラパフォーマンスにした。描画モードはしばらく軽量でよい。安定してフレームがでない。標準30fpsでいいのでフレームレートの安定に取り組んでほしい」: (1) フレームレート設定 30/60fps（既定30、`vzfit.rideFps.v1`）を視点パネルに追加。frame()でrAFを間引いて30fps間隔でカメラ・HUD・ガイドを更新し、実時間は毎rAFで積算してシミュレーション速度を維持 (2) MapView.updateRideでjumpTo後に同期`map.redraw()`（非同期で次vsyncに描画される1フレーム遅れを解消）、Map/ミニマップに`fadeDuration:0` (3) 走行中は基本27層だけ残し約84層を非表示（`RIDE_KEEP_LAYERS` ホワイトリスト方式。退出で復元） (4) 画質の既定を軽量（pixelRatio上限0.75）に変更 (5) ミニマップが主要な引っかかり要因と判明→簡略レイヤー（isRideCulledLayer流用＋建物なし）・pixelRatio1・fadeDuration0・更新0.5秒に軽量化 (6) 地名/道路検索をbbox事前判定・近似距離に最適化（locate 7.4ms→0.47ms/回）。調査: `_render`が1回約10〜17ms、更新と描画が別vsyncで二重にrAFを消費していた。計測: 30fps・軽量・ミニ地図小で10秒、描画29.1fps（中央値32.1ms、p95 49.3ms、外部要因の一時spike 336ms含む）、rAF中央値16.7ms/p95 33.4ms。最適化前は描画p95 75〜97ms・rAF 22〜25fps | テスト114件PASS・typecheck・build PASS。情景の見た目・ガイド・地名・コンパス・ミニ地図動作維持、新規コンソールエラー0 |
| 2026-12-31 | 走行ガイドの最終検証: typecheck・テスト106件・build・preview PASS、dev/preview で新規コンソールエラー0。HUD方位/回転コンパス/道路名/町名、曲がり角ガイドの距離更新・approach強調（20m以内で枠と文字がアクセント色）・通過後の次ガイド・ゴール通知を確認 | 完了（Hayato WARN指摘3点対応済み） |

### 招集記録

- Hermes: 未知の外部 API（Web Bluetooth、公開ルーティング、地図タイル、ストリートビュー）の事実確認が必要
- Yuna: トライアングル必須。B 照合（2026-12-30 初回、2026-12-31 情景版切替の設計照合）
- Gaia: 走行画面・ルーティング・モデルに複数案があり設計が必要
- Artemis: 仕様策定手順と MVP タスク分解が必要（2026-12-31 シナリオ拡張では不招集）
- Hayato: トライアングル必須。刺突＋最終手続き検証（2026-12-31 情景版は設計刺突と最終ゲートWARN）
- Athena: 5体の出力統合が必要
- Metis: 初回仕様策定時は不招集（実装対象がない）。2026-12-31 情景版切替の実装レビューで招集
- 2026-12-31 走行画面の軽量化: Hayato（最終ゲートWARN→指摘2点対応済み）。Metis不招集（性能修正・CPUプロファイル/実測で原因特定済み、6神は不要）
- 2026-12-31 走行ガイド: Yuna（設計B照合）・Hayato（設計刺突）。6神は不招集（既存タイル/APIの確認はKaiが実行時検証済み、単一方式で明確、実装はguidance/locationの2モジュール＋main/map配線）。Metis は実装レビューで招集
- 2026-12-31 情景版切替: Hermes は既存の MapLibre 仕様を node_modules の d.ts と実行時確認で済ませ不招集、Gaia/Artemis/Athena は単一方式で明確なため不招集

### 技術疎通メモ（Hermes）

- Web Bluetooth: Chrome/Edge on Windows 既定有効。HTTPS または localhost 必須。requestDevice はユーザージェスチャー必須。getDevices()/watchAdvertisements() は既定無効の報告。非表示タブはタイマー制限・切断報告あり
- BRouter `https://brouter.de/brouter`、FOSSGIS OSRM `routing.openstreetmap.de/routed-bike`、Valhalla `valhalla1.openstreetmap.de` は CORS * で HTTP 200 確認（2026-12-30）
- OpenFreeMap キー不要。Google Dynamic Street View は API キー＋課金必須（5,000 パノラマ/月無料、超過 $14/1,000）

## 自己検証（80%とは brief.md 成功基準の必須項目に対するテスト/手動確認の通過率）

- 必須項目数: 6 / 通過数: 5 / 通過率: 83%（未確認は必須1の CAD70 実機のみ）。追加要望「シンプル／情景の切替」「走行ガイド（現在地・方位・交差点）」「走行画面の軽量化」「フレームレート安定化（30fps）」「タッチして戻るループ除去」は確認済み → 全11項目中10通過（91%）
- 検証方法:
  - 成功基準1（CAD70 BLE ±5rpm・2.5秒0rpm・再接続・逆回転記録）: 未確認。接続UI・CSCパーサ・ユニットテスト（csc.test.ts・ble.test.ts）は実装済み。実機確認待ち
  - 成功基準2（始点終点→ルート10秒以内・フォールバック）: BRouter 生成・描画・20秒タイムアウト→直線フォールバックをブラウザ確認済み。シナリオ36本は焼き込み読込
  - 成功基準3（漕ぐと進む・止まる・60rpm 20〜28km/h・ゴールでリザルト）: model.test.ts（60rpm≒25.9km/h、5%登り100rpm≒14.4km/h）、engine.test.ts（加速・惰性停止・ゴール）、ブラウザでデモ走行 90rpm→23.7km/h→ゴール→リザルト確認
  - 成功基準4（HUD・推定バッジ・モデル説明パネル）: ブラウザで HUD 数値更新・推定バッジ・モデル説明トグル確認
  - 成功基準5（APIキー・課金・バックエンドなし・localhost動作・デモ退避）: ブラウザで localhost / 本番preview 動作確認。未接続時はデモ走行に退避
  - 成功基準6（シード→開始 3操作以内）: シナリオ選択→このコースを走る の2操作で開始確認
  - 追加要件（シンプル／情景の切替）: scenery.test.ts 10件（表示モード保存・上書き定義・SceneryControllerの適用/復元/未知レイヤーskip/部分light・sky復元）、scenery.ts の全60 override を Liberty 実レイヤ/プロパティと照合（欠落0、ブラウザでも全件適用を確認）。ブラウザで既定 simple 無変更、設定/視点パネルで情景適用、simple 復元で Liberty 既定値に完全一致、走行中切替でカメラ(pitch88/zoom24.7/center/bearing)・ルート・建物height式を維持、リロードで情景復元、preview でもエラー0を確認
  - 追加要件2（走行ガイド）: guidance.test.ts・location.test.ts 計29件（曲がり角抽出: 直進0・右/左/急/斜め・ゆるい曲がり/R30曲線除外・始点終点除外・階段状の逆方向2件保持・同方向8m統合、activeCue、16方位、距離表記、turnOntoRoad、線分距離、最寄り道路名と除外class/25m上限、区+町丁目の合成・class優先・重複排除・範囲外、フィーチャ抽出）。ブラウザで方位「北北西343°」＋コンパス針回転、道路名「関田名古屋線」、町名追従、ガイド「50m先 左折」→「30m先 左折」→「まもなく 左折」（approachクラスで枠・文字をアクセント強調）→次ガイド→非表示、ゴール「まもなくゴール/残り55m」を確認。dev/preview とも新規エラー0
  - 追加要件3（走行画面の軽量化）: quality.test.ts 5件（画質設定の保存・pixelRatio上限・isRideCulledLayer）。ブラウザで走行中57層カリング・退出時復元、backdrop-filter なし（computed style none）、locate 約0.5〜2ms/回（キャッシュ後）、標準で停止時60fps・走行時45〜60fps、高/軽量の切替と保存を確認。本番previewでも標準 canvas 1936×1202・ガイド/地名動作・新規エラー0。CPUプロファイルで MapLibre 描画（draw/renderLayer/WebGL）が主因と確認
  - 追加要件4（フレームレート安定化）: quality.test.ts 7件（既定軽量、フレームレート30/60保存・不正値は30・storage例外、ホワイトリストのレイヤーカリング、匿名レイヤーは保持）。計測端末: Dell Latitude 7320 / i7-1185G7 / Intel Iris Xe。WMI Win32_Processor は MaxClockSpeed=1805（定格3.0GHz）、負荷時 CurrentClockSpeed=1805（WMIのCurrentClockSpeedは更新が粗いため参考値。性能カウンタでの精密再測は未実施）。ブラウザで30fps・軽量・ミニ地図小の10秒走行: 描画29.1fps（中央値32.1ms、p95 49.3ms、単発spike 336msを含む）、rAF中央値16.7ms/p95 33.4ms、描画回数=updateRide回数（fadeDuration0で余分な再描画なし）、locate 0.47ms/回。ミニ地図を0.5秒更新・簡略化することで描画p95が75〜97ms→49msに改善。申し送り: 50Hzなど60の約数でないリフレッシュではrAF2回分=40ms間隔（25fps）になる、開始時グライドも同じ30fps間引きを通る、p95は1.5フレーム分の遅れを含み外部spikeの原因は未特定
  - 追加要件5（タッチして戻るループ除去）: route.test.ts 9件（通常ルート不変、始点戻りループ、終点到達後の戻り区間、途中の行って戻るスパー、ブロック迂回、複数ループ、16m離れは非対象、30m未満の小ループは非対象、単一ループのルートを1点に潰さない）、routing.test.ts 2件（BRouter応答の始点ループを除去し警告に「行って戻るループ」を含む／loadStaticRouteのシナリオ読込でもループを除去）。シナリオ36本は生成ツールで再生成し全ルートのループ0件・距離は目標±15%以内・viaNamesは短縮後に実際に通る経由地のみ。typecheck・build PASS
  - 自動テスト: 125件 PASS（14ファイル）、typecheck PASS、build PASS、code_health_check 5/5 PASS
  - 未完: CAD70 実機での通し検証（T1/T7）

## Hayatoゲート結果（4点バイナリ判定）

- [x] 1. 仕様逸脱（必須がコードで満たされているか）: PASS（追加要望は各時点のゲートで確認。CAD70実機のみ未確認として明示）
- [x] 2. バグ・セキュリティ致命傷（クラッシュ/XSS/SQLi等）: PASS（BLOCKなし）
- [x] 3. 手続き違反（必須ファイル欠落/招集記録なし）: PASS
- [x] 4. 軌跡の品質（brief軌跡表の4列が非空であること）: PASS（重複行なし・完了チェック済み）
- Hayatoコメント:
  - 仕様段階の刺突7点を受領（推定表記必須、惰性、Web Bluetooth 沼、Street View コスト、VR とのズレ、スコープ膨張、逆回転）。反映済み
  - 骨格中間チェック（2026-12-30）: 実機BLE未確認は「1項目未達」ではなく土台。デモは検証の代役ではない。テスト24件PASSにBLE接続コードパスは含まれない（CSCパース・計算の純粋関数のみ）。次にCAD70実機で「CSC通知→回転数→速度追従→逆回転→再接続」をログ付きで通せ。それまで完了宣言しない
- 二巡目後チェック（2026-12-31）: 1.宣言と実体=一致（usingBle全削除・sensor.connected直読み、タイムアウト20s+Abort、5m拒否、TAP_TIMEOUT_MAX_MS=4500、CAM_LIMITS一本化、attach失敗リスナー解除/onDisconnectedガード、テスト48件PASS・tsc/build PASS、commit 5a3438b/f85d16fとdiff一致）。2.致命傷なし。ただし最大の穴は ble.ts（約185行修正）の自動テストが0件で模擬BLE手動1回が唯一の根拠。3.手続き=1巡目→修正→ブラウザ実測→2巡目→回帰修正の順が追跡可能。4.完了宣言=無条件完了は不可、「ソフトウェア完了・実機検証待ち」の条件付き完了まで
- 判定: WARN（コード品質はPASS相当、残る判定条件は実機CAD70＋ゲームパッド＋ble.ts自動テスト）
- 2026-12-31 情景版切替の最終ゲート: WARN（BLOCKなし）。1.仕様逸脱=PASS（既定simple不変・両パネル切替・localStorage・走行中非破壊・元paint/sky/light復元・ミニ地図simple固定・テスト77件）。2.致命傷=PASS。3.手続き=PASS（ただし自己検証欄が旧状態）。4.軌跡=WARN（briefの情景行が2行重複、自己検証欄が旧状態）。指摘対応: briefの重複行を1行に統合し、自己検証を追加要件込みで更新。あわせてMetisレビューのP1/P2（SceneryController切出し＋往復テスト、部分light/sky復元、skip警告、aria-pressed、式テスト強化）を反映し、77件PASS・ブラウザ再検証済み
- 2026-12-31 走行画面の軽量化の最終ゲート: WARN（BLOCKなし）。1.仕様逸脱=WARN（軽微）: briefの「走行終了で復元」は実際は設定画面へ戻る(leaveRide)時のみで、result画面では57層非表示のまま → briefを「設定画面へ戻ると復元」に統一。2.致命傷=PASS。3.手続き=PASS。4.軌跡=WARN: 「Hayatoゲート結果」の未判定（実装前）チェックが残置 → 最新結果（PASS）に更新。性能修正のためMetisは不招集（CPUプロファイルと実測で原因特定・検証済み）
- 2026-12-31 走行ガイドの最終ゲート: WARN（BLOCKなし）。指摘3点: (1) brief成功基準の「接近で強調」が未実装 → 20m以内で `.ride-guide.approach`（枠・文字をアクセント強調）を追加しブラウザで確認 (2) brief判断表の閾値35°と実装40°の不一致 → 40°に統一 (3) 情景版の完了チェックが[ ]に戻っていた → [x]に復元。その後MetisレビューP1/P2（階段交差点の2件保持、locateRoad・リトライ上限・ネガティブキャッシュ、道路名25m、コンパス毎フレーム、aria-live分離、狭幅対応、haversine一本化、抽出テスト）を反映し106件PASS・ブラウザ再確認済み

- 2026-12-31 フレームレート安定化の最終ゲート: WARN（BLOCKなし・完了可）。仕様逸脱/致命傷/手続き=PASS、113件の再実行も確認。軌跡=WARN（申し送り）: 計測環境のクロック表現をWin32_Processor MaxClockSpeed=1805と負荷時CurrentClockSpeed=1805（WMI参考値、定格3.0GHz。性能カウンタでの精密再測は未実施）に修正、briefの「30fps固定」を「既定30fps」に修正、匿名レイヤー保持のテスト追加、50Hzなど非60分割リフレッシュでは40ms（25fps）になる点・開始グライドも同じ間引きを通る点・p95 49msは1.5フレーム分の遅れを含み外部spike原因未特定を申し送りとして記録

## エスカレーション

- status: skeleton_built（骨格実装・デモ確認済み。次工程: CAD70実機での Web Bluetooth 検証 T1/T7）
- 根本さんへの相談事項: 実機検証のため CAD70 を起こしてブラウザの「CAD70を接続」から選択する作業が必要
