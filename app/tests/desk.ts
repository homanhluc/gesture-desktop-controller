import { shapeOf } from '../src/engines/gesture';
import type { Display } from '../src/engines/pointer';
import { initialSession, stepSession, USUAL_JOBS, type BoundSign, type Command, type SessionContext, type SessionState, type SessionView } from '../src/engines/session';
import { bind, type Bound } from '../src/main/signs';
import { defaultConfig, type Range } from '../src/shared/config';
import type { Rect } from '../src/shared/geometry';
import { LAYOUTS } from './displays';
import { ASPECT, Player, shape } from './player';

export const ILY: BoundSign = { id: 'ily', takes: [shapeOf(shape('ily'), 'right')], commands: [{ type: 'keys', keys: ['Ctrl', 'C'] }], repeats: false };

/** Kịch bản tay đi qua cả phiên, có mẫu cử chỉ, có các vòng và có khung mặt. */
export class Desk {
  state: SessionState = initialSession();
  commands: Command[] = [];
  views: SessionView[] = [];
  away = 0;
  head: Rect | null = null;
  displays: readonly Display[] = LAYOUTS['bố cục máy thật']!;
  rings: Bound['rings'] = bind(defaultConfig(), 'linux').rings;
  /** Khung hình nào bị hụt: camera hay máy bận nên không tới được engine. */
  isLost: () => boolean = () => false;
  hasLens = false;
  range: Range | null = null;
  /** Bàn tay to lên mấy lần trên hình: gần camera hơn hay xa hơn. */
  scale = 1;
  targetAt: SessionContext['targetAt'] = undefined;
  private readonly player = new Player();
  constructor(public signs: readonly BoundSign[] = [ILY], public isPaused = false, public jobs: Bound['jobs'] = USUAL_JOBS) {
    this.player.feed = (hands) => {
      this.player.t += 33;
      if (this.isLost()) return;
      const { state, commands, view } = stepSession(this.state, hands.map((h) => ({ ...h, landmarks: h.landmarks.map(({ x, y, z }) => ({ x: (x - 0.5) * this.scale + 0.5, y: (y - 0.5) * this.scale + 0.5, z: z * this.scale })) })), this.player.t, { config: { hand: 'right', speed: 1, displayId: null, range: this.range }, displays: this.displays, aspect: ASPECT, isPaused: this.isPaused, signs: this.signs, jobs: this.jobs, rings: this.rings, head: this.head, hasLens: this.hasLens, targetAt: this.targetAt });
      this.state = state;
      this.commands.push(...commands);
      this.views.push(view);
      if (view.isAway) this.away++;
    };
  }
  play(script: (p: Player) => unknown): this {
    script(this.player);
    return this;
  }
  get done(): string[] { return this.commands.flatMap((c) => (c.type === 'move' ? [] : c.type === 'keys' ? [c.keys.join('+')] : c.type === 'button' ? [`${c.button} ${c.isDown ? 'xuống' : 'lên'}`] : [c.type])); }
}
