import { useEffect, useRef, useState } from 'react';
import { clamp } from '../../shared/geometry';
import type { Live } from '../../shared/ipc';
import { CLOSE_HOLD_MS, CLOSE_SHOWN_MS, type Touch } from '../../shared/gestures';
import { Hand, type Pose } from './Hand';
import { useApp, useLive } from './store';

/** Độ sáng ngoài khoảng này thì model hay mất tay. */
const LIGHT = { dark: 0.2, bright: 0.82 };
/** Cú bấm chỉ dài một khung hình, nên giữ tên nó lại đủ lâu để đọc. */
const ACT_SHOWN_MS = 900;
const [INK, BONE, FAINT, SUN] = ['#0c333d', '#f2f8f8', 'rgb(242 248 248 / 35%)', '#ffcf40'];
/** Đang giơ chữ V: giữ tiếp là đóng ứng dụng. */
const HOLDING = 'phase.closing';
/** Thấy tay mà con trỏ đứng yên: chưa vào thế dẫn con trỏ, hoặc đang nghỉ. */
const RESTING = 'phase.tracking';
/** Các đốt xương nối 21 điểm của MediaPipe. */
const REST_OF_HAND = [[13, 14, 15, 16], [17, 18, 19, 20], [0, 5, 9, 13, 17, 0]];
const WORKING_FINGERS = [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]];
/** Cỡ nét vẽ dưới đây hợp với hình cao chừng này; hình to nhỏ khác đi thì nét theo. */
const DRAWN_FOR = 360;
const [THUMB, INDEX, MIDDLE] = [4, 8, 12];
const TOUCHING: Record<Touch, readonly number[]> = { index: [THUMB, INDEX], middle: [THUMB, MIDDLE], both: [THUMB, INDEX, MIDDLE] };

/** Việc tay đang làm ở khung hình này. Chụm cả ba ngón thì không có việc gì để báo. */
function doingIn({ phase, touch }: Live): string | null {
  if (phase === 'paused') return null;
  if (phase === 'dragging') return 'act.drag';
  if (phase === 'scrolling') return 'act.scroll';
  if (phase === 'closing') return HOLDING;
  if (touch) return touch === 'both' ? null : `touch.${touch}`;
  return phase === 'move' ? 'guide.move' : phase === 'tracking' ? RESTING : null;
}

function draw(canvas: HTMLCanvasElement, { hand, touch, phase }: Live): void {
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
  const touching = touch ? TOUCHING[touch] : phase === 'move' ? [INDEX] : phase === 'scrolling' ? [THUMB] : phase === 'closing' ? [INDEX, MIDDLE] : [];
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
  dots(touching, SUN, 14);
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
  const { t } = useApp();
  const [act, setAct] = useState<{ name: string; n: number } | null>(null);
  const holding = useLive(doingIn, null);
  useEffect(() => {
    let timer: number | undefined;
    const stop = window.app.onLive((live) => {
      if (!live.act) return;
      const name = `act.${live.act}`;
      setAct((last) => ({ name, n: (last?.n ?? 0) + 1 }));
      window.clearTimeout(timer);
      timer = window.setTimeout(setAct, ACT_SHOWN_MS, null);
    });
    return () => { stop(); window.clearTimeout(timer); };
  }, []);
  // Vạch chờ phải chạy một mạch, nên nó không nhường chỗ cho tên cú bấm ngay trước đó.
  if (holding === HOLDING) return <p className="doing"><i className="hold" style={{ animationDuration: `${CLOSE_SHOWN_MS}ms` }} /><span>{t(HOLDING)}</span></p>;
  const name = holding?.startsWith('act.') ? holding : (act?.name ?? holding);
  // Bấm liền hai lần thì `n` đổi, nên nhãn nảy lại và thấy được là có cú mới.
  return name && <p key={act?.n} className={`doing ${name === RESTING ? 'resting' : ''}`}>{t(name)}</p>;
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
  const { state: { notices }, t } = useApp();
  const notice = notices.at(-1);
  return notice && (
    <div className="notice" role="status">
      <p>{t(`notice.${notice.code}`, { detail: notice.detail ?? '', seconds: CLOSE_HOLD_MS / 1000 })}</p>
      <button type="button" onClick={() => void window.app.dismissNotice(notice.id)}>{t('action.dismiss')}</button>
    </div>
  );
}

/** Đang chạy thì là hình camera; không thì là hình thế tay, đổi theo việc đang trỏ tới trong phần hướng dẫn. */
export function Stage({ pose }: { pose: Pose }) {
  const { state: { camera } } = useApp();
  return (
    <div className="stage">
      {camera.status === 'running' ? <View /> : <Hand pose={pose} />}
      <Notice />
    </div>
  );
}
