# VZfitアプリ全体コードレビュー（6神統合）

- 実施日: 2026-12-31
- 対象: `tasks/261230_vzfit_cycling/app` 配下のソース・画面・ツール・テスト・ドキュメント
- ベースライン: `npm run typecheck` PASS、`npm test` 179件 / 20ファイル PASS（Kaiおよび各神が実行）
- レビュー体制: Gaia / Hermes / Daedalus / Metis / Artemis / Athena を読み取り専用で並列招集。Kaiが重要指摘をコード・MapLibre実装・依存enginesで裏取りして統合した。

## 総評

- P0（クラッシュ・データ損失・セキュリティの致命傷）は6神とも該当なし。P1-1 のクラッシュは「低速回線かつ地図スタイル読込前に走行開始」という条件付きで、保存データ自体は localStorage に残る（恒久的なデータ損失ではない）ため P1 とした。
- 純粋ロジック（model / path / routing / transit / quicksave / minimap_model 等）の分離とテストは強い。一方で、main.ts（約1,900行・モジュール状態40超）と MapView / MiniMap / BLE の結線部分に不具合と設計負債が集中している。
- 今回のレビューで、実害が明確な P1 が 10件、品質・性能・テスト・ドキュメントの P2 が多数見つかった。P1のうち、地図スタイル読込前の走行開始クラッシュ、ブリッジ待機中のデモ入力封鎖、Wake Lock再取得漏れ、Mac手順書のNode要件不一致はコードと外部仕様・依存宣言で裏取り済み。
- 実装の証拠は強いが、自動テストは純粋層に偏っており、main.ts / MapView / MiniMap / WakeLock / SW / シナリオJSON実データは自動テストの外にある。「ソフトウェア本体は良好、結線と検証範囲に要修正」という評価。

## 6神の観点と主な寄与

| 神 | 観点 | 主な寄与 |
|---|---|---|
| Gaia | アーキテクチャ・状態設計 | main.tsの状態集中、MapView/MiniMap重複、Liberty ID契約の散在、カメラスキーマ二重定義、クイックロード二重初期化、transit毎秒再構築 |
| Hermes | 外部I/O・実行環境 | Wake Lock再取得漏れ、Node要件不一致（vitest 5 engines）、ルーティング総時間、PythonブリッジのCSC wheelフラグ、SW/cache設計、workerバージョン固定ずれ、CORS/プライバシー |
| Daedalus | 正しさ・バグ・性能 | スタイル未ロード時enterRideクラッシュ、ブリッジsensor:falseでデモ不能、sensorsのhold解放バグ、transit再入残留、history検証不足、ループ除去・30k点の性能、経路応答検証 |
| Metis | 品質・UX・アクセシビリティ・文書 | 推定モデルパネルとミニ地図の重なり/復帰漏れ、狭幅レイアウト、↑キーの入力奪取、ミニ地図設定の伝達不足、シナリオ説明「6コース」、MAC_SETUP 174件、文言・a11y・重複 |
| Artemis | 要件・テスト網羅 | 要件別充足マトリクス、main.ts自動テストゼロ、シナリオJSON54本未検証、テスト件数・ドキュメントの古い数値、推奨テスト計画 |
| Athena | 統合フロー | E2Eジャーニー検証、スタイル読込前のクイック読込で復元消失、ブリッジ待機中のデモ封鎖、btnInfoでミニ地図戻らず、ルーティング最悪時間、ascent引継ぎ、修正順位 |

## P0

なし。

## P1（優先修正候補）

### P1-1 地図スタイル読込前に走行開始すると `enterRide` が落ち、クイック読込の復元も失われる

- 出所: Daedalus P1-1 / Athena P1-1 / Gaia P2-19
- 該当: `src/map.ts:497-501`（`setRideLayerCulling` が `this.map.getStyle().layers` を直接参照）、`src/map.ts:623-646`（`enterRide` は `styleReady` に関係なく呼ぶ）、`src/map.ts:157-174`（loadハンドラはカリングを再適用しない）、`src/map.ts:584-604`（`clearRoute` が `pendingRoute` を消さない）
- 根拠（Kai確認済み）: 使用中の MapLibre 6.23.1 は `Style.serialize()` が `_loaded` 前は `undefined` を返す（`node_modules/maplibre-gl/src/style/style.ts:1573-1578`、`Map.getStyle()` は `this.style.serialize()` を返す）。低速回線でリロード直後にシナリオ/履歴/クイック読込から走行開始すると、`screen='ride'` に切り替えた後の `enterRide` で TypeError になり、wakeLock・minimap・profile・案内板・HUD・カメラ初期化が飛ぶ。クイック読込では `engine.restore()` に到達せず保存位置・時間が失われる。さらに `clearRoute` が `pendingRoute` を消さないため、ロード前にクリアしてもロード後に旧ルートが描画され得る。
- 分類根拠: 低速回線かつスタイル読込前に走行開始した場合に限る条件付きクラッシュで、保存データは localStorage に残るため P0 ではなく P1。
- 修正案: `setRideLayerCulling` の先頭で `styleReady` を確認し、要求フラグ（例 `rideCullingWanted`）を保持して load 時に `polishStyle()` 後に再適用する。`enterRide` は未ロードでも例外を出さず、load 時にルート・ライダー・transit・カリングを同期する。`clearRoute` で `pendingRoute = null`。回帰テスト（MapLibreモックで load 前 enterRide / clearRoute）を追加。

