"""So luật chạm hiện tại với các cách ra quyết định theo xác suất, trên bản ghi tay thật: từng khung hình, hai khung hình liền, CUSUM, và HMM hai trạng thái.
Nhãn suy từ hình học, nhìn cả trước lẫn sau, không nhìn engine. Chấm chéo: hệ số và ngưỡng chỉ chọn trên bản ghi khác với bản đang chấm."""
import json, math, os, sys
import numpy as np

CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../.cache/sequential/frames.json')
T, S, G0, G1, R0, R1, SPREAD, FLAT, CX, CY, READY, NEW, ON, BAD, BEND, PX, PY = range(17)
FOLDS, BREAK_MS, CAP = 5, 200, 8.0
NEAR_BEFORE, NEAR_AFTER = 150, 100  # báo trong khoảng này quanh cú chạm thì tính là của cú chạm đó
WORTH = 5                           # hơn luật ít nhất chừng này điểm phần trăm mới đáng đổi
EARLY_MS = 100                      # nhả sớm hơn lúc ngón thật sự mở chừng này là làm rơi thứ đang giữ


def palms(x, i, j):
    """Tâm bàn tay đi bao xa giữa khung `i` và `j`, chia cho cùng một cỡ lòng bàn tay: cỡ này dao động vài phần trăm mỗi khung."""
    return np.hypot((x[j, CX] - x[i, CX]) / x[j, PX], (x[j, CY] - x[i, CY]) / x[j, PY])


def median3(v):
    p = np.pad(v, 1, mode='edge')
    return np.median(np.stack([p[:-2], p[1:-1], p[2:]]), 0)


def valleys(g):
    """Cực tiểu và độ sâu theo hai phía: đáy nông nhập vào đáy sâu hơn."""
    n, comp, info, out = len(g), -np.ones(len(g), int), {}, []
    def find(i):
        while comp[i] != i: i = comp[i]
        return i
    for i in np.argsort(g, kind='stable'):
        near = sorted({find(j) for j in (i - 1, i + 1) if 0 <= j < n and comp[j] >= 0}, key=lambda r: g[info[r]])
        comp[i] = i
        if not near: info[i] = i; continue
        comp[i] = near[0]
        for other in near[1:]:
            out.append((info[other], g[i] - g[info[other]])); comp[other] = near[0]
    m = int(np.argmin(g))
    return out + [(m, max(0.0, min(g[:m + 1].max(), g[m:].max()) - g[m]))]


def contacts(x):
    """(khung đầu, khung cuối, chắc chắn?) của từng cú khép một ngón vào ngón cái. Không chắc thì không tính vào bên nào."""
    g, t, out = median3(np.minimum(x[:, G0], x[:, G1])), x[:, T], []
    for m, depth in valleys(g):
        if g[m] > .33 or depth < .08: continue
        level = min(.34, g[m] + .45 * depth); a = b = m
        while a > 0 and g[a - 1] <= level: a -= 1
        while b + 1 < len(g) and g[b + 1] <= level: b += 1
        inside = slice(a, b + 1)
        near = np.arange(max(a - 2, 0), min(a + 3, len(g))); speed = palms(x, near[:-1], near[1:]) / np.maximum(np.diff(t[near]), 1) * 1000
        sure = g[m] <= .24 and depth >= .15 and t[b] - t[a] >= 60 and a > 0 and b + 1 < len(g) and np.median(speed) <= 1.5 \
            and np.median(x[inside, R0]) >= .85 and np.median(x[inside, R1]) >= .75 and np.median(x[inside, FLAT]) <= 1.05 and x[inside, READY].mean() > .9
        out.append((a, b, bool(sure)))
    return out


def features(x):
    """Chỉ dùng khung hình hiện tại và trước đó."""
    t, g = x[:, T], np.minimum(x[:, G0], x[:, G1])
    def ago(v, ms):
        return v[np.searchsorted(t, t - ms)]
    peak = np.array([g[np.searchsorted(t, t[i] - 300):i + 1].max() for i in range(len(t))])
    low = np.array([g[np.searchsorted(t, t[i] - 400):i + 1].min() for i in range(len(t))])
    move = palms(x, np.searchsorted(t, t - 140), np.arange(len(t)))
    f = np.stack([g, x[:, G0], x[:, G1], g - ago(g, 40), g - ago(g, 80), peak - g, g - low, x[:, R0], x[:, R1], x[:, SPREAD], x[:, FLAT], move, x[:, BEND] / 90], 1)
    f = np.clip(f, -3, 3)
    return np.hstack([f, f[:, :7] ** 2])


