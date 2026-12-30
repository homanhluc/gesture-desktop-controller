"""Đoán trước cú bấm: báo sớm được bao lâu, sai bao nhiêu lần. So closingLevel của luật với đầu ra 'sắp chạm' của model."""
from evaluate import *
known = [d['name'] for d in DATA if d['name'] not in HELD]; D = [d for d in DATA if d['name'] in known]
def measure(sig, thr):
    leads, n, wrong, wasted, free, mins, early = [], 0, 0, 0, 0, 0, 0
    for d in D:
        t, x, s = d['t'], d['x'], sig[d['name']]; on = s >= thr; C = [c for c in LAB[d['name']]]; mins += sum(np.ptp(t[q]) for q in segments(t)) / 6e4
        busy = np.zeros(len(t), bool)
        for _, a, b, *_ in C: busy |= (t >= a - 250) & (t <= b + 100)
        point = x[:, POINT] > 0; wasted += (on & ~busy & point).sum(); free += (~busy & point).sum()
        start = np.flatnonzero(on & ~np.r_[False, on[:-1]]); wrong += sum(1 for i in start if not busy[i])
        for k, a, b, sure, *_ in C:
            if k or not sure: continue
            n += 1; w = np.flatnonzero((t >= a - 200) & (t < a) & on); leads.append(a - t[w[0]] if len(w) else 0)
    L = np.array(leads); return dict(n=n, any=(L > 0).mean(), l60=(L >= 60).mean(), l100=(L >= 100).mean(), wrong=wrong / mins, wasted=wasted / free, med=np.median(L[L > 0]) if (L > 0).any() else 0)
def show(name, m): print(f"{name:<22} báo trước được {100 * m['any']:.0f}%  sớm ≥60ms {100 * m['l60']:.0f}%  ≥100ms {100 * m['l100']:.0f}%  sớm giữa {m['med']:.0f}ms | báo hụt {m['wrong']:.1f} lần/phút, ghìm oan {100 * m['wasted']:.2f}% khung đang trỏ")
if __name__ == '__main__':
    rules = {d['name']: d['x'][:, 32] for d in D}
    for thr in (.05, .3, .5, .7): show(f'closingLevel ≥{thr}', measure(rules, thr))
    for kind in ('mlp', 'gru'):
        P = {k: v[:, 4] for k, v in predictions(kind).items()}; grid = [(thr, measure(P, thr)) for thr in np.geomspace(.01, .97, 40)]
        for thr0 in (.05, .3, .5, .7):
            m0 = measure(rules, thr0); thr, m = min(grid, key=lambda g: abs(g[1]['wrong'] - m0['wrong'])); show(f'{kind} ≥{thr:.2f} (≈{thr0})', m)
    print('-- cùng mức ghìm oan (% khung đang trỏ)'); sig = {'closingLevel': rules, **{k: {n: v[:, 4] for n, v in predictions(k).items()} for k in ('mlp', 'gru')}}
    for want in (.015, .03, .042):
        for name, P in sig.items(): thr, m = min(((q, measure(P, q)) for q in np.geomspace(.02, .97, 45)), key=lambda g: abs(g[1]['wasted'] - want)); show(f'{name} ≥{thr:.2f}', m)
    # Bấm luôn lúc 'sắp chạm' để giảm trễ thì bao nhiêu cú bấm oan (không có cú chạm nào, kể cả mập mờ, trong 250 ms sau đó)?
    for kind in ('mlp', 'gru'):
        P = {k: v[:, 4] for k, v in predictions(kind).items()}
        for thr in (.3, .5, .7, .85): m = measure(P, thr); print(f"{kind} bấm sớm ở ≥{thr}: sớm được {100 * m['any']:.0f}% số cú, bấm oan {m['wrong']:.1f} lần/phút")