### P1-2 ブリッジ起動中かつ CAD70 未接続（`sensor:false`）のとき、デモ入力（↑/A）が効かず「接続中」と誤表示される

- 出所: Artemis P1-2 / Athena P1-2 / Daedalus P1-12
- 該当: `src/ble.ts:80-82`（`connected` は `state === 'connected'`）、`src/ble.ts:123-143`（`sensorOk` に関係なく `bridgeActive=true`・`setState('connected')`）、`src/ble.ts:422-424`（`read()` は `bridgeActive` なら常に `bridgeRpm`）、`src/main.ts:1510`（`sensor.connected` が真なら `demoSource` を読まない）、`src/main.ts:1599`（接続ボタン無効化）、`README.md:33`（待機中はデモ入力へフォールバックと記載）
- 根拠（Kai確認済み）: ブリッジは起動直後 `{"ok": true, "sensor": false, "rpm": 0.0}` を返す。この状態でも `sensor.connected === true` になり、`frame()` は常に `sensor.read() === 0` を使うため、CAD70 を起こさない限りデモ走行できない。README の「待機中・切断中はデモ入力にフォールバック」と矛盾し、Mac推奨フローで顕著。
- 修正案: ブリッジの `sensorOk` を保持し、`connected`／`read()`／UI表示を「Web Bluetooth接続あり、またはブリッジかつsensor:true」に統一する。`sensor:false` の間は待機状態としてデモ入力を許可し、走行ソース表示は「ローカルブリッジ待機中」、設定ボタンはWeb Bluetooth接続または再検出を許可する。`ble.test` に sensor:false→true→false、ブリッジ停止→2秒再試行、dispose、Web Bluetooth併用を追加。

### P1-3 推定モデルパネルとミニ地図が同じ位置で重なり、`btnInfo` で視点パネルを閉じるとミニ地図が戻らない

- 出所: Metis P1-1 / Athena P2-1 / Daedalus P2-8
- 該当: `src/main.ts:763-769`（`syncMiniVisibility` は `camPanel` の hidden しか見ない）、`src/main.ts:1716-1719`（`btnInfo` は `modelInfo` をトグルし `camPanel` を隠すだけで `syncMiniVisibility()` を呼ばない）、`src/style.css:696-704`（`.model-info` は top 68 / right 16 / 幅最大440px）、ミニ地図も top 68 / right 16
- 根拠（Kai確認済み）: 視点パネルを開く→ミニ地図が隠れる→推定モデルを押す（視点パネルは閉じる）→推定モデルを閉じても、`camPanel` も `modelInfo` も閉じているのにミニ地図が隠れたまま。推定モデルだけ開くとミニ地図と物理的に重なり、ミニ地図のボタンも押せない。
- 修正案: `syncMiniVisibility` の条件に `!els.modelInfo.classList.contains('hidden')` を追加し、`btnInfo` ハンドラでも `syncMiniVisibility()` を呼ぶ。モデルパネルとミニ地図の配置も重ならないよう調整（例: model-info を左寄せ/下寄せ、またはミニ地図を隠す）。

### P1-4 狭幅で `ride-top` が HUD に重なり、1000px 以下では案内バナーが HUD 下部を覆う

- 出所: Metis P1-2（CSSからの概算・ブラウザ実測は未実施）
- 該当: `src/style.css:446-452`（`.hud`）、`src/style.css:599-617` と `670-676`（`.ride-guide` と `@media (max-width:1000px)` の top 212px）、`src/style.css:678-694`（`.ride-top` の右固定・flex-wrap）
- 根拠: `.ride-top` のボタン群は約600px幅、HUDは左約280〜300pxを占めるため約920〜950px未満で重なる。`ride-top` は右固定のままなので後ろ（DOM順）の不透明パネルがHUD右側を覆い、折り返し時はさらに左へ伸びる。`ride-guide` は1000px以下で top 212px に移るが、HUD実高は約245px前後のため下部（方位・道路名・町名）を約50px隠す。760px以下ではミニ地図 top 110px のみ逃がしており、ride-topの折返し帯では追いつかない。
- 修正案: 上部をグリッドまたは段階的メディアクエリでHUD / ride-top / guide / minimapの占有領域を分離（例: ≤1100pxでguideをtop 280px前後、ride-topは`left: 320px`またはHUD下段へ、狭幅はride-topを1段固定）。900px・760px・700px高さでブラウザ実測し、重なりと操作不能がないことを確認。

### P1-5 ライド中は ↑ キーがグローバルに preventDefault され、視点パネルのスライダー等を ↑ で操作できない

