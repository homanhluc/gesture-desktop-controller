"""Ở cùng ngân sách báo nhầm của luật: model bắt được bao nhiêu? Và ghép model với luật thì sao? Ngưỡng chọn ngay trên dữ liệu test, tức là đã ưu ái model."""
import json; from evaluate import *
known = [d['name'] for d in DATA if d['name'] not in HELD]; T = {d['name']: d['t'] for d in DATA}; R = score(rule(), known); print(line('luật hiện tại', R)); rng = np.random.default_rng(0)
json.dump(R['missed'] + score(rule(), HELD)['missed'], open(HERE + '/missed.json', 'w'))
per = lambda ev: np.array([[(s := score({n: ev[n] for n in [name]}, [name]))['hit'], s['lab']] for name in known])
base = per(rule())
for kind in ('mlp', 'gru', 'raw'):
    P = predictions(kind)
    for hold in (0, 30):
        best = None
        for on in 1 - np.geomspace(.3, .0004, 36):
            ev = {n: events(T[n], P[n][:, 0], on, on * .5, hold) for n in known}; s = score(ev, known)
            if s['false'] + s['vague'] <= R['false'] + R['vague'] and (best is None or s['hit'] > best[1]['hit']): best = (on, s, ev)
        if not best: print(kind, hold, 'không có ngưỡng nào đủ ít báo nhầm'); continue
        q = per(best[2]); boot = [100 * (q[i, 0].sum() - base[i, 0].sum()) / base[i, 1].sum() for i in rng.integers(0, len(known), (2000, len(known)))]; print(line(f'{kind} giữ {hold} @{best[0]:.4f}', best[1]), ' chênh so với luật, khoảng 95%:', np.percentile(boot, [2.5, 97.5]).round(1))
    # Ghép: luật, cộng thêm những cú model rất chắc mà luật không nhận.
    row = []
    for on in (.9, .95, .98, .99, .995):
        extra = {n: events(T[n], P[n][:, 0], on, on * .5, 30) for n in known}; ev = {n: sorted(rule()[n] + [e for e in extra[n] if not any(abs(e - r) < 350 for r in rule()[n])]) for n in known}; s = score(ev, known); row.append(f"{on}: +{s['hit'] - R['hit']} đúng, +{s['false'] - R['false']} nhầm rõ, +{s['vague'] - R['vague']} mập mờ")
    print('   luật HOẶC', kind, '|', ' | '.join(row)); row = []
    for lo in (.02, .05, .1, .2, .3):
        ev = {n: [e for e in rule()[n] if P[n][np.searchsorted(T[n], e), 0] >= lo] for n in known}; s = score(ev, known); row.append(f"{lo}: {s['hit'] - R['hit']} đúng, {s['false'] - R['false']} nhầm rõ, {s['vague'] - R['vague']} mập mờ")
    print('   luật VÀ', kind, '|', ' | '.join(row))
