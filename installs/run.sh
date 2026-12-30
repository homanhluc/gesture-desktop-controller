#!/bin/bash
# Mở app trên desktop thật của bạn và ghi lại toạ độ tay để tìm lỗi: ./installs/run.sh. Cách làm nằm trong run.mjs.
# Muốn dùng như bản cài đặt, không ghi gì: ./installs/run-prod.sh
command -v node >/dev/null || { echo "Chưa có Node.js. Cần bản 22.12 trở lên: https://nodejs.org"; exit 1; }
if [ "${1:-}" = --no-record ]; then shift; else set -- --record "$@"; fi
exec node "$(dirname "$0")/run.mjs" "$@"