- 出所: Metis P1-3 / Daedalus P2-2
- 該当: `src/sensors.ts:77-89`（`KeyboardCadenceSource.onKeyDown/onKeyUp` が `e.target` を見ずに ArrowUp を preventDefault）、`src/main.ts:1111`（ライド開始時に生成）、`index.html:197-220`（視点パネルのrange入力）
- 根拠（Kai確認済み）: 走行中に視点スライダーや数値入力へフォーカスして ↑ を押すと、本来の値変更がキャンセルされデモのタップとして扱われる。キーボード操作・アクセシビリティ上の実害。
- 修正案: `onKeyDown/onKeyUp` で `e.target` が `input` / `textarea` / `select` / `[contenteditable]` の場合は無視する（`closest` 判定）。sensors.tsのDOM非依存を保つなら「ArrowUpを奪ってよいか」を外部コールバックで渡す。テスト追加。

### P1-6 Screen Wake Lock がタブ復帰後に再取得されず、enable/disable レースでも解放漏れし得る

- 出所: Hermes P1-1 / Athena P2-3 / Daedalus P2-1
- 該当: `src/wakelock.ts:15-17`（visibilitychange で acquire を呼ぶだけ）、`src/wakelock.ts:23-47`（`release` イベント未購読、`acquire()` は `this.sentinel` が非nullなら即return、await 中の disable 考慮なし）
- 根拠（Kai確認済み）: ページが hidden になるとブラウザが sentinel を自動 release するが、`this.sentinel` が残るため可視復帰時の `acquire()` が early return し続ける。実質、一度別タブへ行くと走行中の消灯防止が効かない。`enable()` の request 解決前に `disable()` が走ると、後から解決した sentinel が解放されず残るレースもある。
- 修正案: sentinel の `release` イベントで同一参照なら `this.sentinel=null` にする。`acquire()` は await 後に `active` と世代トークンを再確認し、不要なら即 release。`disable()` は先にローカル退避して null 化してから解放。`ScreenWakeLock` の単体テスト（release発火後の再要求、disableレース）を追加。

### P1-7 Mac手順書のNode要件が依存と食い違い、`package.json` に engines がない

- 出所: Hermes P1-2 / Artemis P1-8
- 該当: `app/MAC_SETUP.md:9,123`（`^20.19.0` または `>=22.12.0`）、`app/package.json`（enginesなし）
- 根拠（Kai確認済み）: Vite 8.4.6 の engines は `^20.19.0 || >=22.12.0` だが、vitest 5.1.2 の engines は `^22.12.0 || ^24.0.0 || >=26.0.0`。手順書どおり Node 20.19 を入れると `npm test` が非対応Nodeで失敗する可能性が高い（実測環境 Node 24.17.0 は PASS）。
- 修正案: MAC_SETUP を `Node.js ^22.12.0 または ^24.0.0（24 LTS推奨、>=26も可）` に訂正し、`package.json` に `engines.node` を追加。`npm install` 時に事前警告できるようにする。

### P1-8 ルーティングの総所要時間に上限がなく、成功基準「10秒以内」と最悪30〜120秒超が乖離

- 出所: Artemis P1-1 / Hermes P1-3 / Athena P2-2 / Daedalus P2-11 / Gaia P2-10
- 該当: `src/routing.ts:16`（各リクエスト10秒）、`src/routing.ts:293-318`（Valhalla→BRouter→OSRMの直列3段）、`src/routing.ts:101-138`（heightは2000点ごとに逐次10秒）、`src/routing.ts:367-400,437-455`（Uターン時に候補最大3件×チェーン再実行）、`src/routing.test.ts:277`（30秒で直線フォールバックを固定）
- 根拠（Kai確認済み）: 3サーバー全滅で1試行30秒、Uターン再探索込みで最大4試行≈120秒。プレビューは「ルート生成中...」のまま待たされ、中断は別地点クリック/クリア頼み。`brief.md` 成功基準2は「10秒以内」となっており、テストが30秒を正として固定しているため仕様判断が曖昧なまま。
- 修正案: `routeBetween` 全体のデッドライン（例: 20〜30秒）を決めて予算配分する（`AbortSignal.timeout` 併用、超過時は取得済み最良結果または直線フォールバック）。Uターン再探索は候補上限を1〜2に絞るか、初回成功ルーターのみ再利用。heightは並列化または部分成功採用。UIに中止ボタンも検討。成功基準の文言（主API成功時10秒、フォールバック時最大N秒）を実態に合わせ、総時間を検証するテストを追加。

### P1-9 シナリオ再生成ツールが `roundTrip` を落とす／実JSON54本の整合を守る自動テストがない／画面説明が「6コース」のまま

