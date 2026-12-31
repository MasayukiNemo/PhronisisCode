# セッションコミット（SC）手順 — PhronisisCode版

> - created_at: 2026-12-31
> - source: PhronisisCore `knowledge/protocols/session_commit_protocol.md` を PhronisisCode 向けに軽量化
> - related: `shared/phronisis_code/orchestration_flow_code.md`, `hooks/handover_check.py`

**SC** = セッションコミット。タスクの成果を正本に残したうえで、セッションの状態・判断・未確認事項を `knowledge/` に記録し、commit / push して次のセッションや別端末のKaiへ渡す。

CoreのSCは「会話を止めずに状態を保存する途中保存」の感覚。Codeも同じ感覚を保つが、Codeはタスク単位（`tasks/{id}/`）がすでに作業記録を持つため、SCはタスク記録の置き換えではなく「タスクをまたぐ引き継ぎ」に絞る。

## 発動タイミング

| 状況 | 判断 |
|------|------|
| タスク完了時（Hayato PASS、タスク成果物の commit / push 後） | SCを実行する |
| 根本さんが「SC」「SCしろ」「保存して」「pushしておいて」等と指示 | 即座に実行する |

- コミットごとには実行しない（タスク中の中間保存は通常のタスクcommitが担う）。
- この2つ以外を独自のトリガーにしない（セッション終了時も、タスクが完了していればタスク完了SC、途中なら根本さんの明示指示で実行する）。
- 会話の流れを無視して機械的に発動しない。根本さんがまだ深掘り中なら、区切りが付いてから実行する。

## Codeで記録するもの

| 対象 | 必須 | 内容 |
|------|------|------|
| `knowledge/session_log/YYYYMMDD_<topic>.md` | 必須（短縮可） | 発火点 / 流れ / 判断 / 残ったモヤモヤ。検証結果と未確認事項も書く。小タスクは数行でよい。タスク詳細は `tasks/{id}/log.md` をリンクし、重複して書かない |
| `knowledge/handover.md` | 必須 | セッションログ表に1行追記（日付・トピック・要約・`knowledge/session_log/YYYYMMDD_topic.md` のファイル名・taskの参照）。残課題を更新（解決済みを消し、新規の未確認を追加）。環境定義に変更があれば追記 |
| `knowledge/decisions/` | 任意 | 将来のタスクにも効く設計判断だけを1判断1ファイルで記録（背景・採用・却下案・理由・参照）。現在ディレクトリは未作成なので、最初の恒久判断を書くときに作る |
| `knowledge/code_knowledge/` | 任意 | 再利用できる実装知見・運用手順・落とし穴。タスク固有の詳細は書かない |

- タスクの `brief.md` / `plan.md` / `log.md` / `README.md` の更新はタスク側の責務。SCはそれらを書き換えず参照する。
- 過去のhandover行のうち `session_log` 未作成のものは遡及作成しない。`hooks/handover_check.py` は push される HEAD の内容を見て、新しく追加された行だけを照合する（WARNのみ・pushは止めない）。新しい行に `knowledge/session_log/YYYYMMDD_topic.md` のファイル名が書かれていればそのファイルがコミット内にあるかを検査し、無ければ日付一致にフォールバックする。
- SCコミットは原則 docs-only（`knowledge/` と必要な文書のみ。`tasks/{id}/` の成果物はタスクcommit側）。未コミットのアプリコードや途中の作業をSCに混ぜない。タスクのコードは先にタスクcommitとしてcommit / pushする。
- `tasks/261002_diarization/` のような無関係な未追跡ファイルは絶対にステージしない。

## session_log フォーマット

見出しは固定しなくてよいが、次の4節を基本にする（Coreのsession_logと同じ骨格）。

```markdown
# YYYYMMDD トピック

## 発火点
根本さんの依頼・きっかけ・前提。

## 流れ
時系列の要所。commit hash、task id、変更ファイルへの参照。細かい実装はtasks/{id}/log.mdへリンク。

## 判断
決めたこと・捨てた選択肢・理由。

## 検証と残ったモヤモヤ
実行したテスト/health/ブラウザ確認の結果。未確認事項・次のKaiへの宿題・違和感。
```

## 手順

