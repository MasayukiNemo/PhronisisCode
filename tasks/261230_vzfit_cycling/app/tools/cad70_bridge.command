#!/bin/bash
# macOS launcher for the CAD70 local BLE bridge.
# Double-click in Finder (first time: chmod +x tools/cad70_bridge.command).
cd "$(dirname "$0")" || exit 1

APP_DIR="$(cd .. && pwd)"

if [ -x "$APP_DIR/.venv/bin/python" ]; then
  PY="$APP_DIR/.venv/bin/python"
elif [ -x ".venv/bin/python" ]; then
  PY=".venv/bin/python"
else
  PY="python3"
fi

if ! "$PY" -c "import bleak" >/dev/null 2>&1; then
  echo "bleak が見つかりません。先に次の手順で入れてください:"
  echo "  cd \"$APP_DIR\""
  echo "  python3 -m venv .venv"
  echo "  source .venv/bin/activate"
  echo "  python -m pip install bleak"
  echo "（入れたら、このファイルをもう一度ダブルクリック）"
  read -r -p "Enter で閉じます..." _
  exit 1
fi

echo "CAD70 bridge を起動します（Ctrl+C で停止）。このターミナルは閉じないでください。"
echo "初回は macOS が Bluetooth の許可を求めます。許可しないと CAD70 が見つかりません。"
"$PY" cad70_bridge.py
status=$?
echo "bridge exited (code $status)"
read -r -p "Enter で閉じます..." _
exit "$status"
