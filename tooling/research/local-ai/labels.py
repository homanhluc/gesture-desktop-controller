"""Nhãn chạm suy từ cả trước lẫn sau: mỗi lần khoảng cách ngón - ngón cái lõm xuống rồi mở lại. Không nhìn đầu ra của engine."""
import json, glob, os, numpy as np
# Toạ độ tay và model đã train nằm ngoài git. HELD là hai bản ghi để riêng, không train và không dùng để chỉnh luật.
HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../.cache/local-ai'); HELD = ('2026-12-30T12-51-49', '2026-12-30T13-04-03')
K = ['Pinch', 'Pinch_Middle', 'Pinch_Ring', 'Pinch_Pinky']
GAP, REACH, G2, G3 = slice(1, 5), slice(5, 9), slice(9, 13), slice(13, 17); CX, CY = 17, 18; VIC, OPEN = 26, 27; PALM = 29; POINT, READY = 30, 31; WORLD = slice(33, 96)
ALONE = .6
def load():
    out = []
    for f in sorted(glob.glob(HERE + '/data/*.json')):
        d = json.load(open(f)); r = np.array(d['rows'], dtype=np.float64); d['x'] = r; d['t'] = r[:, 0]; out.append(d)
    return out
def segments(t, gap=200):
    cut = np.flatnonzero(np.diff(t) > gap) + 1; return np.split(np.arange(len(t)), cut)
def median3(v):
    if len(v) < 3: return v
    p = np.pad(v, 1, mode='edge'); return np.median(np.stack([p[:-2], p[1:-1], p[2:]]), 0)
def valleys(g):
    """Cực tiểu và độ sâu của nó theo hai phía (persistence): thung lũng nông hơn nhập vào thung lũng sâu hơn."""
    n = len(g); order = np.argsort(g, kind='stable'); comp = -np.ones(n, int); info = {}; out = []
    def find(i):
        while comp[i] != i: comp[i] = comp[comp[i]]; i = comp[i]
        return i
    for i in order:
        near = [find(j) for j in (i - 1, i + 1) if 0 <= j < n and comp[j] >= 0]; near = list(dict.fromkeys(near)); comp[i] = i
        if not near: info[i] = [i, i, i]; continue
        near.sort(key=lambda r: g[info[r][0]]); root = near[0]; comp[i] = root; info[root][1] = min(info[root][1], i); info[root][2] = max(info[root][2], i)
        for other in near[1:]:
            out.append((info[other][0], g[i] - g[info[other][0]])); comp[other] = root; info[root][1] = min(info[root][1], info[other][1]); info[root][2] = max(info[root][2], info[other][2])
    root = find(order[0]); m = info[root][0]; out.append((m, max(0.0, min(g[:m + 1].max(), g[m:].max()) - g[m]))); return out
def palm_speed(X, T):
    # Đổi về cùng thước đo trước khi trừ: cỡ lòng bàn tay dao động vài phần trăm mỗi khung.
    p = X[:, PALM]; cx, cy = X[:, CX] * p, X[:, CY] * p; v = np.zeros(len(X)); v[1:] = np.hypot(np.diff(cx), np.diff(cy)) / p[1:] / (np.maximum(np.diff(T), 1) / 1000); return v
def contacts(d):
    """Trả về danh sách (ngón, t đầu, t cuối, chắc chắn?, đáy, độ sâu). Không chắc thì không tính vào bên nào."""
    x, t = d['x'], d['t']; res = []
    for seg in segments(t):
        if len(seg) < 6: continue
        X, T = x[seg], t[seg]; G = np.stack([median3(X[:, 1 + k]) for k in range(4)], 1); raw = X[:, GAP]; R = X[:, REACH]
        v = palm_speed(X, T)
        for k in range(4):
            for m, depth in valleys(G[:, k]):
                low = G[m, k]
                if low > .33 or depth < .08: continue
                level = min(.34, low + .45 * depth); a = m
                while a > 0 and G[a - 1, k] <= level: a -= 1
                b = m
                while b + 1 < len(seg) and G[b + 1, k] <= level: b += 1
                dur = T[b] - T[a] + (T[a] - T[a - 1] if a else 33); others = [o for o in range(4) if o != k]
                pre = np.flatnonzero((T >= T[a] - 250) & (T <= T[a] + 60)); speed = np.median(v[max(a - 2, 0):a + 3]); bend = max(np.ptp(R[pre, o]) for o in others) if len(pre) > 1 else 1
                inside = slice(a, b + 1); nearest = np.mean([all(raw[i, o] > raw[i, k] - .05 for o in others) for i in range(a, b + 1)]); reach = np.median(R[inside, k]); relaxed = np.median(np.min(R[inside][:, others], 1)); ready = X[inside, READY].mean()
                sure = low <= .24 and depth >= .15 and dur >= 60 and a > 0 and b + 1 < len(seg) and speed <= 3 and bend <= .45 and nearest >= .6 and reach >= .82 and ready > .9 and (k == 0 or relaxed > .9)
                # Cả bàn tay cùng khép không phải cú chạm: ba khoảng cách kia rơi gần bằng khoảng cách của ngón này.
                back = np.flatnonzero((T >= T[a] - 250) & (T <= T[a])); fall = lambda o: max(0.0, G[back, o].max() - G[m, o]); alone = np.mean([fall(o) for o in others]) / max(fall(k), .05); sure = sure and alone <= ALONE
                res.append((k, T[a], T[b], bool(sure), low, depth, dur, speed, bend))
    return res
if __name__ == '__main__':
    tot = np.zeros((4, 2), int); mins = 0
    for d in load():
        c = contacts(d); n = [[sum(1 for q in c if q[0] == k and q[3] == s) for s in (True, False)] for k in range(4)]; tot += np.array(n); m = sum(np.ptp(d['t'][s]) for s in segments(d['t'])) / 6e4; mins += m
        print(d['name'], f'{m:.1f} phút có tay', 'chắc/không chắc', n, 'engine', {g: sum(1 for b in d['begins'] if b[1] == g) for g in K})
    print('TỔNG', f'{mins:.1f} phút', tot.tolist())
