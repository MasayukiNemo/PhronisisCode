# 20261231 PhronisisCode版SC（セッションコミット）手順の整備

## 発火点

根本さん「あれ、フロニシスコードにはセッションコミットないんだっけ」→ SCの現状確認（専用コマンド・フックはなく、`knowledge/session_log/` と `knowledge/handover.md` を更新して commit / push する慣例。参照: `docs/orca/README.md`、`f1bdce3`、同日の `87d963d`）。続けて「phronisisCore側を参考に、Codeに合ったSCを検討しよう」。

## 流れ

- PhronisisCore の `knowledge/protocols/session_commit_protocol.md` / `global_sc.md` / `wip_save_protocol.md` を読取専用で確認（Coreは変更していない）
- Code向けに軽量化した提案を作成し、根本さんが3点を選択: 発動は「タスク完了ごと（Hayato PASS＋タスク成果物の commit / push 後）＋明示指示時」／`knowledge/session_log/YYYYMMDD_<topic>.md` は毎SC必須・短縮可／今回は手順書＋`hooks/handover_check.py` 修正まで（`scripts/sc_check.py` は作らない）
- 実装（タスク `tasks/261231_sc_protocol`、commit `940245b`、タスク記録の追記 `96ee784`）:
  - `shared/phronisis_code/protocol/session_commit_protocol.md` 新設。記録対象、4節フォーマット、手順0〜7、コンフリクトの型、数える検査、共通ルール変更時のHayatoレビュー、見送るCore機構と再検討条件
  - `hooks/handover_check.py` 修正。`origin/main` 固定→現在ブランチの upstream 解決、検査対象を作業ツリーから push される HEAD の内容へ変更、新規追加された handover 行だけを session_log と照合（`YYYYMMDD_topic.md` のファイル名参照があればコミット内存在を確認、無ければ日付一致）、`.opencore`→`.opencode`、UTF-8出力
  - `AGENTS.md`、`.opencode/rules/phronisis_code.md`、`shared/phronisis_code/orchestration_flow_code.md`、`docs/orca/README.md` から参照
  - `shared/phronisis_code/protocol/evolution_log.md` に「SC手順のCode適応 (2026-12-31)」を追記
  - `knowledge/handover.md` の残課題からSC未明文化を外し、「運用メモ」へ移動
- Hayatoレビュー（共通ルール変更のためタスクcommit前）: 初回WARN（必須4件: トリガー逸脱、evolution_log未更新、レビュー時期の文言、hookの作業ツリー参照と日付一致）→すべて反映→再確認PASS（必須修正0）。軽微も反映（upstream解決順、remote branch指定、WARN分離、decisions未作成注記、削除stage、意図しないstagedの外し方、`rev-parse @{upstream}`主）
- タスクcommit `940245b` のpush時、新hookが想定どおり「handover.mdの更新がありません。SCを実行しましたか？」WARNを出して成功。その後、新しいSC手順で本ログとhandover行を追加（SCコミットは別コミット）

## 判断

- CoreのSCから残すもの: 途中保存の感覚、session_log 4節、handover行・残課題更新、明示パスadd、hook exit確認、push後のリモートHEAD一致、手動コンフリクト解決の型、数える検査、共通ルール変更時のHayatoレビュー、一時プロセス後始末
- Codeで捨てるもの（再検討条件付き）: `session_log_index.md`（ログ増加時）、`missions/registry.md`（missions概念なし）、`global_sc.py`・フリーズ窓（同一ツリー複数セッション同時SC開始時）、WIP・`.last_active`（タスクcommitとsession_logで代替）、push後CI（pre-commit/pre-pushブロックを維持）、二行監査、`scripts/sc_check.py`（摩擦が出たら）
- SCコミットは原則 docs-only（`knowledge/` と必要な文書）。`tasks/{id}/` の成果物とアプリコードはタスクcommit側に分離し、revert単位とタスク履歴を混ぜない
- session_log は毎SC必須・短縮可。handover行に session_log のファイル名を書き、hookがHEAD内容で参照を検査する（無い行は日付一致にフォールバック）

## 検証と残ったモヤモヤ

- 検証: `python hooks/handover_check.py` exit 0、Git Bash `bash hooks/python_run.sh hooks/handover_check.py` exit 0、`python -m py_compile hooks/handover_check.py` exit 0、`python scripts/code_health_check.py --no-color` 5/5 PASS、app `npm test` 174件/19ファイル PASS
- 未確認・残り: 同日複数SCで別トピックの session_log を作るケースは、handover行にファイル名を書けば検査できるが、書かない行は日付一致にフォールバックする（protocolに明記）。`knowledge/decisions/` は未作成のまま（最初の恒久判断時に作る）。Mac実機でのhook実行（Git Bash以外）は未確認だが、シェルに依存しないPython実装＋`hooks/python_run.sh`のpython3優先で対応

<!-- status: complete | agent: kai -->