```
SC（セッションコミット）:
0. 事前確認
   - git status で変更を確認。作業開始前の未取得があれば git pull しておく
   - このセッションで起動した一時サーバー・ブラウザタブが残っていないか確認し、残っていれば止める
   - タスク成果物が未commitなら、SCの前にタスクcommitを済ませる（SCコミットに混ぜない）
   - 共通ルール（AGENTS.md / .opencode/rules / shared/phronisis_code / hooks）を変更した場合は、タスクcommitの前に（＝SCの前に）Hayatoレビューを受け、`shared/phronisis_code/protocol/evolution_log.md` に変更を記録する
1. knowledge/ に未格納の判断がないか確認
   - 将来も効く判断 → knowledge/decisions/
   - 再利用できる実装知見 → knowledge/code_knowledge/
   - タスク固有の詳細 → tasks/{id}/log.md に置き、SCから参照する
2. knowledge/session_log/YYYYMMDD_<topic>.md を作成（毎SC必須・短縮可）
3. knowledge/handover.md のセッションログ表に1行追記、残課題・環境定義を更新
4. SC対象のパスだけを明示して git add
   - 例: git add knowledge/handover.md knowledge/session_log/YYYYMMDD_topic.md
   - git add -A / git add . は使わない（無関係な未追跡ファイルを巻き込む）
   - 削除をstageする場合は git add -u <path> または git rm <path> を使う
   - git diff --cached --name-only でステージ内容を確認し、意図しないファイル（他セッションのstaged等）が混ざっていたら git restore --staged <path> で外す。git reset で全体を巻き戻さない
5. commit
   - メッセージ例: docs: <topic>をSC記録（session_log＋handover）
   - pre-commit hook（UTF-8検査）が exit 0 で終わったことを確認し、出力に例外（UnicodeError等）が混ざっていないか見る
   - python scripts/code_health_check.py --no-color が 5/5 PASS であることを確認
6. push と到達確認
   - git push
   - リモートHEADが自分のcommitと一致することを確認する:
     git rev-parse HEAD
     git rev-parse @{upstream}    # upstream 未設定なら git rev-parse origin/master 等の追跡ブランチ
   - 「Everything up-to-date」は「push不要だった」の意味であり、push成功の証明にしない（Coreの2026-05-13インシデント参照）
7. コミット完了を報告
   - commit hash、変更したknowledgeファイル、未確認事項をチャットに書く
```

## pushが拒否されたとき（コンフリクトの型）

`git pull --rebase` で取り込む。コンフリクトは自動解決しない。

- 型1: 追記型ファイル（`handover.md`、`session_log` など）
  - 両側が追記なら、両方の追記を残す（別Kaiの記録を消さない）
  - 削除を含む変更は慎重に読む（黙って両方残すと削除が復活する）
  - マーカーを除去して手動で整え、git add → git rebase --continue
- 型2: 同じファイルへの複数コミット
  - 両側の内容が同一なら、どちらかを採用して進める（同じ解決の二重実施を避ける）
  - 異なる場合は手動で精査する
- `git checkout --ours` / `--theirs` は使わない（rebase中は意味が入れ替わり、ファイル全体を置き換えて他人の変更を消す）
- コミットマーカー（`<<<<<<<` 等）が残っていないことを確認してから git add する

## 数えるときの検査

SCや報告で「件数」「増減」「テスト数」を書くときは、数える対象が実在し、実際に数えた値だけを書く（例: テスト件数は実際の実行結果、commit数は `git log` の実測）。観測していないものを伝聞で書かない。

## 共通ルール変更時

`AGENTS.md`、`.opencode/rules/phronisis_code.md`、`shared/phronisis_code/**`、`hooks/**` を変更した場合は、タスクcommitの前に（＝SCの前に）Hayatoレビューを受け、`shared/phronisis_code/protocol/evolution_log.md` に変更点・拾ったもの・捨てたものを記録する（CoreのSC手順3と同じ）。タスク完了時のHayatoゲートとは別に、ルール変更そのものの妥当性を見る。

## Codeで採用しないCoreの仕組み（今回は見送り）

Codeは軽量・単一作業ツリー・タスク単位を前提にするため、次のCore機構は今は入れない。必要になった条件を添えて見送る。

- `knowledge/session_log_index.md`: session_logが増えてhandover表だけでは探しにくくなったら追加する
- `missions/registry.md`: Codeにmissionsの概念がないため対象外（タスクは `tasks/{id}/` と `brief.md`）
- グローバルSC（`scripts/global_sc.py` とフリーズ窓）: 同一ツリーで複数セッションが同時にSCする運用が始まったらCoreから移植する
- WIP保存（`missions/wip/`）・`.last_active` による中断検出: Codeはタスクcommitとsession_logで代替。自動のidleコミットはしない
- push後CI: Codeは pre-commit（UTF-8）と pre-push（handover_check + code_health_check）でブロックする方式を維持する
- セッション終了時の二行監査（ドリフト捕獲・貸方）: Codeの目的（コーディング）には過剰。必要なら手順ではなく人間側の運用で足す

## 参考

- 本家: PhronisisCore `knowledge/protocols/session_commit_protocol.md` / `global_sc.md` / `wip_save_protocol.md`
- Codeフロー: `shared/phronisis_code/orchestration_flow_code.md`
- フック: `hooks/utf8_check.py`（pre-commit）、`hooks/handover_check.py` と `scripts/code_health_check.py`（pre-push）
