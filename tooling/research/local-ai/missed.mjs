// Vì sao luật bỏ sót những cú chạm nhìn ra được khi biết cả trước lẫn sau. Ghi lý do + dữ liệu vẽ ra missed-view.json.
import { readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { CACHE, gesture, profile, sources, touch } from './sources.mjs';
const rules = gesture.rulesFor(profile.mappings, false); const missed = JSON.parse(readFileSync(join(CACHE, 'missed.json'))); const by = {}; for (const m of missed) (by[m[0]] ??= []).push(m); const out = [], count = {};
for (const [name, list] of Object.entries(by)) {
  const src = sources.find((x) => x.name === name); let st = gesture.initialGesture(); const steps = [];
  for (const f of src.frames) { const r = gesture.stepGesture(st, f.hands, f.t, src.aspect, rules, 'right'); steps.push({ t: f.t, before: st, st: r.state, events: r.events, hands: f.hands }); st = r.state; }
  for (const [, a, b] of list) {
    const seen = steps.filter((x) => x.st.hand && x.st.lastSeen === x.t); const w = seen.filter((x) => x.t >= a - 1 && x.t <= b + 1); const tr = (x) => x.st.trail;
    const why = w.map((x) => { const h = x.st.hand, trail = tr(x), g = h.gaps[0];
      const f = touch.chooseFinger(trail, [0, 1, 2, 3]); if (f !== 0) return `chọn ngón khác (${f})`;
      if (!touch.readClosing(trail, 0, { speed: 0, palmSpeed: 0 }, null)) { const apart = trail.filter((p) => p.gaps[0] > Math.max(.3, g + .14)); if (!apart.length) return 'chưa từng tách đủ xa'; if (!apart.some((p) => p.reaches[0] > 1)) return 'ngón trỏ cong từ trước'; const l = apart.at(-1); if (x.t - l.t > 800) return 'khép quá lâu'; if (x.t - l.t > 300 && l.gaps[0] <= .45) return 'nhấp nhẹ mà khép > 300 ms'; return 'ngón khác cùng gập / tách < 60 ms'; }
      if (!touch.readClosing(trail, 0, { speed: 0, palmSpeed: 0 }, x.before.contact)) return 'chưa tách ra từ lần chạm trước'; if (h.touches[0] < .55) return `điểm chạm thấp`; const gate = x.st.gates.Pinch; if (x.t < (gate.readyAt ?? 0)) return 'đang nghỉ giữa hai lần'; if (x.st.tracking !== 'ready') return 'tay chưa sẵn sàng'; return gate.since ? 'chưa giữ đủ 30 ms' : 'tay đang nhanh'; });
    const near = steps.flatMap((x) => (x.t >= a - 400 && x.t <= b + 400 ? x.events.map((e) => `${e.type ?? ''}${e.gesture ?? ''}@${(x.t - a).toFixed(0)}`) : []));
    const tally = {}; for (const r of why) tally[r] = (tally[r] ?? 0) + 1; const top = Object.entries(tally).sort((p, q) => q[1] - p[1])[0]?.[0] ?? 'không có khung'; (count[top] ??= []).push(`${name}@${(a / 1000).toFixed(1)}`);
    const pick = (t) => { const x = seen.reduce((p, q) => (Math.abs(q.t - t) < Math.abs(p.t - t) ? q : p)); const c = x.st.hand.points.palm; const h = x.hands.length === 1 ? x.hands[0] : [...x.hands].sort((p, q) => Math.abs(1 - p.landmarks[9].x - c.x) - Math.abs(1 - q.landmarks[9].x - c.x))[0]; return h.landmarks.map((p) => [(1 - p.x) * src.aspect, p.y]); };
    const low = w.reduce((p, q) => (q.st.hand.gaps[0] < p.st.hand.gaps[0] ? q : p), w[0]); out.push({ name, a, b, why: top, near, trace: seen.filter((x) => x.t >= a - 500 && x.t <= b + 400).map((x) => [x.t - a, ...x.st.hand.gaps]), hands: [pick(a - 200), pick(low?.t ?? a), pick(b + 150)] });
  }
}
writeFileSync(join(CACHE, 'missed-view.json'), JSON.stringify(out)); for (const [k, v] of Object.entries(count).sort((p, q) => q[1].length - p[1].length)) console.log(v.length, k, v.slice(0, 12).join(' ')); console.log('gần đó engine có báo gì:', out.filter((o) => o.near.length).length, '/', out.length);
