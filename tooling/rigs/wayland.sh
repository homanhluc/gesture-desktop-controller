#!/bin/bash
# Desktop Wayland ảo: GNOME Shell thật chạy headless với 3 màn hình, portal và PipeWire riêng.
# HOME, D-Bus, runtime dir đều tách khỏi phiên đang dùng. Dùng: tooling/rigs/wayland.sh <lệnh...>, ví dụ lệnh là "node tooling/e2e/run.mjs".
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)

if [ "${1:-}" != "--inner" ]; then
  free=$(($(cat /proc/sys/fs/inotify/max_user_instances) - $(find /proc/[0-9]*/fd -lname 'anon_inode:inotify' 2>/dev/null | wc -l)))
  [ "$free" -ge 15 ] || { echo "[rig] chỉ còn $free inotify instance trống, GNOME sẽ treo. Đóng bớt IDE rồi chạy lại."; exit 75; }
  RUN=$(mktemp -d); mkdir -p "$RUN"/{home/.config,run}; chmod 700 "$RUN/run"
  # Dịch vụ D-Bus tự kích hoạt không phải con của script này: tìm theo biến môi trường chúng thừa hưởng.
  cleanup() {
    for sig in TERM KILL; do
      for p in /proc/[0-9]*; do grep -qsz "^GDC_RIG_DIR=$RUN$" "$p/environ" 2>/dev/null && kill -$sig "${p#/proc/}" 2>/dev/null; done
      sleep 0.5
    done
    fusermount3 -uz "$RUN/run/doc" 2>/dev/null; fusermount3 -uz "$RUN/run/gvfs" 2>/dev/null; rm -rf "$RUN" 2>/dev/null
  }
  trap cleanup EXIT
  env -i HOME="$RUN/home" XDG_RUNTIME_DIR="$RUN/run" XDG_CONFIG_HOME="$RUN/home/.config" XDG_DATA_HOME="$RUN/home/.local/share" \
    XDG_CACHE_HOME="$RUN/home/.cache" XDG_CURRENT_DESKTOP=ubuntu:GNOME XDG_SESSION_TYPE=wayland PATH="$PATH" LANG=C.UTF-8 GIO_USE_VFS=local \
    GDC_RIG=wayland GDC_RIG_DIR="$RUN" GDC_MONITORS="${GDC_MONITORS:-1920x1200 1920x1080 1080x1920}" ${GDC_APP:+GDC_APP="$GDC_APP"} ${GDC_RIG_ENV:-} \
    dbus-run-session -- "$HERE/wayland.sh" --inner "$@" 2> >(grep -vE 'dbus-daemon|^\s*$' >&2)
  exit $?
fi

shift
log() { echo "$GDC_RIG_DIR/$1.log"; }
pipewire >"$(log pipewire)" 2>&1 &
sleep 0.4
wireplumber >"$(log wireplumber)" 2>&1 &
monitors=(); for m in $GDC_MONITORS; do monitors+=(--virtual-monitor "$m"); done
gnome-shell --headless --unsafe-mode --wayland-display=wayland-rig "${monitors[@]}" >"$(log shell)" 2>&1 &
shell_eval() { gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Eval "$1" 2>/dev/null; }
# Rig không có systemd nên bước "chờ dịch vụ X11 của phiên" không bao giờ xong và Xwayland treo: báo xong ngay.
READY='Main.wm._startX11Services = (task) => task.return_boolean(true); Main.overview.hide(); 1'
for _ in $(seq 100); do shell_eval "$READY" | grep -q true && break; sleep 0.2; done
export WAYLAND_DISPLAY=wayland-rig
export DISPLAY=$(shell_eval 'imports.gi.GLib.getenv("DISPLAY")' | grep -o ':[0-9]*' | head -1)
export XAUTHORITY=$(ls "$XDG_RUNTIME_DIR"/.mutter-Xwaylandauth.* 2>/dev/null | head -1)
"$@"