def fit(X, y, l2=1.0):
    mu, sd = X.mean(0), X.std(0) + 1e-6
    Z = np.hstack([(X - mu) / sd, np.ones((len(X), 1))]); w = np.zeros(Z.shape[1]); reg = l2 * np.eye(len(w)); reg[-1, -1] = 0
    for _ in range(25):
        p = 1 / (1 + np.exp(-np.clip(Z @ w, -30, 30))); h = p * (1 - p) + 1e-9
        w = w + np.linalg.solve(Z.T @ (Z * h[:, None]) + reg, Z.T @ (y - p) - reg @ w)
    prior = np.log(y.mean() / (1 - y.mean()))
    return lambda Q: np.clip(np.hstack([(Q - mu) / sd, np.ones((len(Q), 1))]) @ w - prior, -CAP, CAP)  # log tỉ số khả năng


def evidence(kind, llr, level, enter=.01, leave=.05):
    """Chứng cứ tích luỹ tới từng khung hình. Tích tới ngưỡng báo thì thôi, để lúc ngón mở ra nó hạ xuống ngay."""
    if kind == 'khung': return llr
    if kind == 'hai khung': return np.minimum(llr, np.concatenate([[-CAP], llr[:-1]]))
    out, w = [], 0.0 if kind == 'cusum' else math.log(enter)
    for l in llr.tolist():
        if kind == 'cusum': w = max(0.0, w + l)
        else: e = math.exp(w); w = math.log((enter + e * (1 - leave)) / (1 - enter + e * leave)) + l
        w = min(w, level); out.append(w)
    return np.array(out)


def fires(score, llr, level):
    """Báo một lần mỗi khi chứng cứ vượt `level`; chờ chứng cứ nghiêng hẳn về mở rồi mới báo tiếp."""
    out, armed = [], True
    for i in range(len(score)):
        if armed and score[i] >= level - 1e-9: out.append(i); armed = False
        elif not armed and llr[i] < -1: armed = True
    return out


def judge(events, seg):
    """(trễ của từng cú bắt được, số cú trượt, báo ở chỗ mập mờ, báo nhầm rõ)"""
    t, delays, used, blur = seg['t'], [], set(), 0
    for a, b, sure in seg['c']:
        mine = [e for e in events if e not in used and t[a] - NEAR_BEFORE <= t[e] <= t[b] + NEAR_AFTER]
        used.update(mine)
        if sure: delays.append(t[mine[0]] - t[a] if mine else np.nan); blur += len(mine[1:])
        else: blur += len(mine)
    return delays, blur, len([e for e in events if e not in used])


def total(rows):
    d = np.array([v for r in rows for v in r[0]], float)
    return d, sum(r[1] for r in rows), sum(r[2] for r in rows)


def pick(levels, cost, target):
    """Ngưỡng thấp nhất mà cái giá không vượt mốc."""
    ok = [l for l in levels if cost(l) <= target]
    return min(ok) if ok else max(levels)


def load(path=CACHE):
    segs = []
    for d in json.load(open(path)):
        x = np.array(d['rows'], float)
        for part in np.split(x, np.flatnonzero((np.diff(x[:, T]) > BREAK_MS) | (np.diff(x[:, T]) <= 0)) + 1):
            if len(part) > 8: segs.append({'name': d['name'], 'x': part, 't': part[:, T], 'c': contacts(part), 'f': features(part), 'cues': d['cues']})
    return segs


def report(label, delays, extra):
    hit = delays[~np.isnan(delays)]
    print(f'{label:32} {len(hit):4}/{len(delays)} ({100 * len(hit) / len(delays):4.1f}%)  {np.median(hit):5.0f} {np.percentile(hit, 90):5.0f}   {extra}')


def boot(name_a, a, b, groups, stat, rng=np.random.default_rng(0)):
    """Khoảng 95% của b trừ a, lấy mẫu lại theo bản ghi vì các cú trong một bản ghi không độc lập."""
    names = np.unique(groups); diffs = []
    for _ in range(2000):
        idx = np.concatenate([np.flatnonzero(groups == n) for n in rng.choice(names, len(names))]); diffs.append(stat(b[idx]) - stat(a[idx]))
    print(f'   {name_a}: {stat(b) - stat(a):+.1f}, khoảng 95% {np.percentile(diffs, 2.5):+.1f} tới {np.percentile(diffs, 97.5):+.1f}')


