#!/bin/bash
# Đổi bố cục màn hình của rig X11 đang chạy, kể cả khi app đang mở (mô phỏng cắm/rút, đổi vị trí).
# Dùng, bên trong rig X11: tooling/rigs/x11-layout.sh "RộngxCao+X+Y RộngxCao+X+Y ..."  (màn đầu là primary; thiếu màn nào thì màn đó bị rút)
set -euo pipefail
args=(); i=0
for spec in $1; do
  size=${spec%%+*}; pos=${spec#*+}
  mode="gdc_$size"; w=${size%x*}; h=${size#*x}
  xrandr --query | grep -q " $mode " || xrandr --newmode "$mode" $(cvt "$w" "$h" 60 | sed -n 's/^Modeline "[^"]*" *//p') 2>/dev/null || true
  xrandr --addmode "DUMMY$i" "$mode" 2>/dev/null || true
  args+=(--output "DUMMY$i" --mode "$mode" --pos "${pos/+/x}"); [ $i = 0 ] && args+=(--primary)
  i=$((i + 1))
done
for ((; i < 4; i++)); do args+=(--output "DUMMY$i" --off); done
xrandr "${args[@]}"
