"""So model với luật hiện tại bằng cùng một cách chấm: cú chạm nhìn ra được khi biết cả trước lẫn sau. python evaluate.py [model...]"""
import sys, pickle, glob, numpy as np; from labels import *
DATA = load(); LAB = {d['name']: contacts(d) for d in DATA}
def events(t, p, on, off, hold):
    """Máy trạng thái y như engine: giữ đủ `hold` ms mới bấm, hai khung liên tiếp dưới mức nhả mới thả."""
    out, since, act, seen = [], None, False, 0; prev = -1e9
    for i, (T, v) in enumerate(zip(t, p)):
        if T - prev > 200: since, act = None, False
        if act:
            if v >= off: seen = i
            elif i - seen >= 2: act = False; since = None
        elif v >= on:
            since = T if since is None else since
            if T - since >= hold: act = True; seen = i; out.append(T)
        else: since = None
        prev = T
    return out
def score(ev, names, k=0):
    hit = lab = false = vague = dup = 0; lat = []; mins = 0; missed = []
    for d in DATA:
        if d['name'] not in names: continue
        mins += sum(np.ptp(d['t'][s]) for s in segments(d['t'])) / 6e4; C = [c for c in LAB[d['name']] if c[0] == k]; E = ev[d['name']]; used = set()
        for _, a, b, sure, *_ in C:
            mine = [e for e in E if a - 100 <= e <= b + 60]; used.update(mine)
            if sure:
                lab += 1; hit += bool(mine); dup += max(0, len(mine) - 1)
                if mine: lat.append(mine[0] - a)
                else: missed.append((d['name'], a, b))
            else: vague += len(mine)
        rest = [e for e in E if e not in used and not any(a - 150 <= e <= b + 100 for _, a, b, *_ in C)]; false += len(rest); vague += len([e for e in E if e not in used]) - len(rest)
    return dict(hit=hit, lab=lab, false=false, vague=vague, dup=dup, mins=mins, lat=np.percentile(lat, [25, 50, 75, 90]).round() if lat else None, missed=missed)
def line(name, s): return f"{name:<26} bắt {s['hit']}/{s['lab']} ({100 * s['hit'] / max(1, s['lab']):.0f}%)  nhầm rõ {s['false']} ({s['false'] / s['mins']:.2f}/phút)  ở chỗ mập mờ {s['vague']}  đứt {s['dup']}  trễ p25/50/75/90 {s['lat']}"
def rule(g='Pinch'): return {d['name']: [b[0] for b in d['begins'] if b[1] == g] for d in DATA}
def predictions(kind): return {k: v for f in glob.glob(f'{HERE}/pred-{kind}-*.pkl') for k, v in pickle.load(open(f, 'rb')).items()}
if __name__ == '__main__':
    known = [d['name'] for d in DATA if d['name'] not in HELD]
    for title, names in ((f'{len(known)} bản ghi, mỗi bản được test bằng model chưa thấy nó', known), (f'{len(HELD)} bản ghi để riêng, không train', HELD)):
        print('==', title); r = score(rule(), names); print(line('luật hiện tại', r)); base = r['false'] + r['vague']
        for kind in sys.argv[1:]:
            P = predictions(kind); T = {d['name']: d['t'] for d in DATA}
            for hold in (0, 30):
                grid = [(on, score({n: events(T[n], P[n][:, 0], on, on * .5, hold) for n in names}, names)) for on in np.arange(.2, .97, .05)]
                if names is HELD or hold == 30: grid = [g for g in grid if abs(g[0] - .7) < .01 or abs(g[0] - .85) < .01] if names is HELD else grid
                same = min(grid, key=lambda g: (abs(g[1]['false'] + g[1]['vague'] - base), -g[1]['hit'])); print(line(f'{kind} giữ {hold}ms ngưỡng {same[0]:.2f}', same[1]))
                if names is not HELD: print('     đường cong:', ' '.join(f"{on:.2f}:{s['hit']}/{s['false']}+{s['vague']}" for on, s in grid[::2]))
