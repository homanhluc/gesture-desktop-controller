"""Model nhân quả nhỏ trên ~400 ms đặc trưng tay, bỏ một bản ghi ra để test. python train.py <mlp|gru|raw> <phần> <tổng phần>"""
import sys, time, pickle, numpy as np, torch, torch.nn as nn; from labels import *
kind, part, parts = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); FRAC = float(sys.argv[4]) if len(sys.argv) > 4 else 1; torch.set_num_threads(1); torch.manual_seed(0); np.random.seed(0)
OFFSETS = np.array([0, 33, 66, 100, 133, 166, 200, 250, 300, 400.])
def channels(X):
    p = X[:, PALM:PALM + 1]; base = [X[:, 1:17], X[:, 23:26], X[:, VIC:VIC + 1], X[:, OPEN:OPEN + 1]]; pos = np.concatenate([X[:, 17:23] * p], 1) / np.median(p)
    if kind != 'raw': return np.concatenate(base, 1), pos
    # Khung xương 21 điểm, xoay về trục bàn tay để không phụ thuộc hướng tay.
    W = X[:, WORLD].reshape(-1, 21, 3); W = W - W[:, :1]; y = W[:, 9]; y = y / np.linalg.norm(y, axis=1, keepdims=True); s = W[:, 5] - W[:, 17]; z = np.cross(s, y); z /= np.linalg.norm(z, axis=1, keepdims=True); x = np.cross(y, z); R = np.stack([x, y, z], 1); return np.concatenate([np.einsum('nij,nkj->nki', R, W).reshape(len(X), 63), X[:, 1:17]], 1), pos
def examples(d):
    X, T = d['x'], d['t']; n = len(T); y = np.zeros((n, 5), np.float32); mask = np.ones((n, 5), np.float32); C = contacts(d)
    for k, a, b, sure, *_ in C:
        inside = (T >= a - 1) & (T <= b + 1); near = (T >= a - 100) & (T <= b + 60); soon = (T >= a - 110) & (T < a)
        if sure: y[inside, k] = 1; y[soon, 4] = 1; mask[inside, 4] = 0
        else: mask[near, k] *= y[near, k]; mask[near | soon, 4] *= y[near | soon, 4]
    for k, a, b, sure, *_ in C:
        if sure: mask[(T >= a - 1) & (T <= b + 1), k] = 1; mask[(T >= a - 110) & (T < a), 4] = 1
    feats = []
    for seg in segments(T):
        c, pos = channels(X[seg]); t = T[seg]; rows = []
        for o in OFFSETS:
            q = np.maximum(t - o, t[0]); at = np.stack([np.interp(q, t, c[:, j]) for j in range(c.shape[1])], 1); pp = np.stack([np.interp(q, t, pos[:, j]) for j in range(6)], 1) - pos; rows.append(np.concatenate([at, pp], 1))
        feats.append(np.stack(rows, 1))
    return np.concatenate(feats).astype(np.float32), y, mask, C
class Gru(nn.Module):
    def __init__(s, c, h=32): super().__init__(); s.g = nn.GRU(c, h, batch_first=True); s.o = nn.Linear(h, 5)
    def forward(s, x): return s.o(s.g(x.flip(1))[0][:, -1])
def build(c):
    if kind == 'gru': return Gru(c)
    h = 32 if kind == 'mlp' else 48; return nn.Sequential(nn.Flatten(), nn.Linear(c * len(OFFSETS), h), nn.ReLU(), nn.Dropout(.1), nn.Linear(h, 16), nn.ReLU(), nn.Linear(16, 5))
def fit(train):
    x, y, m = (np.concatenate([e[i] for e in train]) for i in range(3)); mu, sd = x.mean((0, 1)), x.std((0, 1)) + 1e-3; X = torch.from_numpy((x - mu) / sd); Y, M = torch.from_numpy(y), torch.from_numpy(m); net = build(X.shape[2]); opt = torch.optim.AdamW(net.parameters(), 3e-3, weight_decay=1e-3); epochs = 5 if kind == 'gru' else 9; sched = torch.optim.lr_scheduler.OneCycleLR(opt, 6e-3, total_steps=epochs * (len(X) // 512 + 1)); w = torch.tensor([3., 6, 6, 6, 4])
    for _ in range(epochs):
        for i in torch.randperm(len(X)).split(512):
            xb = X[i] + .04 * torch.randn_like(X[i]); loss = (nn.functional.binary_cross_entropy_with_logits(net(xb), Y[i], pos_weight=w, reduction='none') * M[i]).sum() / M[i].sum(); opt.zero_grad(); loss.backward(); opt.step(); sched.step()
    net.eval(); return net, mu, sd
def run(model, e):
    net, mu, sd = model
    with torch.no_grad(): return torch.sigmoid(net(torch.from_numpy((e[0] - mu) / sd))).numpy()
if __name__ == '__main__':
    data = load(); ex = [examples(d) for d in data]; start = time.time(); known = [i for i, d in enumerate(data) if d['name'] not in HELD]; out = {}
    for n, i in enumerate([*known, 'held']):
        if n % parts != part: continue
        rest = [j for j in known if j != i]; rest = rest if FRAC == 1 else [int(j) for j in np.random.default_rng(n).choice(rest, round(len(rest) * FRAC), replace=False)]; model = fit([ex[j] for j in rest]); size = sum(p.numel() for p in model[0].parameters())
        for j in ([i] if i != 'held' else [k for k, d in enumerate(data) if d['name'] in HELD]): out[data[j]['name']] = run(model, ex[j])
        if i == 'held' and FRAC == 1: pickle.dump((model[0].state_dict(), model[1], model[2]), open(f'{HERE}/model-{kind}.pkl', 'wb'))
    pickle.dump(out, open(f'{HERE}/pred-{kind}{"" if FRAC == 1 else round(FRAC * 100)}-{part}.pkl', 'wb')); print(kind, part, size, 'tham số', f'{time.time() - start:.0f}s')
