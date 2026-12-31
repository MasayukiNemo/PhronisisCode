# brief: PhronisisCode版SC（セッションコミット）手順の整備

## 背景・課題

PhronisisCode には SC（Session Commit）の専用手順がなく、`knowledge/session_log/` と `knowledge/handover.md` を更新して commit / push する慣例運用になっていた（`docs/orca/README.md` の「確定: チャット出力。SC。knowledge記録」と過去commit `f1bdce3` が根拠）。根本さんから「PhronisisCore側を参考に、Codeに合ったSCを検討しよう」との指示。

## 成功基準

- [x] 必須: `shared/phronisis_code/protocol/session_commit_protocol.md` に Code 版 SC 手順を新設（発動タイミング、記録対象、session_log 4節フォーマット、明示パスadd、commit/push確認、コンフリクト解決の型、数える検査、共通ルール変更時のHayatoレビュー、見送るCore機構と再検討条件）
- [x] 必須: 発動は「タスク完了ごと（Hayato PASS＋タスクcommit/push後）＋明示指示時」。コミットごとには実行しない
- [x] 必須: SCごとに `knowledge/session_log/YYYYMMDD_<topic>.md` を必須（短縮可）。`knowledge/handover.md` のセッションログ行・残課題・必要なら環境定義を更新。`decisions/`・`code_knowledge/` は任意
- [x] 必須: SCコミットは原則 docs-only。未コミットのアプリコードや無関係な未追跡ファイルを混ぜない。`git add -A` を使わず明示パス。push後はリモートHEAD一致を確認
- [x] 必須: `hooks/handover_check.py` を修正（`origin/main` 固定→現在ブランチの upstream 解決、pushされるHEAD内容の新規handover行だけをsession_log参照と照合（ファイル名参照があればコミット内存在、無ければ日付一致）、`.opencore` タイポ→`.opencode`、UTF-8出力安定）
- [x] 必須: `AGENTS.md`、`.opencode/rules/phronisis_code.md`、`shared/phronisis_code/orchestration_flow_code.md`、`docs/orca/README.md` から SC 手順を参照
- [x] 必須: `shared/phronisis_code/protocol/evolution_log.md` に変更点・拾ったもの・捨てたものを記録
- [x] 必須: `knowledge/handover.md` の残課題（SC未明文化）を運用メモへ移動して更新
- [x] 必須: 検証（`hooks/handover_check.py` 実行、`scripts/code_health_check.py --no-color` 5/5 PASS、既存テスト174件への影響なし確認、Hayatoレビュー WARN→必須4件反映→再確認PASS）

## 非スコープ（今回見送るCore機構）

- `knowledge/session_log_index.md`（session_log が増えて探しにくくなったら）
- `missions/registry.md`（Code に missions 概念なし）
- グローバルSC（`scripts/global_sc.py`・フリーズ窓）（同一ツリーで複数セッション同時SCが始まったら）
- WIP保存・`.last_active` 中断検出（タスクcommitとsession_logで代替）
- push後CI（Codeはpre-commit/pre-pushブロック方式を維持）
- セッション終了時の二行監査
- `scripts/sc_check.py`（今回は手順書＋hook修正のみ。摩擦が出たら追加）

## 制約

- 参考: PhronisisCore `knowledge/protocols/session_commit_protocol.md` / `global_sc.md` / `wip_save_protocol.md`（読取のみ・変更しない）
- Code の軽量原則を守り、Coreの重い機構を持ち込まない
- 既存の `tasks/261002_diarization/` 未追跡は無関係・ステージしない
- 共通ルール変更のためタスクcommit前に（＝SC前に）Hayatoレビューを受け、`shared/phronisis_code/protocol/evolution_log.md` に記録する（新SC手順自身の要求）

## 判断の軌跡

| 論点 | 選んだ案 | 潰した案 | 理由 |
|------|---------|---------|------|
| SCの発動タイミング | タスク完了ごと（Hayato PASS＋タスクcommit/push後）＋明示指示時 | コミットごと / セッション終了のみ | 根本さん選択。Codeはタスクが完結単位で、commitごとは重い。タスク完了ごとならhandoverが常に最新に近づく |
| session_log | 毎SC必須・短縮可（4節） | 重要なSCのみ | 根本さん選択。handover行と1対1になり pre-push hook の整合検査が意味を持つ。小タスクは数行で軽く済む |
| 仕組みの範囲 | 手順書＋handover_check修正 | ＋scripts/sc_check.py / 手順書のみ | 根本さん選択。hookの既存バグ（origin/main固定）を直すだけで十分。スクリプトは摩擦が出たら追加 |
| Core機構の扱い | session_log_index・missions・global SC・WIP・CI・二行監査・sc_checkは見送り（再検討条件を明記） | Coreをそのまま移植 | Codeは軽量・単一作業ツリー・タスク単位。missionsや同時SC運用がない段階で機構だけ入れると保守負担が増える |
| SCコミットの範囲 | docs-only（knowledge＋必要文書）。タスク成果は事前にタスクcommit | SCにコードも同梱 | revert単位とタスク履歴を分ける。SCは引き継ぎ記録という役割に限定 |
| 共通ルール変更時 | タスクcommit前（＝SC前）にHayatoレビュー＋evolution_log記録 | Kai単独判断 | Core手順3と同じ。ルール変更は全将来タスクに効くため。レビューより後にcommitされる順序を明記 |
| handover_checkの修正 | upstream解決・新規行のみ検査・タイポ修正 | 既存の全行検査を維持 | Codeは既存handover行にsession_logのない履歴が多く、全行検査だと毎回大量WARNになる。新規SC分だけ検査する |