- 出所: Gaia P2-15 / Artemis P0-2 / Metis P1-5 / Athena P2-6
- 該当: `tools/rebuild-scenarios-index.mjs:7-33`（`roundTrip` を出力しない、`ScenarioDef` にも型なし。実行すると18本の `roundTrip` が消え `scenarios.test` が落ちる）、`src/scenarios.test.ts`（`scenarios.ts` のメタデータのみ検証）、`index.html:72`（「その距離の6コースから」）
- 根拠（Kai確認済み）: 実データ54本は現在整合している（Artemis/Daedalusが読み取り検証: 件数、title/km/start/end/viaNames/roundTrip、距離±15%、roundTrip端点・非roundTrip端点、elevation）。しかしJSON本体を読むテストがなく、ツール実行や手編集で壊れても検出できない。画面文言は9本（片道6＋往復3）と矛盾。
- 修正案: `rebuild-scenarios-index.mjs` に `roundTrip` 出力と型を追加。`scenarios.test` に `fs` で `public/scenarios/*.json` を読む整合テスト（54本存在、メタデータ一致、距離再計算±1%以内、roundTrip閉路/片道非閉路、elevation/ascent）と実JSONに対する `loadStaticRoute` テスト（単一Feature形式、ループ保持/除去）を追加。`index.html:72` を現行仕様に更新。

### P1-10 重要パスの自動テスト不在（main.ts / MapView / MiniMap / WakeLock / SW / ブリッジ状態遷移）

- 出所: Artemis P0-1, P1-3〜P1-8 / Daedalus P2-14 / Metis P2-9
- 該当: `src/main.ts`（全約1,900行、テストからのimportなし）、`src/map.ts`、`src/minimap.ts`、`src/wakelock.ts`、`public/sw.js`、`src/mapcache.ts`（tile数1件のみ）、`tools/cad70_bridge.py`、`tools/generate-scenarios.mjs`。テストは純粋層のみで、DOM配線・rAFループ・HUD5Hz・クイックロード復元順序・transit増分更新・minimap制御・abort競合はブラウザ手動のみ。
- 根拠: 179件/20ファイルはPASSしているが、今回のP1の多く（スタイル未ロード時enterRide、ブリッジsensor:false、btnInfo復帰漏れ、WakeLock、↑キー入力、シナリオJSON）はテストで検出できない。計画/READMEにも「main.ts DOM配線とミニ地図はブラウザ検証のみ」と明記されている。
- 修正案（優先順）:
  1. main.tsの純粋部分（frame固定ステップ、HUD整形、クイックロード状態遷移、ミニ設定正規化、カメラ計算）を関数/小さなコントローラへ切り出す
  2. MapView / MiniMap / WakeLock を最小インターフェース注入（SceneryTarget方式）にしてモックテスト
  3. シナリオJSON整合テスト（P1-9）、MapLibreモックでenterRide/load前・clearRoute・transit再入・updateRide skip・minimap fit/offset/progress
  4. BLEブリッジ状態遷移・sensors入力フォーカス/hold解放・routing 2チャンク以上/body timeout/abort reason・SW/mapcache・history境界のテストを追加

## P2（品質・性能・保守性・ドキュメント）

### アーキテクチャ・重複・状態管理

| ID | 指摘 | 根拠 | 修正案 |
|---|---|---|---|
| P2-1 | main.tsに状態40超・責務集中、リセット処理が3関数に分散（`lastMiniAt`のリセット漏れ等）、`camPanel`開閉をDOMクラスで判定 | Gaia P1-1 / Gaia P2-6 / Metis P2-2 | nav状態を1オブジェクト+resetに集約、`camPanelOpen`を明示フラグ化。中期的に RideSession / SetupController / HudBinder へ分割 |
| P2-2 | MapViewとMiniMapの重複（basemapオプション、routeLine、rider SVG、駅レイヤ、bounds計算、isAbortError等） | Gaia P1-2 / Metis P2-1 | `map_common.ts`に共通オプション・ルートFeature・矢印生成・transitレイヤspecを集約。`isAbortError`はroutingからexport |
| P2-3 | LibertyのソースID・レイヤID・タイルテンプレートが複数ファイルに散在し、`mapcache.ts`はstyleUrlも独自定義 | Gaia P1-3 / Hermes P2-6 | `map_style_contract.ts`にID・URLを集約しload時に必須レイヤ存在を警告。mapcacheはMAP.styleUrlを参照 |
| P2-4 | カメラ既定値・`normalizeBuilding`・activePreset上限3が main.ts と quicksave.ts で二重定義。quickSave未知バージョンは無言破棄、presets/minimap/quickSaveで移行方針が不統一 | Gaia P1-4 | `settings_schema.ts`にカメラ/プリセット/ミニ設定の正規化を集約。quickSaveはversion switchと不明版のUI通知 |
| P2-5 | クイック読込が`startRide()`を呼んで二重初期化（s=0でHUD/transit/minimap更新→restore→再度更新）。presets配列は保存されず、`btnCamReset`で`activePreset=0`にしても`presets[0]`は更新しないため表示と実値がずれる | Gaia P1-5 | `startRide(restore?)`で復元時は初回更新を1回に。プリセットは「camとpresets[i]が一致するときだけactive」またはquickSaveにpresets保存。resetはpresets[0]を上書きするかactivePreset=null |
| P2-6 | 永続化キーが8ファイルに散在（`vzfit-map-v1`はsw.jsとmapcache.tsで重複）、破損/未知版は無言で初期値・「保存なし」になりユーザーに理由が伝わらない | Gaia P2-3, P2-4 | `storage_keys.ts`にキー・版を集約。readStoredJsonヘルパーとcorrupt/unsupportedの短い注記 |
| P2-7 | MapViewが描画以外にtransit蓄積・投影・地名フィーチャキャッシュを所有し単体テスト不能。`setTransitStops`は毎秒GeoJSONを先に生成してから同一判定 | Gaia P1-6, P2-1 / Daedalus P2-7 | `TransitRideCache`等の注入可能なキャッシュクラスへ分離。署名を先に比較し同一ならGeoJSON生成をスキップ。ミニ地図非表示時は保留 |
| P2-8 | ミニ地図は一度生成すると`hide()`のみで破棄せず、`mode:none`やsetupでもWebGL/タイルを保持。`syncMiniVisibility`のたびに`setRoute`で全点bounds/GeoJSON再構築 | Gaia P2-5, P2-6 | 長時間非表示で`map.remove()`して遅延再生成。`setRoute`は同一参照ならskip。`minimap.setTransitStops`の型は`TransitStop[]`で足りる |
| P2-9 | rAFループがsetup/resultでも常時稼働し、200msごとにGamepad APIを叩く | Gaia P2-16 | resultではupdatePadStatus停止、setupは軽量タイマーまたはride時のみrAF |
| P2-10 | テストヘルパ（fakeStorage等）が4ファイルに重複、`minimap.ts`のdesiredCamera等は純粋に出せる | Metis P2-9 | 共通テストヘルパと`minimap_model.ts`への純粋関数移動 |

