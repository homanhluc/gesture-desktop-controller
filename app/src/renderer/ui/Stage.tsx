import { useEffect, useRef, useState } from 'react';
import type { Live } from '../../shared/ipc';
import { BONES, FINGERTIP } from './Glyph';
import { useApp, useLive } from './store';

const LIGHT = { dark: 0.2, bright: 0.82 };
const INK = '#eef2ea';
const SIGNAL = '#ff7a45';

function draw(canvas: HTMLCanvasElement, live: Live): void {
  const scale = window.devicePixelRatio;
  const { clientWidth, clientHeight } = canvas;
  if (canvas.width !== clientWidth * scale) [canvas.width, canvas.height] = [clientWidth * scale, clientHeight * scale];
  const g = canvas.getContext('2d')!;
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.clearRect(0, 0, clientWidth, clientHeight);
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
  const tip = points[FINGERTIP]!;
  g.fillStyle = g.strokeStyle = SIGNAL;
  g.beginPath();
  g.arc(tip.x, tip.y, live.phase === 'pressed' || live.phase === 'dragging' ? 12 : 8, 0, Math.PI * 2);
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

export function Stage() {
  const { state, t } = useApp();
  const [hasPreview, setPreview] = useState(true);
  const canvas = useRef<HTMLCanvasElement>(null);
  const label = useLive((l) => (l.label ? `${l.label}|${Math.round(l.confidence * 20) * 5}` : ''), '');
  const line = useLive((l) => [l.metrics.fps.toFixed(0), l.metrics.inferenceMs.toFixed(0), l.metrics.latencyMs.toFixed(0)].join('|'), '');
  const [light, setLight] = useState<number | null>(null);
  useEffect(() => window.app.onLive((live) => {
    if (canvas.current) draw(canvas.current, live);
    if (live.brightness !== null) setLight(Math.round(live.brightness * 20) / 20);
  }), []);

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
        <label><input type="checkbox" checked={hasPreview} onChange={(e) => setPreview(e.target.checked)} /> {t('camera.preview')}</label>
        {isRunning && fps && <span className="numbers">{t('metrics.line', { fps, inference: inference!, latency: latency! })}</span>}
      </footer>
    </section>
  );
}
