import { useEffect, useRef, useState } from 'react';
import { ENGINES, type Live } from '../../shared/ipc';
import type { PointerPoint } from '../../shared/points';
import { Check } from './fields';
import { BONES, placeOf } from './Glyph';
import { useApp, useLive } from './store';

const LIGHT = { dark: 0.2, bright: 0.82 };
const INK = '#eef2ea';
const SIGNAL = '#ff7a45';
const ZONE = 'rgb(255 122 69 / 16%)';

function draw(canvas: HTMLCanvasElement, live: Live, point: PointerPoint): void {
  const scale = window.devicePixelRatio;
  const { clientWidth, clientHeight } = canvas;
  if (canvas.width !== clientWidth * scale) [canvas.width, canvas.height] = [clientWidth * scale, clientHeight * scale];
  const g = canvas.getContext('2d')!;
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.clearRect(0, 0, clientWidth, clientHeight);
  if (live.zone) {
    g.beginPath();
    for (const p of live.zone) g.lineTo(p.x * clientWidth, p.y * clientHeight);
    g.closePath();
    g.fillStyle = ZONE;
    g.fill();
    g.strokeStyle = SIGNAL;
    g.lineWidth = 2;
    g.stroke();
  }
  if (!live.hand) return;
  // Lật gương để tay phải của người dùng nằm bên phải hình.
  const points = live.hand.map((p) => ({ x: (1 - p.x) * clientWidth, y: p.y * clientHeight }));
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.lineJoin = g.lineCap = 'round';
  for (const bone of BONES) {
    g.beginPath();
    bone.forEach((i, n) => (n === 0 ? g.moveTo(points[i]!.x, points[i]!.y) : g.lineTo(points[i]!.x, points[i]!.y)));
    g.stroke();
  }
  g.fillStyle = INK;
  for (const p of points) {
    g.beginPath();
    g.arc(p.x, p.y, 4, 0, Math.PI * 2);
    g.fill();
  }
  const tip = placeOf(points, point);
  g.fillStyle = g.strokeStyle = SIGNAL;
  g.beginPath();
  g.arc(tip.x, tip.y, live.phase === 'pressed' || live.phase === 'dragging' || live.phase === 'switching' ? 12 : 8, 0, Math.PI * 2);
  g.fill();
  if (live.hold > 0) {
    g.lineWidth = 4;
    g.beginPath();
    g.arc(tip.x, tip.y, 20, -Math.PI / 2, -Math.PI / 2 + live.hold * Math.PI * 2);
    g.stroke();
  }
}

/** Cửa sổ này tự mở luồng hình riêng từ cùng camera, chỉ khi người dùng muốn xem. Hình không đi qua đâu khác. */
function Preview() {
  const video = useRef<HTMLVideoElement>(null);
  const { state } = useApp();
  useEffect(() => {
    let stream: MediaStream | null = null;
    let isClosed = false;
    const label = state.camera.label;
    const id = state.camera.devices.find((d) => d.label === label)?.id;
    navigator.mediaDevices.getUserMedia({ video: { ...(id && { deviceId: { exact: id } }), width: state.camera.width, height: state.camera.height } }).then((opened) => {
      if (isClosed) return opened.getTracks().forEach((track) => track.stop());
      stream = opened;
      if (video.current) video.current.srcObject = opened;
    }, (error: Error) => console.warn(`không mở được hình xem trước: ${error.message}`));
    return () => {
      isClosed = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [state.camera.label]);
  return <video ref={video} autoPlay muted playsInline />;
}

const tenth = (v: number) => Math.round(v * 10) / 10;

/** Từng engine mất bao lâu cho một khung hình. Chỉ đọc số khi đang mở. */
function Engines() {
  const { state, t } = useApp();
  const text = useLive((l) => JSON.stringify([...ENGINES.map((e) => l.metrics.engines[e]), { ms: l.metrics.latencyMs, p95: l.metrics.latencyP95 }].map(({ ms, p95 }) => [tenth(ms), tenth(p95)])), '[]');
  const rows = JSON.parse(text) as [ms: number, p95: number][];
  const slowest = ENGINES[rows.slice(0, -1).reduce((top, [ms], i) => (ms > rows[top]![0] ? i : top), 0)];
  const format = (v: number) => `${v.toLocaleString(state.config.language)} ms`;
  return (
    <table className="engines">
      <thead><tr><td /><th scope="col">{t('metrics.typical')}</th><th scope="col">{t('metrics.slow')}</th></tr></thead>
      <tbody>
        {[...ENGINES, 'total' as const].map((name, i) => rows[i] && (
          <tr key={name} className={name === slowest ? 'slowest' : undefined}>
            <th scope="row">{t(name === 'total' ? 'metrics.total' : `engine.${name}`)}{name === slowest && <em>{t('metrics.slowest')}</em>}</th>
            <td>{format(rows[i][0])}</td><td>{format(rows[i][1])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Stage() {
  const { state, profile, t } = useApp();
  const { enabled: hasPointer, mode, point } = profile.pointer;
  const [hasPreview, setPreview] = useState(true);
  const [hasNumbers, setNumbers] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const label = useLive((l) => (l.label ? `${l.label}|${Math.round(l.confidence * 20) * 5}` : ''), '');
  const line = useLive((l) => [l.metrics.fps, l.metrics.engines.vision.ms, l.metrics.latencyMs].map((v) => v.toFixed(0)).join('|'), '');
  const [light, setLight] = useState<number | null>(null);
  useEffect(() => window.app.onLive((live) => {
    if (canvas.current) draw(canvas.current, live, point);
    if (live.brightness !== null) setLight(Math.round(live.brightness * 20) / 20);
  }), [point]);

  const isRunning = state.camera.status === 'running';
  const [gesture, confidence] = label.split('|');
  const [fps, inference, latency] = line.split('|');
  const advice = light === null ? null : light < LIGHT.dark ? 'camera.dark' : light > LIGHT.bright ? 'camera.bright' : null;
  return (
    <section className="stage" aria-label={t('camera.choose')}>
      <div className="view" style={{ aspectRatio: isRunning ? state.camera.width / state.camera.height : 16 / 9 }}>
        {isRunning && hasPreview && <Preview />}
        <canvas ref={canvas} hidden={!isRunning} />
        {!isRunning && <p className="empty">{t(`camera.${state.camera.status}`)}</p>}
        {isRunning && gesture && <p className="label">{t(`gesture.${gesture}`)} <b>{confidence}%</b></p>}
        {isRunning && advice && <p className="advice">{t(advice)}</p>}
      </div>
      <footer>
        {isRunning && hasPointer && mode === 'absolute' && <p>{t('calibration.zone')}</p>}
        <Check label={t('camera.preview')} value={hasPreview} onChange={setPreview} />
        {isRunning && fps && (
          <details onToggle={(e) => setNumbers(e.currentTarget.open)}>
            <summary>{t('metrics.line', { fps, inference: inference!, latency: latency! })}</summary>
            {hasNumbers && <Engines />}
          </details>
        )}
      </footer>
    </section>
  );
}