### 正しさ・エッジケース・性能

| ID | 指摘 | 根拠 | 修正案 |
|---|---|---|---|
| P2-11 | ミニ地図の`setRoute`が前回走行の`progressS`を0に戻さず、初回progress描画に旧値が使われ得る | Daedalus P2-7 | `setRoute`で`progressS=0`にしてから`drawProgress(true)` |
| P2-12 | デモ入力: タップ後の短い長押しを離すと、古い`tapIntervals`/`lastTapAt`から約0.6秒高rpmが残る | Daedalus P2-3 | hold遷移時に`tapIntervals=[]`・`lastTapAt=0`、またはhold解除時にクリア。回帰テスト |
| P2-13 | 道路名だけ先に取れて町名が未取得だと`lastLocMissing`がfalseのまま停止中に再取得されない | Daedalus P2-4 | road/areaそれぞれの未解決フラグと停止中の1秒再試行 |
| P2-14 | 「もう一度走る」で再入時、`TRANSIT_SOURCE`をEMPTYにしないため、refreshが0件だと前回の駅ラベルが残り得る | Daedalus P2-5 | `enterRide`でsourceをEMPTYに更新（またはfinishRideでクリーンアップ） |
| P2-15 | `startRide`が進行中のルート要求をabort/世代更新せず、`buildRouteFromSelection`の例外時は新マーカー＋旧ルートが残る | Daedalus P2-15 / Metis P2-7 | `startRide`冒頭で`routeSeq++`と`currentAbort?.abort()`。失敗時はroute=null・clearRoute・preview非表示 |
| P2-16 | ループ除去が全点ペアO(n²)×最大24パス、プロファイルが全点SVG、履歴は30000点を受理してUIスレッドで復元 | Gaia P2-8, P2-9 / Daedalus P2-13 | 空間グリッドで近傍のみ比較。履歴の点数上限を実用値に下げるか保存側で制限。プロファイルを間引き。minimap進捗はインデックス保持 |
| P2-17 | history検証がquicksaveより弱い（start/endの範囲未検証、ele/ascent無制限、30000点超を無言切り詰め、`buildRoute`はNaNを通し得る） | Daedalus P2-9 | quicksave同様の範囲・有限・上限検証。超過は切り詰めず不正扱い。`buildRoute`で全点finite/範囲とtotal finiteを検証 |
| P2-18 | 経路応答検証の穴: `parseElevation`/`decodePolyline6`/`buildRoute`の範囲・finite検証不足、`routeHasElevation`は全区間0mでも標高警告、height部分失敗で成功チャンクも破棄、abort reasonがDOMException以外だとフォールバックへ進む | Hermes P2-9, P2-10 / Daedalus P2-10 | 受信点の範囲検証、標高取得成否フラグ、部分成功採用、abortは呼び出し元signal.abortedでも判定、2チャンク以上・body timeout・非AbortError reasonのテスト |
| P2-19 | ループ除去で`buildRoute`再計算され、焼き込み`ascent`が失われる。履歴ラベルの既定名除外が`'BRouter ルート'`のみでValhalla/OSRM名が残る | Athena P2-4 / Metis P2-3 | トリム前ascentを引き継ぐ。既定ルート名を定数化して全除外 |
| P2-20 | `busGuideText`の最寄りバス停だけ`busStopLabel`を通さず表記不統一 | Daedalus P2-15 | `busStopLabel(near.name)`を使用しテスト更新 |
| P2-21 | ブリッジ: 初回probe失敗後は再起動したブリッジをリロードまで検出しない。Python側CSCパースがwheelフラグ(0x01)未対応（offset1固定）。ブリッジ使用中はUIから切断/停止できない。BLEでブリッジ検出時にGATT側を明示切断しない。`NotFoundError`を恒久扱いしattach失敗時の古い接続が残る可能性、非表示タブでも再接続無限 | Hermes P2-1〜P2-5 | 低頻度再探索または再検出ボタン。Pythonのflagsオフセット計算。手動停止フラグ。ブリッジ検出時はBLE切断。NotFoundErrorの扱い見直し、attach catchで常にgatt.disconnect、再接続上限/visibility復帰 |
| P2-22 | ブリッジのCORSが`*`、Host未検証、WindowsはSO_REUSEADDRで他プロセスが同じポートをbind可能（影響はケイデンス閲覧/偽装に限定） | Hermes P2-3 / Gaia P2-14 | READMEにローカル専用・認証なしを明記。余力で許可オリジン限定・Host検証・WindowsはSO_EXCLUSIVEADDRUSE。PNAヘッダ維持 |
| P2-23 | Service Worker: style/planetをcache-firstで永久保持、版管理なし・activateで旧キャッシュ削除なし・件数/容量上限なし、`cache.put`をwaitUntilしていない。devでもSW登録 | Hermes P2-6 / Athena P2-5 | キャッシュ名バージョン＋activate削除、styleはnetwork-first/stale-while-revalidate、waitUntil、上限設定、READMEに更新手順 |
| P2-24 | 地図キャッシュ: タイルfetchにタイムアウトなし、部分失敗をUIに出さない、`roughly 110`コメントは実測159と不一致、プリキャッシュz9-14は走行ズーム14-25のオフライン走行をカバーしない | Hermes P2-7 / Gaia P2-11 / Artemis P1-8 | AbortSignal.timeout・failed件数・コメント修正。READMEのオフライン範囲を「俯瞰のみ」と明記（または走行帯キャッシュ検討） |
| P2-25 | `public/maplibre-gl-worker.mjs` は6.23.1と一致しているがpackage.jsonは`^6.23.1`で、別マシンで6.x最新が入るとworkerと食い違う。sourceMappingURLの.mapが無く404 | Hermes P2-8 | package.jsonを`6.23.1`固定（またはpostinstallで同期＋ズレ検査）、READMEに更新手順、sourceMappingURL除去 |
| P2-26 | routing全体の公開サーバー依存・座標送信のプライバシー説明が弱い、ルーターURL差し替え不可、HTTPS Pagesから127.0.0.1ブリッジへのPNA/LNA未確認 | Hermes P2-12, P2-13 | READMEに送信データ（選択座標）・送信先・ローカル保存のみのデータ・HTTPS時のローカルネットワーク許可未確認を明記 |
| P2-27 | 履歴の全消去に確認/undoなし | Metis P2-7 | 2度押し確認またはundoトースト |

