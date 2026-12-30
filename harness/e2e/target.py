#!/usr/bin/env python3
"""Phủ kín desktop ảo bằng cửa sổ GTK và in ra mọi sự kiện chuột, phím mà ứng dụng thật nhận được (JSON từng dòng)."""
import json, os, re, subprocess, time
import gi
gi.require_version('Gdk', '3.0')
gi.require_version('Gtk', '3.0')
from gi.repository import Gdk, GLib, Gtk

def emit(type, **data):
    try:
        print(json.dumps({'type': type, 'at': int(time.time() * 1000), **data}), flush=True)
    except BrokenPipeError:
        os._exit(0)

BUTTONS = {Gdk.EventType.BUTTON_PRESS: 'press', Gdk.EventType.BUTTON_RELEASE: 'release', Gdk.EventType._2BUTTON_PRESS: 'double'}
STEPS = {Gdk.ScrollDirection.UP: (0, -1), Gdk.ScrollDirection.DOWN: (0, 1), Gdk.ScrollDirection.LEFT: (-1, 0), Gdk.ScrollDirection.RIGHT: (1, 0)}

def cover(display, index, g):
    window = Gtk.Window(title=f'target-{index}')
    window.set_decorated(False)
    # Bỏ mặt nạ HINT: có nó thì X11 chỉ báo một lần di chuyển rồi im.
    window.add_events(Gdk.EventMask.ALL_EVENTS_MASK & ~Gdk.EventMask.POINTER_MOTION_HINT_MASK)
    at = lambda e: {'x': round(g.x + e.x, 1), 'y': round(g.y + e.y, 1), 'monitor': index}
    def on_button(_, e):
        emit(BUTTONS.get(e.type, 'other'), button=e.button, **at(e))
        return True
    def on_scroll(_, e):
        ok, dx, dy = e.get_scroll_deltas()
        dx, dy = (dx, dy) if ok else STEPS.get(e.direction, (0, 0))
        emit('scroll', dx=round(dx, 3), dy=round(dy, 3), **at(e))
        return True
    window.connect('button-press-event', on_button)
    window.connect('button-release-event', on_button)
    window.connect('scroll-event', on_scroll)
    window.connect('motion-notify-event', lambda _, e: emit('motion', **at(e)) or True)
    window.connect('key-press-event', lambda _, e: emit('key', name=Gdk.keyval_name(e.keyval), ctrl=bool(e.state & Gdk.ModifierType.CONTROL_MASK), shift=bool(e.state & Gdk.ModifierType.SHIFT_MASK)) or True)
    if type(display).__name__ == 'X11Display':
        window.move(g.x, g.y); window.resize(g.width, g.height)
    else:
        window.fullscreen_on_monitor(display.get_default_screen(), index)
    window.show_all()
    # GTK gộp các sự kiện di chuyển theo nhịp vẽ; tắt đi để thấy đúng từng bước con trỏ.
    window.get_window().set_event_compression(False)
    if index == 0: window.present()

display = Gdk.Display.get_default()
# Chốt chặn cuối: phủ nhầm desktop thật của người dùng thì tệ hơn nhiều so với một bài kiểm thử hỏng.
backend, rig = type(display).__name__, os.environ.get('GDC_RIG')
is_virtual = (rig == 'x11' and 'X11' in backend and display.get_name() == os.environ.get('GDC_RIG_DISPLAY')) or (rig == 'wayland' and display.get_name() == 'wayland-rig')
if not is_virtual:
    raise SystemExit(f'Không mở: đang nối tới {backend} {display.get_name()}, không phải desktop ảo')
if rig == 'x11':
    # GDK 3 không thấy đủ màn của Xorg dummy, nên phủ một cửa sổ lên cả desktop.
    root = Gdk.Rectangle()
    root.width, root.height = map(int, re.search(r'current (\d+) x (\d+)', subprocess.run(['xrandr', '--query'], capture_output=True, text=True, check=True).stdout).groups())
    areas = [root]
else:
    areas = [display.get_monitor(i).get_geometry() for i in range(display.get_n_monitors())]
for i, area in enumerate(areas): cover(display, i, area)
GLib.timeout_add(300, lambda: emit('ready', areas=[[a.x, a.y, a.width, a.height] for a in areas], backend=type(display).__name__))
Gtk.main()
