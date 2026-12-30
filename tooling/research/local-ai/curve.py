from evaluate import *
known = [d['name'] for d in DATA if d['name'] not in HELD]; T = {d['name']: d['t'] for d in DATA}; R = score(rule(), known); B = R['false'] + R['vague']
for kind in ('mlp12', 'mlp25', 'mlp50', 'mlp'):
    P = predictions(kind); best = max((s for on in 1 - np.geomspace(.6, .0004, 44) if (s := score({n: events(T[n], P[n][:, 0], on, on * .5, 30) for n in known}, known))['false'] + s['vague'] <= B), key=lambda s: s['hit'], default=None); print(kind, line('', best) if best else 'không có')
