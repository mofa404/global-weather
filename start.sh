#!/usr/bin/env sh
# 本地预览：./start.sh [端口]
# 会同时提供静态页面和 /api/photon 中文地名代理
cd "$(dirname "$0")" || exit 1
PORT="${1:-8080}"
exec python3 server.py "$PORT"
