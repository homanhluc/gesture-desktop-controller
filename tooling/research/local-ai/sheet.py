from labels import HERE; import json; from PIL import Image, ImageDraw
V = json.load(open(HERE + '/missed-view.json')); V.sort(key=lambda v: v['why']); W, H, C = 330, 150, 5; COL = [(220, 30, 30), (30, 150, 60), (40, 80, 220), (150, 150, 150)]; BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 13, 17, 0], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]]
for part in range(2):
    items = V[part * 40:(part + 1) * 40]; im = Image.new('RGB', (W * C, H * ((len(items) + C - 1) // C)), 'white'); d = ImageDraw.Draw(im)
    for n, v in enumerate(items):
        ox, oy = n % C * W, n // C * H; d.rectangle([ox, oy, ox + W - 2, oy + H - 2], outline=(200, 200, 200)); d.text((ox + 3, oy + 1), f"{v['name']}@{v['a'] / 1000:.1f} {v['why']}"[:54], fill=(0, 0, 0)); span = v['b'] - v['a'] + 900; X = lambda t: ox + 4 + (t + 500) / span * 125; Y = lambda g: oy + H - 6 - min(1.1, g) / 1.1 * (H - 24)
        for t in (0, v['b'] - v['a']): d.line([X(t), oy + 14, X(t), oy + H - 4], fill=(225, 200, 120))
        d.line([X(-500), Y(.25), X(span - 500), Y(.25)], fill=(230, 230, 230))
        for k in (3, 2, 1, 0): d.line([(X(r[0]), Y(r[1 + k])) for r in v['trace']], fill=COL[k], width=2 if k == 0 else 1)
        for j, h in enumerate(v['hands']):
            xs, ys = [p[0] for p in h], [p[1] for p in h]; s = 62 / max(max(xs) - min(xs), (max(ys) - min(ys)) * .55, 1e-3); bx, by = ox + 134 + j * 65, oy + 18
            for i, chain in enumerate(BONES): d.line([(bx + (h[q][0] - min(xs)) * s, by + (h[q][1] - min(ys)) * s) for q in chain], fill=(220, 30, 30) if i == 0 else (40, 80, 220) if i == 1 else (170, 170, 170), width=2 if i < 2 else 1)
    im.save(f'{HERE}/missed-{part}.png')
