import { useEffect, useRef, useState } from 'react';
import { clamp } from '../../shared/geometry';
import type { Live } from '../../shared/ipc';
import type { Lesson } from '../../shared/lesson';
import { CLOSE_HOLD_MS, isSwappable, type Touch } from '../../shared/gestures';
import { actionName, holdFor, type Action } from '../../shared/actions';
import { jobOf, slotsOf, USUAL, waitMs } from '../../shared/config';
import type { Mode } from '../../shared/wheel';
import { Brush } from './Brush';
import { CueHand, CurrentHand, type Pose } from './Hand';
import { useApp, useLive } from './store';

/** Độ sáng ngoài khoảng này thì model hay mất tay. */
const LIGHT = { dark: 0.2, bright: 0.82 };
/** Cú bấm chỉ dài một khung hình, nên giữ tên nó lại đủ lâu để đọc. */
const ACT_SHOWN_MS = 900;
/** Vừa lấy một ô: tiền tố này, rồi vòng nào, rồi ô nào. */
const SLOT = 'slot';
const [INK, BONE, FAINT, LIVE] = ['#1b1b1a', '#fff', 'rgb(255 255 255 / 45%)', '#ff5a3c'];
/** Thấy tay mà con trỏ đứng yên: chưa vào thế dẫn con trỏ, hoặc đang nghỉ. */
const RESTING = 'phase.tracking';
/** Tay đang chống cằm, gãi đầu. */
const AWAY = 'phase.away';
/** Các đốt xương nối 21 điểm của MediaPipe. */
const REST_OF_HAND = [[13, 14, 15, 16], [17, 18, 19, 20], [0, 5, 9, 13, 17, 0]];
const WORKING_FINGERS = [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]];
/** Cỡ nét vẽ dưới đây hợp với hình cao chừng này; hình to nhỏ khác đi thì nét theo. */
const DRAWN_FOR = 360;
const [THUMB, INDEX, MIDDLE, RING, PINKY] = [4, 8, 12, 16, 20];
const TOUCHING: Record<Touch, readonly number[]> = { index: [THUMB, INDEX], middle: [THUMB, MIDDLE], both: [THUMB, INDEX, MIDDLE] };

/** Việc tay đang làm ở khung hình này: một mã lời, hoặc tên một thao tác đổi được việc. Chụm cả ba ngón thì không có việc gì để báo. */
function doingIn({ phase, touch, isAway, wheel }: Live): string | null {
  if (phase === 'paused') return null;
  if (isAway) return AWAY;
  if (phase === 'dragging') return 'act.drag';
  if (phase === 'scrolling') return 'act.scroll';
  if (wheel) return wheel.ring === 'quick' ? 'do.quickWheel' : wheel.ring === 'modes' ? 'do.modeWheel' : `mode.${wheel.ring}`;
  if (touch) return touch === 'both' ? null : touch === 'middle' ? touch : 'touch.index';
  return phase === 'move' ? 'guide.move' : phase === 'tracking' ? RESTING : null;
}

function draw(canvas: HTMLCanvasElement, { hand, touch, phase, sign }: Live): void {
  const scale = window.devicePixelRatio;
  const { clientWidth, clientHeight } = canvas;
  const [width, height] = [Math.round(clientWidth * scale), Math.round(clientHeight * scale)];
  if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height];
  const g = canvas.getContext('2d')!;
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.clearRect(0, 0, clientWidth, clientHeight);
  if (!hand) return;
  // Lật gương để tay phải của người dùng nằm bên phải hình.
  const points = hand.map((p) => ({ x: (1 - p.x) * clientWidth, y: p.y * clientHeight }));
  const unit = clamp(clientHeight / DRAWN_FOR, 0.6, 1.6);
  g.lineJoin = g.lineCap = 'round';
  const bones = (chains: readonly (readonly number[])[], color: string, lineWidth: number) => {
    g.strokeStyle = color;
    g.lineWidth = lineWidth * unit;
    g.beginPath();
    for (const chain of chains) chain.forEach((i, n) => g[n === 0 ? 'moveTo' : 'lineTo'](points[i]!.x, points[i]!.y));
    g.stroke();
  };
  bones(REST_OF_HAND, FAINT, 3);
  bones(WORKING_FINGERS, BONE, 5);
  const touching = touch ? TOUCHING[touch] : phase === 'move' || phase === 'choosing' ? [INDEX] : phase === 'scrolling' ? [THUMB] : phase === 'closing' ? [INDEX, MIDDLE, ...(sign === 'four' ? [RING, PINKY] : [])] : [];
  const dots = (tips: readonly number[], color: string, radius: number) => {
    g.fillStyle = color;
    for (const tip of tips) {
      g.beginPath();
      g.arc(points[tip]!.x, points[tip]!.y, radius * unit, 0, Math.PI * 2);
      g.fill();
    }
  };
  // Viền vẽ trước cho mọi đầu ngón, để hai đầu ngón đang chạm nhập làm một đốm sáng.
  dots([THUMB, INDEX, MIDDLE].filter((tip) => !touching.includes(tip)), INK, 11);
  dots([THUMB, INDEX, MIDDLE].filter((tip) => !touching.includes(tip)), BONE, 8);
  dots(touching, INK, 18);
  dots(touching, LIVE, 14);
}