### UX・アクセシビリティ・文言

| ID | 指摘 | 根拠 | 修正案 |
|---|---|---|---|
| P2-28 | ミニ地図の数値設定の意味が伝わらない（既定は全体表示でzoom値は追従時のみ有効、視点パネル表示中はミニ地図が隠れ変更結果が見えない、`title`のみでタッチでは読めない、changeのみ反応） | Metis P1-4 | ラベルを「追従時の縮尺」に、px/範囲を明記、変更中も見えるプレビューまたは配置見直し、`input`イベントにも対応 |
| P2-29 | 狭幅でミニ地図固定幅（大きめ380px）が右16px固定のため、約412px未満で画面外へはみ出す | Metis P2-8 | 表示時に`min(width, innerWidth - 32)`でクランプ、resize時も再計算 |
| P2-30 | a11y残り: 始点/終点・建物・ミニ地図モードに`aria-pressed`なし、`#minimap`にroleなし、`#mm-zoom-label`にaria-liveなし、ミニ地図ボタンが約20pxで小さい、HUD/リザルトのlabel未関連、Esc閉じ/フォーカス移動/aria-expandedなし | Metis P2-6 | aria-pressed/role/aria-live追加、ボタン最小32〜44px、label関連付け、パネルEsc/フォーカス管理 |
| P2-31 | 設定パネル見出しが「視点調整」のまま地図表示・画質・fps・建物・ミニ地図設定が同居し、プリセット対象との関係が読みにくい | Metis P2-5 | 見出しを「視点・表示設定」にし、カメラ/見た目/ミニ地図の小見出しで区切る |
| P2-32 | 文言の不統一: BLEガイドのみ常体「〜してくれ」、空状態「なし/ありません/まだない」、ミニ地図「小/大」と「小さめ/大きめ」、README「クイックセーブ/ロード」と画面「保存/読込」、`pad-status`初期文言とJS文言の不一致 | Metis P2-4 | 丁寧体・名詞句・名称を統一し、初期文言はJSから生成または同じ文面に |
| P2-33 | 画面上の理由が見えない細部: 既定ルート名`BRouter ルート`だけ履歴ラベル除外、`lastLocMissing`、fps等の数値・低fps/高画質の説明など | Metis P2-3, P2-4 / Daedalus P2-4 | 上記個別項目と併せて整理 |

