import json, pickle, numpy as np, sys; sys.argv = ['x', 'mlp', '0', '1']; import train as T; import torch
out = {}
for kind in ('mlp', 'gru'):
    T.kind = kind; state, mu, sd = pickle.load(open(f'{T.HERE}/model-{kind}.pkl', 'rb')); net = T.build(27); net.load_state_dict(state); net.eval(); d = next(q for q in T.load() if q['name'] == T.HELD[1]); x = T.examples(d)[0][:300]
    out[kind] = dict(mu=mu.tolist(), sd=sd.tolist(), w={k: v.tolist() for k, v in state.items()}, x=x.reshape(len(x), -1).tolist(), y=T.run((net, mu, sd), (x,)).tolist())
json.dump(out, open(T.HERE + '/model.json', 'w'))
