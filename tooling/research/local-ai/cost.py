"""Ghìm con trỏ: so ở cùng TỔNG lượng ghìm khi đang trỏ mà không có cú bấm chắc chắn nào, kể cả lúc ngón trỏ nằm sát ngón cái."""
from evaluate import *
G = predictions('gru'); M = predictions('mlp')
def signal(kind, d, thr):
    if kind == 'hiện tại': return d['x'][:, 32]
    p = (G if kind == 'gru' else M)[d['name']]; return np.clip(np.maximum(p[:, 4], p[:, 0]) / thr, 0, 1)
def cost(kind, thr=1):
    total = n = 0
    for d in DATA:
        t, x = d['t'], d['x']; free = x[:, POINT] > 0
        for k, a, b, sure, *_ in LAB[d['name']]:
            if sure: free &= ~((t >= a - 300) & (t <= b + 100))
        for e, name in d['begins']:
            if name in K: free &= ~((t >= e - 300) & (t <= e + 100))
        total += signal(kind, d, thr)[free].sum(); n += free.sum()
    return total / n
def drift(kind, thr=1, back=0):
    out = []
    for d in DATA:
        t, x = d['t'], d['x']; g, h = x[:, 1], x[:, PALM]; P = np.stack([x[:, 19] * h, x[:, 20] * h], 1); c = signal(kind, d, thr)
        for e, name in d['begins']:
            if name != 'Pinch': continue
            i = np.searchsorted(t, e); w = np.flatnonzero((t >= e - 450) & (t <= e))
            if len(w) < 5 or t[w[-1]] - t[w[0]] < 250: continue
            top, low = g[w].max(), g[w[-1]]; s = np.flatnonzero(g[w] >= low + .8 * (top - low))[-1]; held = np.r_[[[0, 0]], np.cumsum(np.diff(P[w], axis=0) * (1 - c[w[1:]])[:, None], 0)]; end = np.array([np.interp(e - back, t[w], held[:, j]) for j in (0, 1)]); out.append(np.hypot(*(end - held[s])) / h[i])
    return np.percentile(out, [50, 75, 90]).round(3)
c0 = cost('hiện tại'); print(f'luật hiện tại: ghìm {100 * c0:.1f}% lượng di chuyển lúc không bấm, lệch lúc bấm {drift("hiện tại")}; kèm tua 100/150 ms: {drift("hiện tại", 1, 100)} {drift("hiện tại", 1, 150)}')
for kind in ('mlp', 'gru'):
    for want in (c0, 2 * c0): thr = min(np.geomspace(.02, 60, 90), key=lambda q: abs(cost(kind, q) - want)); print(f'{kind} @{thr:.2f}: ghìm {100 * cost(kind, thr):.1f}%, lệch {drift(kind, thr)}, kèm tua 150 ms {drift(kind, thr, 150)}')