### ドキュメント・ツールの同期漏れ

| ID | 指摘 | 根拠 | 修正案 |
|---|---|---|---|
| P2-34 | `MAC_SETUP.md:41` が「テスト174件 / 19ファイル」（現行179件/20ファイル）、`MAC_SETUP.md:9,123` のNode要件も古い | Artemis P1-8 / Metis P1-6 / Hermes P2-11 | 179件/20ファイル（または「全件PASS」）＋Node ^22.12/^24等へ更新（P1-7と同時） |
| P2-35 | `plan.md` の旧設計記述: 「極小ストア（購読+getState/setState）」「RideScreenはViewインターフェース依存」「大圏直線補間500mごと」「BRouter標高を50〜100m平滑化」「モデルA保持」は現行実装と不一致。plan:55の未実装「速度モデルAの保持」とも矛盾 | Gaia P2-17 / Metis P2-3 / Hermes P2-11 | 現行（グローバル状態+MapView/MiniMap、直線は固定64点、Valhalla /height + gradeAt±30m窓、モデルAなし）へ更新。履歴節は履歴扱いにする |
| P2-36 | `index.html:72`「6コース」→9本、`tools/generate-scenarios.mjs:1`「36 courses (6 per distance)」、`tools/rebuild-scenarios-index.mjs`がroundTrip非対応、`README.md:44`例「最寄り駅 桜山 まで」→実装は「桜山駅」、`mapcache.ts:9`「roughly 110」→実測159（z9-14合計）、`cad70_bridge.py:10`「once per second」→0.8秒、`log.md:113`「60rpm≒25.9km/h」は旧パワーモデル値、`app/README.md:1`と`index.html:7`/package.jsonの「骨格」表記 | Gaia P2-15 / Metis P2-3 / Artemis P1-8 | 一括更新。テスト件数や実測値は固定値を避けるか更新手順を明記。ログの旧値は「旧モデル」と注記 |
| P2-37 | ブリッジ/ローカルネットワーク/公開APIの注意書きがREADMEに不足（座標送信、HTTPS→127.0.0.1のPNA、ローカル専用・認証なし、SWのオフライン範囲） | Hermes P2-12, P2-13 / Gaia P2-11 | 既知の制限・データ帰属に明記 |

## 検証・テストの現状

- 実行: `npm run typecheck` PASS、`npm test` 179件 / 20ファイル PASS（Kai、各神が再実行）。
- テスト内訳（Artemis集計）: ble10 / csc8 / development4 / engine7 / gradefeel4 / guidance18 / history9 / location11 / mapcache1 / minimap_model5 / model9 / quality8 / quicksave6 / roadwidth5 / route20 / routing15 / scenarios4 / scenery10 / sensors12 / transit13 = 179。
- 実データ検証（Artemis/Daedalus/Kaiの読み取り確認）: `public/scenarios` 54 JSONすべて存在、`scenarios.ts` とメタデータ一致、18本のroundTrip、距離±15%内、roundTrip端点整合、elevation/ascent数値妥当。ただし自動テストには未常設（P1-9）。
- 自動テスト未対象: `main.ts`（約1,900行）、`map.ts`、`minimap.ts`、`wakelock.ts`、`profile.ts`、`public/sw.js`、`tools/cad70_bridge.py`、`tools/generate-scenarios.mjs`、`tools/rebuild-scenarios-index.mjs`、実JSON。

### 推奨テスト計画（優先順）

1. シナリオJSON整合テスト常設（54本・距離再計算・roundTrip端点・loadStaticRoute実形式）＋rebuildツール修正
2. main.tsの純粋関数切出し＋DOMハーネス（happy-dom/jsdom＋MapView/MiniMapモック）でボタン配線・画面遷移・クイック保存/読込・履歴・abort連打
3. MapView/MiniMapのMapLibre最小モックテスト（style未ロードenterRide、clearRoute、カリング、updateRide skip、transit再入、minimap fit/offset/center/progress、setTransitStops）
4. ScreenWakeLockのrelease/visibility/disableレース、sensorsの入力フォーカス・hold解放
5. BLEブリッジ状態遷移（sensor:false↔true、停止→2秒再試行、dispose、Web Bluetooth併用）とsensors/CSC境界
6. ルーティングの全体時間・2チャンク以上height・body timeout・abort reason・応答座標範囲
7. SW/mapcacheのキャッシュ優先・上限・失敗・waitUntil、性能特性（HUD 5Hz・frame間引き）のモック回帰
8. 手動回帰チェックリスト（遅回線リロード直後の走行、狭幅900/760px、ブリッジ待機中デモ、末尾保存→読込→ゴール、実機CAD70）

