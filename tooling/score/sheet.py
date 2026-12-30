"""Vẽ nhiều ca vào một ảnh để lướt nhanh. Đọc JSON từ stdin, chỉ cases.mjs gọi. Dùng: sheet.py <file.png>"""
import json, sys
from PIL import Image, ImageDraw, ImageFont

COLUMNS, WIDTH, HEIGHT = 4, 380, 170
FINGERS = [('trỏ', '#d62728'), ('giữa', '#1f77b4'), ('áp út', '#2ca02c'), ('út', '#9467bd')]
PHASES = {'move': '#dddddd', 'pressed': '#d62728', 'dragging': '#8c1a1b', 'switching': '#2ca02c', 'scrolling': '#ff9900', 'paused': '#111111'}

data = json.load(sys.stdin)
cells, axis = data['cells'], data['axis']
image = Image.new('RGB', (COLUMNS * WIDTH, max(1, -(-len(cells) // COLUMNS)) * HEIGHT + 18), 'white')
draw = ImageDraw.Draw(image)
try:
    font = ImageFont.truetype('DejaVuSans.ttf', 10)
except OSError:
    font = ImageFont.load_default(11)

x = 6
for name, color in FINGERS:
    draw.text((x, 2), f'{axis["name"]} {name}', fill=color, font=font); x += 110
draw.text((x, 2), 'vạch trên: bản nay, vạch dưới: bản mốc (đỏ nhấn, xanh lá đổi app, cam cuộn). Đường xám ngang: ' + axis['note'], fill='black', font=font)

for n, cell in enumerate(cells):
    left, top = n % COLUMNS * WIDTH, n // COLUMNS * HEIGHT + 18
    high, low = top + 30, top + HEIGHT - 14
    at_x = lambda t: left + 6 + (t + data['before']) / (data['before'] + data['after']) * (WIDTH - 12)
    at_y = lambda value: low - (min(max(value, axis['from']), axis['to']) - axis['from']) / (axis['to'] - axis['from']) * (low - high)
    draw.rectangle([left, top, left + WIDTH - 1, top + HEIGHT - 1], outline='#cccccc')
    draw.line([(at_x(-data['before']), at_y(axis['mark'])), (at_x(data['after']), at_y(axis['mark']))], fill='#999999')
    draw.line([(at_x(0), high), (at_x(0), low)], fill='#bbbbbb')
    for finger, (_, color) in reversed(list(enumerate(FINGERS))):
        points = [(at_x(p['t']), at_y(p['values'][finger])) for p in cell['path']]
        for a, b in zip(points, points[1:]):
            draw.line([a, b], fill=color, width=2 if finger == 0 else 1)
        for px, py in points:
            draw.ellipse([px - 1.5, py - 1.5, px + 1.5, py + 1.5], fill=color)
    for spans, y in ((cell['now'], high - 9), (cell['base'], low + 4)):
        for span in spans:
            if span['phase'] in PHASES:
                draw.rectangle([at_x(span['from']), y, max(at_x(span['to']), at_x(span['from']) + 2), y + 5], fill=PHASES[span['phase']])
    draw.text((left + 4, top + 3), cell['title'], fill='black', font=font)
image.save(sys.argv[1])
