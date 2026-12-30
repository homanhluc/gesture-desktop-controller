#!/bin/bash
# Desktop X11 ảo: Xorg thật (driver dummy) với 3 màn hình lệch nhau, một màn dọc.
# Không cần root, không đụng tới desktop đang dùng. Dùng: tooling/rigs/x11.sh <lệnh...>, ví dụ lệnh là "node tooling/e2e/run.mjs".
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); CACHE="$HERE/../.cache"; export GDC_RIG=x11

# Tách khỏi phiên đang dùng. Chỉ bỏ biến WAYLAND_DISPLAY là chưa đủ: GTK vẫn tự tìm thấy socket wayland-0
# trong XDG_RUNTIME_DIR và mở cửa sổ lên desktop thật, icon khay thì đi qua D-Bus của phiên thật,
# còn dịch vụ khoá thì đọc kho mật khẩu trong HOME thật.
if [ "${1:-}" != "--inner" ]; then
  RUN=$(mktemp -d); mkdir -p "$RUN"/{home/.config,run}; chmod 700 "$RUN/run"; trap 'rm -rf --one-file-system "$RUN"' EXIT
  # Hai rig chạy cùng lúc thì mỗi cái một số màn hình.
  N=77; while [ -e "/tmp/.X$N-lock" ] || [ -e "/tmp/.X11-unix/X$N" ]; do N=$((N + 1)); done
  # DISPLAY phải đúng từ trước khi D-Bus chạy, vì các dịch vụ nó tự bật thừa hưởng biến này.
  env -i HOME="$RUN/home" XDG_RUNTIME_DIR="$RUN/run" XDG_CONFIG_HOME="$RUN/home/.config" XDG_DATA_HOME="$RUN/home/.local/share" XDG_CACHE_HOME="$RUN/home/.cache" \
    PATH="$PATH" LANG=C.UTF-8 GDK_BACKEND=x11 QT_QPA_PLATFORM=xcb GIO_USE_VFS=local NO_AT_BRIDGE=1 GDC_RIG=x11 GDC_RIG_DISPLAY=":$N" DISPLAY=":$N" \
    ${GDC_LAYOUT:+GDC_LAYOUT="$GDC_LAYOUT"} ${GDC_APP:+GDC_APP="$GDC_APP"} dbus-run-session -- "$HERE/x11.sh" --inner "$@"
  exit $?
fi
shift
DRIVER="$CACHE/dummy/usr/lib/xorg/modules/drivers/dummy_drv.so"
if [ ! -f "$DRIVER" ]; then
  mkdir -p "$CACHE/dummy"
  (cd "$CACHE" && apt-get download xserver-xorg-video-dummy >/dev/null && dpkg-deb -x xserver-xorg-video-dummy_*.deb dummy && rm -f xserver-xorg-video-dummy_*.deb)
fi

RUN=$(mktemp -d); XPID=""
trap '[ -n "$XPID" ] && kill "$XPID" 2>/dev/null; rm -rf "$RUN"' EXIT
cat > "$RUN/xorg.conf" <<CONF
Section "Files"
  ModulePath "$CACHE/dummy/usr/lib/xorg/modules"
  ModulePath "/usr/lib/xorg/modules"
EndSection
Section "ServerFlags"
  Option "AutoAddDevices" "false"
  Option "DontVTSwitch" "true"
EndSection
Section "Device"
  Identifier "dummy"
  Driver "dummy"
  VideoRam 300000
EndSection
Section "Screen"
  Identifier "screen"
  Device "dummy"
  DefaultDepth 24
  SubSection "Display"
    Depth 24
    Virtual 8000 8000
  EndSubSection
EndSection
CONF
/usr/lib/xorg/Xorg "$DISPLAY" -config "$RUN/xorg.conf" -noreset -nolisten tcp -logfile "$RUN/xorg.log" -novtswitch -sharevts vt7 >"$RUN/out.log" 2>&1 &
XPID=$!
export XDG_SESSION_TYPE=x11
for _ in $(seq 50); do xrandr --query >/dev/null 2>&1 && break; sleep 0.1; done
kill -0 "$XPID" 2>/dev/null || { echo "[rig] Xorg không khởi động được:"; tail -5 "$RUN/out.log"; exit 1; }

# Bố cục mặc định: laptop dưới, màn ngoài ngay trên, màn dọc bên phải và cao hơn hẳn.
"$HERE/x11-layout.sh" "${GDC_LAYOUT:-1920x1200+0+1634 1920x1080+0+554 1080x1920+1920+0}"
"$@"