## 推奨修正順序（次タスクの作業単位）

1. P1-1 地図未ロード時の走行開始クラッシュ・pendingRoute残留（`map.ts`中心、数行＋テスト）
2. P1-2 ブリッジ待機中のデモ入力封鎖・誤表示（`ble.ts`＋`main.ts`）
3. P1-3 `btnInfo`のミニ地図復帰・重なり、P1-5 入力フォーカス時の↑キー、P1-4 狭幅レイアウト（UI系まとめ）
4. P1-6 Wake Lock再取得・レース（`wakelock.ts`単独＋テスト）
5. P1-8 ルーティング全体予算・Uターン再試行・height並列/部分採用、成功基準文言整合
6. P1-7 Node要件・engines、P1-9 シナリオJSONテスト＋rebuild修正＋文言
7. P1-10 main.ts/MapView/MiniMap/WakeLockのテスト基盤整備と回帰テスト追加
8. P2-4/5/6 設定スキーマ・クイック読込・永続化整理、P2-11〜15 小さな正しさ修正
9. P2-21〜26 BLEブリッジ/SW/キャッシュ/worker/プライバシー堅牢化
10. P2-34〜37 ドキュメント・ツール・文言同期、P2-1〜10 アーキテクチャ分割と性能改善

## 対応状況（`tasks/261231_vzfit_fixes` にて対応）

- P1-1〜P1-10: 全件対応済み。
  - P1-1 未ロード時のカリング保留＋load時同期、`clearRoute`の`pendingRoute`クリア、MapLibreモック回帰テスト追加
  - P1-2 ブリッジ`sensor:false`時は`connected=false`/デモ入力継続、`bridgeWaiting`表示、テスト追加
  - P1-3 `syncMiniVisibility`に推定モデルパネル条件追加、`btnInfo`で同期、ブラウザで開閉復帰を確認
  - P1-4 HUD/ride-top/guide/minimapの配置をメディアクエリで分離、iframe幅1200/1100/1000/980/900/760で重なりゼロを実測（600は追加調整）
  - P1-5 ArrowUpの入力フォーカス時無視＋テスト
  - P1-6 Wake Lockのrelease購読・世代トークン・disableレース修正＋テスト
  - P1-7 MAC_SETUPのNode要件更新、package.json engines追加＋lockfile整合
  - P1-8 ルーティング全体9.5秒予算（Valhalla 4.5s/BRouter 2.5s/OSRM 2.5s）、Uターン再探索も予算内、部分標高採用、テスト追加
  - P1-9 rebuildツールのroundTrip対応、実JSON54本の距離/標高/roundTrip/端点検証テスト、loadStaticRoute実JSONテスト、index.html 9コース表記
  - P1-10 MapView・WakeLock・sensors・BLEブリッジ・routing・scenario実JSONの回帰テスト追加（main.ts全DOM配線は引き続き将来課題）
- P2: P2-11〜20、P2-23〜25、P2-27〜37を対応。P2-16はループ除去の3x3空間グリッド化まで対応（履歴30000点の上限引き下げ・プロファイル全点SVGの間引きは残課題）。P2-21は一部対応（Python CSC wheelフラグ、初回probe失敗後の10秒再探索、README整合。UIからのブリッジ停止、ブリッジ検出時のGATT明示切断、NotFoundErrorの恒久扱い見直し、非表示タブの再接続上限は残課題）。P2-26はREADMEに座標送信・ローカル保存・PNA注意を反映（ルーターURLの差し替え設定化は未対応）。残課題: P2-1〜10の大規模設計整理（main.ts分割、設定スキーマ共通化、storage key共通化、MapView/MiniMap共通化、クイック読込二重初期化、rAF停止、テストヘルパ共通化等）、P2-21の上記残り、P2-22（ブリッジCORS/Host制限）、P2-26のルーターURL差し替え。

## 確認状態

- Kaiが実コードで再確認: P1-1（MapLibre `Style.serialize()` の未ロードundefined）、P1-2（ble/main/README）、P1-3（btnInfo/syncMiniVisibility/CSS）、P1-5（sensors）、P1-6（wakelock）、P1-7（vitest/vite engines実測）、P1-8（routing/tests/brief）、P1-9（rebuildツールコード・画面文言）、P1-10（テストファイル一覧）、P2の主要なコード箇所。テスト179件/20ファイルを実行してPASS確認。
- 未確認（実機・実測が必要）: P1-4の狭幅重なりの実ブラウザでのピクセル確認、P1-1の低速回線ブラウザ再現、Wake Lockの実機再取得、各公開APIの実通信再現（brouter.deは本日403を確認）、GitHub Pages実配信、CAD70実機/ブリッジ実機、Mac実機、性能再計測。
