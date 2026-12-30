import { describe, expect, it } from 'vitest';
import { initialSession, stepSession, type Command, type SessionContext } from '../src/engines/session';
import { createProfiles } from '../src/shared/defaults';
import type { Point } from '../src/shared/geometry';
import { blend, random, shape } from './player';

type Shape = Parameters<typeof shape>[0];
type Step = readonly [name: Shape | null, ms: number, to?: Point];

const SCREEN = { x: 0, y: 0, width: 1920, height: 1080 };
const CONTEXT: SessionContext = {
  profile: createProfiles('linux')[0]!, displays: [{ id: 'a', name: 'a', isPrimary: true, isInternal: true, mirrorOf: null, scale: 1, rotation: 0, bounds: SCREEN, pixels: SCREEN }],
  calibrations: [], displaySensitivity: {}, hand: 'right', aspect: 16 / 9, isPaused: false,
};
const NOISE = 0.0015;
const GRIP: Step = ['grip', 700];
const REST: Step = ['grip', 500];

function nameOf(c: Command): string {
  if (c.type === 'button') return `${c.button}${c.isDown ? '↓' : '↑'}${c.isDown && c.clicks === 2 ? 2 : ''}`;
  if (c.type === 'switchApp') return `app:${c.step}`;
  return c.type === 'keys' ? c.keys : c.type;
}

/** Diễn các thế tay nối nhau, cổ tay đứng yên khi búng như tay thật. Trả về mọi lệnh trừ di chuyển, các lần cuộn liền nhau gộp một. */
function play(script: readonly Step[], fps: number): string {
  const next = random(3);
  const jitter = () => (next() + next() + next() - 1.5) * NOISE;
  let [state, t, at, hand] = [initialSession(), 1000, { x: 0, y: 0 } as Point, null as ReturnType<typeof shape> | null];
  const names: string[] = [];
  for (const [name, ms, to = at] of script) {
    const frames = Math.max(1, Math.round((ms * fps) / 1000));
    const target = name && shape(name, 0);
    const [from, start] = [hand ?? target, at];
    for (let i = 1; i <= frames; i++) {
      t += 1000 / fps;
      const k = i / frames;
      const [dx, dy] = [start.x + (to.x - start.x) * k, start.y + (to.y - start.y) * k];
      const posed = target && blend(from!, target, Math.min(1, k * (ms > 160 ? ms / 100 : 1)));
      const hands = posed ? [{ ...posed, landmarks: posed.landmarks.map((p) => ({ x: p.x - dx + jitter(), y: p.y + dy + jitter(), z: p.z })) }] : [];
      const result = stepSession(state, hands, t, CONTEXT);
      state = result.state;
      names.push(...result.commands.filter((c) => c.type !== 'move').map(nameOf));
    }
    hand = target || hand;
    at = to;
  }
  return names.filter((name, i) => name !== 'scroll' || names[i - 1] !== 'scroll').join(' ');
}

const CASES: [name: string, script: Step[], commands: string][] = [
  ['búng ngón trỏ là bấm trái', [GRIP, ['flickIndex', 180], REST], 'left↓ left↑'],
  ['búng hai lần là double click', [GRIP, ['flickIndex', 150], ['grip', 150], ['flickIndex', 150], REST], 'left↓ left↑ left↓2 left↑'],
  ['để ngón duỗi rồi đưa tay là kéo, co lại mới nhả', [GRIP, ['flickIndex', 300], ['flickIndex', 500, { x: 0.15, y: 0.05 }], REST], 'left↓ left↑'],
  ['búng ngón giữa là chuột phải', [GRIP, ['flickMiddle', 200], REST], 'right↓ right↑'],
  ['búng ngón áp út là quay lại', [GRIP, ['flickRing', 200], REST], 'Alt+Left'],
  ['búng ngón út là về ứng dụng vừa dùng', [GRIP, ['flickPinky', 200], REST], 'app:open app:close'],
  ['để ngón út duỗi rồi đưa ngang là chọn ứng dụng', [GRIP, ['flickPinky', 300], ['flickPinky', 500, { x: 0.12, y: 0 }], REST], 'app:open app:next app:next app:next app:next app:close'],
  ['giơ hai ngón là cuộn, không bấm nhầm', [GRIP, ['victory', 400], ['victory', 600, { x: 0, y: -0.15 }], REST], 'scroll'],
  ['xoè cả bàn tay không sinh ra thao tác nào', [GRIP, ['palm', 500], REST], ''],
  ['nắm chặt rồi nới ra không sinh ra thao tác nào', [GRIP, ['fist', 500], REST], ''],
  ['thả lỏng bàn tay không sinh ra thao tác nào', [GRIP, ['ready', 500], REST], ''],
  ['đang đè mà mất tay thì nhả chuột', [GRIP, ['flickIndex', 400], [null, 600]], 'left↓ left↑'],
];

describe.each([30, 17])('[F1] nắm hờ, búng ngón ở %i fps', (fps) => {
  it.each(CASES)('%s', (_, script, commands) => expect(play(script, fps)).toBe(commands));
});
