// Bản ghi thật ra đặc trưng từng khung hình, kèm việc luật hiện tại đã báo gì, ghi JSON cho numpy.
import { writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { CACHE, gesture, profile, session, sources } from './sources.mjs';
const D = [{ id: 'eDP-1', name: 'eDP-1', isPrimary: true, bounds: { x: 0, y: 0, width: 1920, height: 1200 }, pixels: { x: 0, y: 0, width: 1920, height: 1200 }, scale: 1, rotation: 0, mirrorOf: null }];
const active = (st) => Object.entries(st.gesture.gates).filter(([, g]) => g.isActive).map(([k]) => k); const rules = gesture.rulesFor(profile.mappings, false); let total = 0, ms = 0;
for (const src of sources) {
  let gs = gesture.initialGesture(); let st = session.initialSession(); const rows = [], begins = [], swipes = [];
  for (const fr of src.frames) {
    const a = performance.now(); const r = session.stepSession(st, fr.hands, fr.t, { profile, displays: D, calibrations: [], displaySensitivity: {}, hand: 'right', aspect: src.aspect, isPaused: false }); ms += performance.now() - a;
    const was = active(st), on = active(r.state); for (const g of on) if (!was.includes(g)) begins.push([fr.t, g]); const sw = r.state.gesture.lastSwipe; if (sw && sw.t === fr.t) swipes.push([fr.t, sw.gesture]);
    st = r.state; const gf = gesture.stepGesture(gs, fr.hands, fr.t, src.aspect, rules, 'right'); gs = gf.state; const g = st.gesture, h = g.hand; total++; if (!h || g.lastSeen !== fr.t) continue;
    // Đúng bàn tay engine đang bám: khớp tâm lòng bàn tay.
    const hand = fr.hands.length === 1 ? fr.hands[0] : [...fr.hands].sort((p, q) => Math.abs(1 - p.landmarks[9].x - h.points.palm.x) - Math.abs(1 - q.landmarks[9].x - h.points.palm.x))[0];
    const w = hand.world, L = hand.landmarks; const d3 = (i, j) => Math.hypot(w[i].x - w[j].x, w[i].y - w[j].y, w[i].z - w[j].z), d2 = (i, j) => Math.hypot((L[i].x - L[j].x) * src.aspect, L[i].y - L[j].y); const p3 = Math.max(d3(0, 9), 1.4 * d3(5, 17)), p2 = h.palm.y;
    rows.push([fr.t, ...h.gaps, ...h.reaches, ...[8, 12, 16, 20].map((i) => d2(4, i) / p2), ...[8, 12, 16, 20].map((i) => d3(4, i) / p3), h.points.palm.x / h.palm.x, h.points.palm.y / h.palm.y, h.points.thumb.x / h.palm.x, h.points.thumb.y / h.palm.y, h.points.index.x / h.palm.x, h.points.index.y / h.palm.y, d3(4, 5) / p3, d3(4, 9) / p3, d3(3, 6) / p3, h.poses.Victory, h.poses.Open_Palm, hand.score ?? 0, h.palm.y,
      g.isPointing ? 1 : 0, r.state.gesture.tracking === 'ready' ? 1 : 0, 0].map((v) => +(+v).toFixed(4)).concat(w.flatMap((p) => [p.x / p3, p.y / p3, p.z / p3].map((v) => +((v) / .1 * .1).toFixed(4)))));
    rows.at(-1)[32] = +gf.closing.toFixed(3);
  }
  writeFileSync(join(CACHE, 'data', `${src.name}.json`), JSON.stringify({ name: src.name, rows, begins, swipes }));
}
console.log(total, 'khung;', (ms / total).toFixed(3), 'ms mỗi khung cho cả gesture+action+pointer');
