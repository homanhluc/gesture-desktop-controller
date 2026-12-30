#!/bin/bash
# Build và mở app trên desktop thật của bạn: ./run.sh
# Dừng khẩn cấp: nút Dừng trong app, menu ở khay hệ thống, hoặc Ctrl+C ở terminal này.
# Mỗi lần chạy đều ghi toạ độ tay và phản ứng của app (không có hình ảnh) vào tooling/recordings để tìm lỗi và huấn luyện.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")" && pwd)
cd "$ROOT/app"

command -v node >/dev/null || { echo "Chưa có Node.js. Cần bản 22.12 trở lên: https://nodejs.org"; exit 1; }
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1)' \
  || { echo "Node $(node -v) quá cũ, cần bản 22.12 trở lên."; exit 1; }

# Chỉ cài lại khi chưa có thư viện hoặc package-lock.json đã đổi.
if [ ! -f node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then npm ci; fi
node scripts/fetch-assets.mjs
npx electron-vite build --logLevel warn

# Dữ liệu đã ghi từ lúc thư mục tooling còn tên là harness.
RECORDINGS="$ROOT/tooling/recordings"
if [ -d "$ROOT/harness/recordings" ] && [ ! -e "$RECORDINGS" ]; then mv "$ROOT/harness/recordings" "$RECORDINGS"; fi

# Trên Wayland, cửa sổ app chạy qua XWayland để thanh trạng thái luôn nằm trên cùng; điều khiển chuột vẫn đi qua portal của Wayland.
[ "$(uname)" = Linux ] && set -- --ozone-platform=x11 "$@"
# Ctrl+C chỉ đóng app; script vẫn chạy tiếp để in báo cáo.
trap : INT
node_modules/.bin/electron . --record="$RECORDINGS" "$@" || true
node "$ROOT/tooling/analyze.mjs" || echo "Không phân tích được dữ liệu, file ghi vẫn nằm trong tooling/recordings."
