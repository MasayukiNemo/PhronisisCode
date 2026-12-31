# plan: PhronisisCode版SC手順の整備

1. [x] 調査: PhronisisCoreのSC関連（`knowledge/protocols/session_commit_protocol.md` / `global_sc.md` / `wip_save_protocol.md`）を読取専用で確認
2. [x] 設計: Code向けSCの3決定（タイミング・session_log必須・範囲）を根本さんに確認
3. [x] 実装1: `shared/phronisis_code/protocol/session_commit_protocol.md` 新設
4. [x] 実装2: `hooks/handover_check.py` 修正（upstream解決、新規handover行のみsession_log照合、`.opencode`パス、UTF-8安定）
5. [x] 実装3: 参照更新（`AGENTS.md`、`.opencode/rules/phronisis_code.md`、`shared/phronisis_code/orchestration_flow_code.md`、`docs/orca/README.md`、`knowledge/handover.md`）＋`evolution_log.md` 記録
6. [x] 検証: hook実行、`scripts/code_health_check.py --no-color`、既存テスト（app: 174件）、Hayatoレビュー（WARN→必須4件反映→再確認PASS）
7. [x] タスクcommit/push（940245b）→ 新しいSC手順でSC（`knowledge/session_log/20261231_sc_protocol.md`＋handover更新。SCコミットは別コミット）

## 検証項目

- `python hooks/handover_check.py` が exit 0（警告なし、または既知のWARNのみ）
- `bash hooks/python_run.sh hooks/handover_check.py` が exit 0（Git Bash経由）
- `python scripts/code_health_check.py --no-color` が 5/5 PASS
- `tasks/261230_vzfit_cycling/app` の `npm test` 174件/19ファイル PASS（影響なし確認）
- Hayatoレビュー（共通ルール変更・hook変更・Windows/Mac両方の挙動）
- SC実行後: ローカルHEADと `origin/master` が一致