def main():
    segs = load(); names = sorted({s['name'] for s in segs}); fold = {n: i % FOLDS for i, n in enumerate(names)}
    minutes = sum(np.ptp(s['t']) for s in segs) / 6e4
    print(len(names), 'bản ghi', f'{minutes:.0f} phút có tay', sum(c[2] for s in segs for c in s['c']), 'cú chắc,', sum(not c[2] for s in segs for c in s['c']), 'mập mờ')
    for s in segs:
        y = np.full(len(s['t']), 0.0)
        for a, b, sure in s['c']: y[a:b + 1] = 1 if sure else np.nan
        s['y'] = y
    # --- lúc chạm
    rule = [judge(list(np.flatnonzero(s['x'][:, NEW])), s) for s in segs]
    levels = {'khung': np.linspace(-1, 7.9, 24), 'hai khung': np.linspace(-1, 7.9, 24), 'cusum': np.linspace(0.5, 30, 24), 'hmm': np.linspace(-2, 12, 24)}
    for goal, price in (('số lần nhầm rõ', lambda r: r[2]), ('tổng nhầm rõ và mập mờ', lambda r: r[1] + r[2])):
        got = {k: [None] * len(segs) for k in levels}
        for f in range(FOLDS):
            train = [i for i, s in enumerate(segs) if fold[s['name']] != f]; test = [i for i, s in enumerate(segs) if fold[s['name']] == f]
            X, y = np.vstack([segs[i]['f'] for i in train]), np.concatenate([segs[i]['y'] for i in train]); ok = ~np.isnan(y); llr = fit(X[ok], y[ok])
            for i in train + test: segs[i]['l'] = llr(segs[i]['f'])
            target = sum(price(rule[i]) for i in train)
            for kind in levels:
                run = lambda i, l: judge(fires(evidence(kind, segs[i]['l'], l), segs[i]['l'], l), segs[i])
                cost = lambda l: sum(price(run(i, l)) for i in train)
                level = pick(levels[kind], cost, target)
                for i in test: got[kind][i] = run(i, level)
        print('\nLÚC CHẠM: ngưỡng chọn để ' + goal + ' không hơn luật\n' + ' ' * 32 + '  bắt được       trễ p50   p90   mập mờ, nhầm rõ, nhầm mỗi phút')
        groups = np.array([s['name'] for s in segs for c in s['c'] if c[2]]); base, blur, wrong = total(rule)
        report('luật hiện tại', base, f'{blur:4} {wrong:4}  {wrong / minutes:.2f}')
        for kind in levels:
            d, blur, wrong = total(got[kind]); report({'khung': 'từng khung hình', 'hai khung': 'hai khung hình liền', 'cusum': 'CUSUM', 'hmm': 'HMM'}[kind], d, f'{blur:4} {wrong:4}  {wrong / minutes:.2f}')
            boot('bắt được, điểm %', base, d, groups, lambda v: 100 * np.mean(~np.isnan(v))); both = ~np.isnan(base) & ~np.isnan(d); boot('trễ, ms trung bình, cú cả hai cùng bắt', base[both], d[both], groups[both], np.mean)
    # --- lúc nhả, trên những cú mà luật đã bắt
    jobs = []
    for s in segs:
        for a, b, sure in s['c']:
            begun = [e for e in np.flatnonzero(s['x'][:, NEW]) if s['t'][a] - NEAR_BEFORE <= s['t'][e] <= s['t'][b]]
            end = np.searchsorted(s['t'], s['t'][b] + 500)
            if sure and begun:
                e = begun[0]; off = np.flatnonzero(s['x'][e:end, ON] == 0)
                jobs.append((s, a, b, e, end, s['t'][e + off[0]] - s['t'][b] if len(off) else np.nan))
    late = lambda v: 100 * np.mean(v < -EARLY_MS)
    base = np.array([j[5] for j in jobs]); groups = np.array([j[0]['name'] for j in jobs]); out = {k: np.full(len(jobs), np.nan) for k in levels}
    for f in range(FOLDS):
        train = [i for i, j in enumerate(jobs) if fold[j[0]['name']] != f]; test = [i for i, j in enumerate(jobs) if fold[j[0]['name']] == f]
        X = np.vstack([jobs[i][0]['f'][jobs[i][3]:jobs[i][4]] for i in train]); y = np.concatenate([(np.arange(jobs[i][3], jobs[i][4]) > jobs[i][2]).astype(float) for i in train]); llr = fit(X, y)
        def when(kind, i, level):
            s, a, b, e, end, _ = jobs[i]; ev = evidence(kind, llr(s['f'][e + 1:end]), level); hit = np.flatnonzero(ev >= level - 1e-9); return s['t'][e + 1 + hit[0]] - s['t'][b] if len(hit) else np.nan
        for kind in levels:
            level = pick(levels[kind], lambda l: late(np.array([when(kind, i, l) for i in train])), late(base[train]))
            for i in test: out[kind][i] = when(kind, i, level)
    print(f'\nLÚC NHẢ: {len(jobs)} cú luật đã bắt; ngưỡng chọn để tỉ lệ nhả sớm quá {EARLY_MS} ms bằng luật\n' + ' ' * 32 + '  nhả được       trễ p50   p90   nhả sớm')
    report('luật hiện tại', base, f'{late(base):.1f}%')
    for kind in levels:
        d = out[kind]; report({'khung': 'từng khung hình', 'hai khung': 'hai khung hình liền', 'cusum': 'CUSUM', 'hmm': 'HMM'}[kind], d, f'{late(d):.1f}%')
        both = ~np.isnan(base) & ~np.isnan(d); boot('trễ, ms trung bình', base[both], d[both], groups[both], np.mean)


