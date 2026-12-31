"""pre-push: handover陳腐化検出 + session_log整合性 + coreファイル差分

SC手順: shared/phronisis_code/protocol/session_commit_protocol.md
検査対象は push されるコミット（HEAD）の内容。作業ツリーの未コミット変更は見ない。
"""
import re
import subprocess
import sys

# Avoid UnicodeEncodeError on Windows consoles (cp932) when printing Japanese warnings.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

CORE_FILES = [
    ".opencode/rules/phronisis_code.md",
    "knowledge/handover.md",
    "AGENTS.md",
]
HANDOVER = "knowledge/handover.md"
SESSION_ROW_RE = re.compile(
    r"^\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$",
    re.MULTILINE,
)
SESSION_FILE_RE = re.compile(r"(\d{8}_[A-Za-z0-9_\-]+\.md)")


def run_git(args):
    return subprocess.run(
        ["git"] + args,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )


def get_upstream_ref():
    """現在ブランチの upstream。無ければ origin/<branch> → origin/HEAD → origin/main。"""
    r = run_git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"])
    if r.returncode == 0 and r.stdout.strip():
        return r.stdout.strip()
    r = run_git(["rev-parse", "--abbrev-ref", "HEAD"])
    if r.returncode == 0 and r.stdout.strip() and r.stdout.strip() != "HEAD":
        return f"origin/{r.stdout.strip()}"
    r = run_git(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"])
    if r.returncode == 0 and r.stdout.strip():
        return r.stdout.strip()
    return "origin/main"


UPSTREAM = get_upstream_ref()


def get_merge_base():
    r = run_git(["merge-base", "HEAD", UPSTREAM])
    return r.stdout.strip() if r.returncode == 0 and r.stdout.strip() else None


def get_blob(commit, path):
    """commit時点のファイルblob SHA。ファイル不在は ''、gitエラーは None。"""
    if not commit:
        return None
    r = run_git(["ls-tree", commit, path])
    if r.returncode != 0:
        return None
    parts = r.stdout.split()
    return parts[2] if len(parts) >= 3 else ""


def show_file(commit, path):
    if not commit:
        return ""
    r = run_git(["show", f"{commit}:{path}"])
    return r.stdout if r.returncode == 0 else ""


def get_remote_head_sha():
    """現在ブランチのリモートHEAD SHA（upstream の branch を優先）を1回だけ取得。"""
    remote, _, branch = UPSTREAM.partition("/")
    if remote and branch:
        r = run_git(["ls-remote", remote, f"refs/heads/{branch}"])
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout.split()[0]
    r = run_git(["ls-remote", "origin", "HEAD"])
    return r.stdout.split()[0] if r.returncode == 0 and r.stdout.strip() else None


_REMOTE_HEAD_SHA = "NOT_FETCHED"


def remote_head_sha():
    global _REMOTE_HEAD_SHA
    if _REMOTE_HEAD_SHA == "NOT_FETCHED":
        _REMOTE_HEAD_SHA = get_remote_head_sha()
    return _REMOTE_HEAD_SHA


def parse_handover_rows(content):
    rows = {}
    for m in SESSION_ROW_RE.finditer(content):
        key = (m.group(1), m.group(2).strip().strip("*").strip())
        rows[key] = m.group(0)
    return rows


def list_head_session_logs():
    r = run_git(["ls-tree", "--name-only", "-r", "HEAD", "knowledge/session_log"])
    if r.returncode != 0:
        return set()
    return {line.rsplit("/", 1)[-1] for line in r.stdout.splitlines() if line.strip()}


# 基準コミットとリモートHEAD
base_sha = get_merge_base()
base_ok = base_sha is not None
remote_sha = remote_head_sha()
remote_ok = remote_sha is not None

# HEAD が git リポジトリとして読めるか（引数ミス等の検出）
ho_head = get_blob("HEAD", HANDOVER)
if ho_head is None:
    print("[WARN] HEAD の handover.md を取得できません。push前チェックをスキップします。")
    sys.exit(0)

ho_base = get_blob(base_sha, HANDOVER) if base_ok else None
ho_remote = get_blob(remote_sha, HANDOVER) if remote_ok else None

if not base_ok:
    print(
        f"[WARN] upstream（{UPSTREAM}）との merge-base を取得できません。"
        "陳腐化チェックをスキップします。ネットワーク・upstream設定を確認してください。"
    )
elif not remote_ok:
    print(
        "[WARN] リモートHEADのSHAを取得できません。陳腐化チェックをスキップします。"
        "ネットワーク・リモート設定を確認してください。"
    )
elif ho_remote is None:
    print(
        "[WARN] リモートHEADのコミットがローカルにありません（git fetch が必要）。"
        "陳腐化チェックをスキップします。"
    )
elif ho_base is None:
    print("[WARN] merge-base の handover.md を取得できません。陳腐化チェックをスキップします。")
else:
    # merge base で見ていた handover.md ≠ リモート → 誰かが更新している
    if ho_base != ho_remote:
        # さらに HEAD でも同じ → 自分は何も変えてない＝気づかずに古い
        if ho_head == ho_base:
            print("[BLOCK] handover.md がリモートで更新されています。")
            print("  → 'git pull' して handover.md を再読してください。")
            sys.exit(1)

# handover.md 更新時の session_log 整合性チェック（pushされるHEADの新規行のみ）
if base_ok and ho_base is not None and ho_head != ho_base:
    try:
        head_rows = parse_handover_rows(show_file("HEAD", HANDOVER))
        old_rows = parse_handover_rows(show_file(base_sha, HANDOVER))
        log_files = list_head_session_logs()
        for (date, session), row_text in sorted(head_rows.items()):
            if (date, session) in old_rows:
                continue
            refs = SESSION_FILE_RE.findall(row_text)
            if refs:
                for ref in refs:
                    if ref not in log_files:
                        print(
                            "[WARN] handover.md が参照する session_log がコミット内にありません: "
                            f"{ref}（{date} {session}）"
                        )
            else:
                dc = date.replace("-", "")
                if not any(dc in name for name in log_files):
                    print(
                        "[WARN] handover.md に記載があるのに session_log が見つかりません: "
                        f"{date} {session}（handover行に session_log のファイル名を書いてください）"
                    )
    except Exception as e:  # 検査不能でもpushは止めない
        print(f"[WARN] session_log整合性チェックを実行できません: {e}")

# coreファイル差分表示（ブロックしない）
if run_git(["rev-parse", "--verify", "--quiet", UPSTREAM]).returncode == 0:
    for cf in CORE_FILES:
        diff = run_git(["diff", "--stat", f"{UPSTREAM}..HEAD", "--", cf])
        if diff.stdout.strip():
            print(f"[INFO] {cf}: リモートとローカルで内容が異なります:")
            for line in diff.stdout.strip().splitlines():
                print(f"  {line}")

    # handover.md 更新なし警告（SCの更新忘れ検知）
    if ho_base is not None and ho_head == ho_base:
        new_commits = run_git(["rev-list", f"{UPSTREAM}..HEAD"])
        if new_commits.stdout.strip():
            ho_in_commits = run_git(
                ["diff", "--name-only", f"{UPSTREAM}..HEAD", "--", HANDOVER]
            )
            if not ho_in_commits.stdout.strip():
                print(
                    "[WARN] handover.md の更新がありません。SC（セッションコミット）を"
                    "実行しましたか？"
                )

sys.exit(0)