/** Cửa sổ này tự mở luồng hình riêng từ cùng camera. Hình không đi qua đâu khác. */
function Preview() {
  const video = useRef<HTMLVideoElement>(null);
  const { state: { camera } } = useApp();
  useEffect(() => {
    let stream: MediaStream | null = null;
    let isClosed = false;
    const id = camera.devices.find((d) => d.label === camera.label)?.id;
    navigator.mediaDevices.getUserMedia({ video: { ...(id && { deviceId: { exact: id } }), width: camera.width, height: camera.height } }).then((opened) => {
      if (isClosed) return opened.getTracks().forEach((track) => track.stop());
      stream = opened;
      if (video.current) video.current.srcObject = opened;
    }, (error: Error) => console.warn(`không mở được hình xem trước: ${error.message}`));
    return () => {
      isClosed = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [camera.label]);
  return <video ref={video} autoPlay muted playsInline />;
}

/** Tên việc vừa làm hoặc đang làm, ngay trên hình tay. */
function Doing() {
  const { state: { config, platform }, t } = useApp();
  /** Thế tay đang giơ chờ ra việc. */
  const posing = useLive((live) => live.sign, null);
  const [act, setAct] = useState<{ name: string; n: number } | null>(null);
  const holding = useLive(doingIn, null);
  useEffect(() => {
    let timer: number | undefined;
    const stop = window.app.onLive((live) => {
      if (!live.act || live.act === 'sign') return;
      const name = live.act === 'pick' && live.picked ? [SLOT, live.picked.ring, live.picked.slot].join(' ') : isSwappable(live.act) ? live.act : `act.${live.act}`;
      setAct((last) => ({ name, n: (last?.n ?? 0) + 1 }));
      window.clearTimeout(timer);
      timer = window.setTimeout(setAct, ACT_SHOWN_MS, null);
    });
    return () => { stop(); window.clearTimeout(timer); };
  }, []);
  const nameOf = (action: Action | null) => action && actionName(action, config.language, platform.os);
  const jobName = (id: string) => nameOf(jobOf(config, id));
  const slotName = (ring: string, slot: string) => nameOf(slotsOf(config, ring as Mode)[Number(slot)] ?? null);
  const waiting = posing && jobName(posing);
  // Vạch chờ phải chạy một mạch, nên nó không nhường chỗ cho tên cú bấm ngay trước đó.
  if (waiting) {
    const ms = waitMs(config, posing);
    return ms === null ? <p className="doing">{waiting}</p> : <p className="doing"><i className="hold" style={{ animationDuration: `${ms}ms` }} /><span>{t('phase.closing', { job: waiting })}</span></p>;
  }
  const name = holding?.startsWith('act.') ? holding : (act?.name ?? holding);
  // Thế có sẵn đã được thay bằng thế khác thì chạm vào không ra việc gì, nên không có tên để báo.
  const text = isSwappable(name) ? (config.gestures[name].takes ? null : jobName(name)) : name?.startsWith(`${SLOT} `) ? slotName(...(name.split(' ').slice(1) as [string, string])) : name && t(name);
  // Bấm liền hai lần thì `n` đổi, nên nhãn nảy lại và thấy được là có cú mới.
  return text && <p key={act?.n} className={`doing ${name === RESTING || name === AWAY ? 'resting' : ''}`}>{text}</p>;
}

function View() {
  const { state: { camera: { width, height } }, t } = useApp();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [light, setLight] = useState<'dark' | 'bright' | null>(null);
  useEffect(() => window.app.onLive((live) => {
    if (canvas.current) draw(canvas.current, live);
    if (live.brightness !== null) setLight(live.brightness < LIGHT.dark ? 'dark' : live.brightness > LIGHT.bright ? 'bright' : null);
  }), []);
  return (
    <div className="view" style={{ '--ratio': width / height || 16 / 9 } as object}>
      <Preview />
      <canvas ref={canvas} />
      <Doing />
      {light && <p className="advice" role="status">{t(`camera.${light}`)}</p>}
    </div>
  );
}

/** Từng thông báo một: bấm xong cái này mới hiện cái trước nó. */
function Notice() {
  const { state: { notices, config: { language } }, t } = useApp();
  const notice = notices.at(-1);
  return notice && (
    <div className="notice" role="status">
      <p>{t(`notice.${notice.code}`, { detail: notice.detail ?? '', seconds: CLOSE_HOLD_MS / 1000, hold: (holdFor(USUAL.victory, 'victory').raised / 1000).toLocaleString(language) })}</p>
      <button type="button" onClick={() => void window.app.dismissNotice(notice.id)}>{t('action.dismiss')}</button>
    </div>
  );
}

/** Đề đang ra. Vạch thời gian là animation CSS dài đúng quãng của đề; đổi đề thì phần tử được dựng lại nên nó chạy lại từ đầu. */
function CueCard({ cue, n, ms }: Extract<Lesson, { type: 'drill' }>) {
  return (
    <div className="cue">
      <CueHand cue={cue} />
      <div key={n} className="time"><i className="hold" style={{ animationDuration: `${ms}ms` }} /></div>
    </div>
  );
}

/** Đang chạy thì là hình camera; không thì là hình thế tay, đổi theo việc đang trỏ tới trong phần hướng dẫn. */
export function Stage({ pose }: { pose: Pose }) {
  const { state: { camera, lesson } } = useApp();
  const isRunning = camera.status === 'running';
  return (
    <div className="stage">
      {isRunning && lesson?.type === 'drill' ? <CueCard {...lesson} /> : isRunning ? <View /> : <div className="poster"><Brush /><CurrentHand pose={pose} /></div>}
      <Notice />
    </div>
  );
}