def on_cues():
    """Luật và hồi quy hai khung hình liền, chấm trên đề app đã ra. Học và chọn ngưỡng chỉ trên bản ghi dùng thường, nên đề là dữ liệu chưa từng thấy."""
    train, test = load(), load(os.path.join(os.path.dirname(CACHE), 'cues.json'))
    if not any(s['cues'] for s in test): return print('Chưa có bài mẫu nào trong bản ghi.')
    for s in train:
        s['y'] = np.zeros(len(s['t']))
        for a, b, sure in s['c']: s['y'][a:b + 1] = 1 if sure else np.nan
    X, y = np.vstack([s['f'] for s in train]), np.concatenate([s['y'] for s in train]); ok = ~np.isnan(y); llr = fit(X[ok], y[ok])
    def by_model(s, level): l = llr(s['f']); return fires(evidence('hai khung', l, level), l, level)
    by_rule = lambda s: np.flatnonzero(s['x'][:, NEW])
    wrong = lambda run: sum(judge(list(run(s)), s)[2] for s in train)
    level = pick(np.linspace(-1, 7.9, 24), lambda l: wrong(lambda s: by_model(s, l)), wrong(by_rule))
    # Người ta chạm nhiều lần trong một đề. Đề cho biết lúc đó họ cố ý chạm, nên cú khép nào trong đề chạm cũng phải bắt được, kể cả cú mập mờ.
    # Báo mà không có cú khép nào, hoặc báo trong đề không chạm, là nhầm.
    def tally(run):
        hits, false = [], 0
        for s in test:
            t, events = s['t'], list(run(s))
            for c in s['cues']:
                inside = lambda i: c['from'] <= t[i] <= c['to']
                if not c['isTouch']: false += sum(inside(e) for e in events); continue
                delays, _, _ = judge(events, {'t': t, 'c': [(a, b, True) for a, b, _ in s['c'] if inside(a)]})
                hits += [not np.isnan(d) for d in delays]
                false += sum(inside(e) and not any(t[a] - NEAR_BEFORE <= t[e] <= t[b] + NEAR_AFTER for a, b, _ in s['c']) for e in events)
        return np.array(hits, float), false
    (rule, rule_false), (model, model_false) = tally(by_rule), tally(lambda s: by_model(s, level))
    gain = 100 * (model.mean() - rule.mean())
    print(f'{len(rule)} cú khép ngón trong các đề chạm. Luật: bắt {100 * rule.mean():.1f}%, {rule_false} cú nhầm. Hồi quy: bắt {100 * model.mean():.1f}%, {model_false} cú nhầm.')
    diffs = [100 * (model[i].mean() - rule[i].mean()) for i in np.random.default_rng(0).integers(0, len(rule), (2000, len(rule)))]
    print(f'Hơn {gain:+.1f} điểm, khoảng 95% {np.percentile(diffs, 2.5):+.1f} tới {np.percentile(diffs, 97.5):+.1f}.')
    print('Đáng đổi sang hồi quy.' if gain >= WORTH and model_false <= rule_false and np.percentile(diffs, 2.5) > 0 else f'Giữ luật: chưa hơn rõ {WORTH} điểm mà không nhầm thêm.')


if __name__ == '__main__': on_cues() if '--cues' in sys.argv else main()
