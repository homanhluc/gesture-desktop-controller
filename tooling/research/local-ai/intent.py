"""Ý định: isPointing đúng tới đâu, và model có thấy cú vuốt sớm hơn không. Nhãn vuốt lấy từ những cú engine đã nhận nên chỉ là gần đúng."""
import sys; sys.argv = ['x', 'mlp', '0', '1']; from train import *; import evaluate as E
D = [d for d in E.DATA if d['name'] not in HELD]; torch.set_num_threads(1); pre, during, tap, first, last, begun, seg_short, segs = [], [], [], 0, 0, 0, 0, 0
def swipe_mask(d, lo, hi):
    m = np.zeros(len(d['t']), bool)
    for t0, g in d['swipes']: m |= (d['t'] >= t0 - lo) & (d['t'] <= t0 + hi)
    return m
for d in D:
    t, x = d['t'], d['x']; pre += list(x[swipe_mask(d, 300, 0), POINT]); S = segments(t); segs += len(S)
    for q in S: seg_short += np.ptp(t[q]) < 1000
    for a in [c for c in E.LAB[d['name']] if c[0] == 0 and c[3]]: w = (t >= a[1] - 250) & (t < a[1] - 60); tap += list(x[w, POINT])
    ends = [(t[q[0]], t[q[-1]]) for q in S]
    for e, g in d['begins']: begun += 1; first += any(0 <= e - a < 500 for a, b in ends); last += any(0 <= b - e < 300 for a, b in ends)
print(f"vuốt: {sum(len(d['swipes']) for d in D)} cú; trong 300 ms trước lúc nhận, con trỏ vẫn chạy theo {100 * np.mean(pre):.0f}% số khung"); print(f"trước cú chạm chắc 60-250 ms: con trỏ đang theo tay {100 * np.mean(tap):.0f}% số khung"); print(f"tay hiện ra {segs} lượt, {seg_short} lượt dưới 1 giây; {begun} lệnh, {first} lệnh trong 0,5 s sau khi tay hiện ra, {last} lệnh trong 0,3 s trước khi tay biến mất")
def auc(p, y): r = np.empty(len(p)); r[np.argsort(p)] = np.arange(len(p)); n1 = y.sum(); return (r[y].sum() - n1 * (n1 - 1) / 2) / (n1 * (len(y) - n1))
ex = []
for d in D:
    X, _, _, C = examples(d); y = np.zeros((len(X), 5), np.float32); m = np.zeros_like(y); y[:, 0] = swipe_mask(d, 300, 0); m[:, 0] = 1; m[swipe_mask(d, 0, 500), 0] = 0; ex.append((X, y, m))
allp, ally, opened, point = [], [], [], []; moved = []
for d in D:
    t, x = d['t'], d['x']
    for t0, g in d['swipes']:
        w = np.flatnonzero((t >= t0 - 300) & (t <= t0)); h = x[w, PALM]; px = np.stack([x[w, 19] * h, x[w, 20] * h], 1); st = np.hypot(*np.diff(px, axis=0).T) / h[1:]; moved.append((st * x[w[1:], POINT]).sum())
print('con trỏ bị kéo theo ngay trước khi nhận vuốt, tính theo lòng bàn tay, p50/75/90:', np.percentile(moved, [50, 75, 90]).round(2))
clean = lambda d: (d['x'][:, VIC] < .5) & (d['x'][:, OPEN] < .5) & (d['x'][:, REACH].mean(1) > 1)
for i in range(len(D)):
    if not D[i]['swipes']: continue
    p = run(fit([ex[j] for j in range(len(D)) if j != i]), ex[i])[:, 0]; k = (ex[i][2][:, 0] > 0) & (clean(D[i]) | (ex[i][1][:, 0] > 0)); allp.append(p[k]); ally.append(ex[i][1][k, 0] > 0); opened.append(D[i]['x'][k][:, REACH].mean(1)); point.append(1 - D[i]['x'][k][:, POINT])
p, y, o, q = map(np.concatenate, (allp, ally, opened, point)); fa = q[~y].mean(); thr = np.quantile(p[~y], 1 - fa)
print(f"sắp vuốt so với phần còn lại: AUC độ mở bàn tay {auc(o, y):.3f}, model {auc(p, y):.3f}; isPointing=không bắt {100 * q[y].mean():.0f}% số khung sắp vuốt, dừng con trỏ ở {100 * fa:.0f}% khung khác; model ở cùng mức dừng oan: {100 * (p[y] >= thr).mean():.0f}%")
