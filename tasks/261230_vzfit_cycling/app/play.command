#!/bin/bash
# macOS 用ランチャー（Finder でダブルクリック起動）。
# 実行権限が外れている場合のみ chmod +x play.command、または右クリック →「開く」。
cd "$(dirname "$0")" || exit 1

URL="http://localhost:5173/"
WAITER_PID=""

open_browser() {
  if [ -d "/Applications/Google Chrome.app" ]; then
    open -a "Google Chrome" "$1"
  else
    open "$1"
  fi
}

check_server() {
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 1 "$URL" 2>/dev/null)"
  case "$code" in
    [2-4][0-9][0-9]) return 0 ;;
  esac
  return 1
}

cleanup() {
  if [ -n "$WAITER_PID" ]; then
    kill "$WAITER_PID" 2>/dev/null
    WAITER_PID=""
  fi
}

on_signal() {
  cleanup
  exit "$1"
}
trap cleanup EXIT
trap 'on_signal 130' INT
trap 'on_signal 143' TERM

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js が見つかりません。Node.js（^22.12.0 / ^24.0.0 / >=26.0.0）を入れてから、もう一度ダブルクリックしてください。"
  read -r -p "Enter で閉じます..." _
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "初回セットアップ: npm install"
  if ! npm install; then
    echo "npm install に失敗しました。ネット接続と Node.js を確認してください。"
    read -r -p "Enter で閉じます..." _
    exit 1
  fi
fi

if check_server; then
  echo "VZfit は既に起動中です。ブラウザを開きます..."
  open_browser "$URL"
  exit 0
fi

echo "VZfit を起動します... ブラウザは自動で開きます。"
echo "停止するには Ctrl+C を押すか、このターミナルを閉じてください。"
echo "CAD70 実測を使う場合は、別ターミナルで $(pwd)/tools/cad70_bridge.command を起動してください（無くてもデモ走行できます）。"

(
  trap - EXIT INT TERM
  ticks=0
  while [ "$ticks" -lt 120 ]; do
    sleep 0.5
    ticks=$((ticks + 1))
    if check_server; then
      open_browser "$URL"
      exit 0
    fi
  done
  echo "サーバーの応答を 60 秒待ちましたが確認できませんでした（ブラウザは手動で開いてください）。"
  exit 0
) &
WAITER_PID=$!

npm run dev
status=$?

cleanup
if [ "$status" -eq 130 ] || [ "$status" -eq 143 ]; then
  echo
  echo "VZfit を停止しました。"
  exit "$status"
fi
if [ "$status" -ne 0 ]; then
  echo
  echo "サーバーを起動できませんでした。ポート 5173 が他のアプリに使われていないか確認してください。"
fi
read -r -p "Enter で閉じます..." _
exit "$status"
