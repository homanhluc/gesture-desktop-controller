// Bàn tay 3D có khớp (WebXR generic-hand, giấy phép MIT) render giống ảnh webcam, đủ thật để MediaPipe nhận ra.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const FINGERS = { i: 'index', m: 'middle', r: 'ring', p: 'pinky' };
const RAD = Math.PI / 180;
export const VIEW = { fov: 42, distance: 0.6 };

const OPEN = [6, 6, 4];
const CURLED = [78, 98, 55];
/** t: 9 góc ngón cái (3 khớp × xyz). i/m/r/p: [gốc, giữa, đầu, xoè] của trỏ/giữa/áp út/út, độ. */
export const POSES = {
  palm: { t: [0, 0, 0, 0, 0, 0, 0, 0, 0], i: [...OPEN, 6], m: [...OPEN, 0], r: [...OPEN, -5], p: [...OPEN, -12] },
  point: { t: [-18, 0, 0, -22, 0, 0, -20, 0, 0], i: [4, 5, 3, 0], m: [...CURLED, 0], r: [...CURLED, 0], p: [...CURLED, 0] },
  // Bung ba ngón: cái, trỏ, giữa xoè hết cỡ, hai ngón kia vẫn gập.
  burst: { t: [0, 0, 0, 0, 0, 0, 0, 0, 0], i: [...OPEN, 6], m: [...OPEN, 0], r: [...CURLED, 0], p: [...CURLED, 0] },
  // Chữ V: ngón cái gập lên ngón áp út như người ta vẫn giơ. `poised` y hệt, chỉ khác là ngón cái chờ trước lòng bàn tay: lúc sắp bấm chuột phải.
  victory: { t: [-42, 11, 0, -32, 4, 0, -23, 0, 0], i: [4, 5, 3, 9], m: [4, 5, 3, -7], r: [...CURLED, 0], p: [...CURLED, 0] },
  // Bốn ngón thẳng gần khép nhau, ngón cái gập vào lòng bàn tay như lúc giơ chữ V.
  four: { t: [-42, 11, 0, -32, 4, 0, -23, 0, 0], i: [...OPEN, 3], m: [...OPEN, 0], r: [...OPEN, -3], p: [...OPEN, -7] },
  poised: { t: [-25, -18, 0, -28, 0, 0, -30, 0, 0], i: [4, 5, 3, 9], m: [4, 5, 3, -7], r: [...CURLED, 0], p: [...CURLED, 0] },
  fist: { t: [-25, -18, 0, -30, 0, 0, -30, 0, 0], i: [...CURLED, 0], m: [...CURLED, 0], r: [...CURLED, 0], p: [...CURLED, 0] },
  thumb: { t: [6, 6, 0, 4, 0, 0, 4, 0, 0], i: [...CURLED, 0], m: [...CURLED, 0], r: [...CURLED, 0], p: [...CURLED, 0] },
  ily: { t: [0, 0, 0, 0, 0, 0, 0, 0, 0], i: [...OPEN, 6], m: [...CURLED, 0], r: [...CURLED, 0], p: [...OPEN, -8] },
  // Kiếm quyết, thế dẫn con trỏ: trỏ và giữa duỗi thẳng khép song song (đầu ngón cách nhau ≤ 0,2 lòng bàn tay), ngón cái xa cả hai.
  sword: { t: [-3, -4, 0, -6, 0, 0, -7, 0, 0], i: [4, 5, 3, -9], m: [4, 5, 3, 2.5], r: [62, 76, 40, -4], p: [60, 72, 36, -10] },
  // Nghiệm của bài toán "hai đầu ngón chạm nhau", tìm bằng tối ưu ngẫu nhiên.
  pinch: { t: [-25.9, 3.1, 0, -18.9, 11.1, 0, -24.1, 0, 0], i: [53.3, 44.9, 40, 0], m: [...CURLED, 0], r: [...CURLED, 0], p: [...CURLED, 0] },
  // Tay thả lỏng như đang cầm cốc: thế lúc nghỉ. Các cú chạm giải từ thế này, ngón bên cạnh bị kéo theo một phần như tay thật.
  ready: { t: [-3, -4, 0, -6, 0, 0, -7, 0, 0], i: [28, 52, 23, 5], m: [30, 52, 23, 0], r: [31, 50, 23, -4], p: [29, 46, 21, -10] },
  touchIndex: { t: [-22.6, 7.7, 0, -18, 4.2, 0, -9.9, 0, 0], i: [49.3, 51.4, 28.1, 5], m: [32.6, 51.9, 23.6, 0], r: [31, 50, 23, -4], p: [29, 46, 21, -10] },
  // Ngón giữa còn duỗi (độ duỗi từ 1, như chuột phải thật) và ngón trỏ đứng ngoài hẳn: trỏ còn gần ngón cái thì thành chụm ba ngón.
  touchMiddle: { t: [-30.9, 12.3, 0, -16.6, 12.3, 0, -25.7, 0, 0], i: [28, 26.7, 24.6, 2.5], m: [54.7, 47.6, 23.2, 10.6], r: [40.3, 51.6, 26.1, -4], p: [33.6, 46.8, 22.6, -10] },
  // Ngón trỏ và giữa khép sát nhau, cùng đưa tới đầu ngón cái, áp út và út cong. Nghiệm "ba đầu ngón gần nhau" trên 10 góc tay.
  touchBoth: { t: [-29.9, 20.9, 0, -30.1, -8.3, 0, -15, 0, 0], i: [47.1, 50.9, 12.3, -15.1], m: [52.4, 54.9, 31, -3], r: [62, 76, 40, -4], p: [60, 72, 36, -10] },
};
// Chạm thẳng từ kiếm quyết: chỉ ngón chạm co lại, ngón kia vẫn thẳng, áp út và út vẫn cong. Chụm ba thì dùng touchBoth.
const { sword } = POSES;
POSES.swordTouchIndex = { ...POSES.touchIndex, m: sword.m, r: sword.r, p: sword.p };
POSES.swordTouchMiddle = { ...POSES.touchMiddle, i: sword.i, r: sword.r, p: sword.p };
POSES.pinchOpen = { ...POSES.pinch, m: [12, 14, 8, 0], r: [8, 10, 6, 0], p: [6, 8, 4, -8] };

export const mixPose = (a, b, k) => Object.fromEntries(Object.keys(a).map((f) => [f, a[f].map((v, n) => v + (b[f][n] - v) * k)]));

const ease = (k) => k * k * (3 - 2 * k);
/**
 * Diễn kịch bản [{ pose, x, y, ms }], mỗi khung hình vẽ xong thì trả về thời điểm (ms) và thế tay đang tới. x, y là vị trí cổ tay
 * theo góc nhìn người dùng, pitch và roll là góc lắc cổ tay cộng thêm vào `place`; pose null là không có tay; `place` là góc tay của cả kịch bản.
 */
export function* play(hand, steps, fps, place = {}) {
  let from = { pose: null, x: 0.5, y: 0.5, pitch: 0, roll: 0 };
  let [start, n] = [0, 0];
  for (const step of steps) {
    const to = { ...from, ...step };
    for (; (n * 1000) / fps < start + step.ms; n++) {
      const t = (n * 1000) / fps;
      const k = ease((t - start) / step.ms);
      if (to.pose) {
        hand.pose(mixPose(POSES[from.pose ?? to.pose], POSES[to.pose], k));
        const at = (key) => from[key] + (to[key] - from[key]) * k;
        hand.place({ ...place, x: at('x'), y: at('y'), pitch: (place.pitch ?? 0) + at('pitch'), roll: (place.roll ?? 0) + at('roll') });
      } else hand.place({ x: 5, y: 5 });
      hand.render();
      yield { t, pose: to.pose };
    }
    start += step.ms;
    from = to;
  }
}

function background() {
  const c = document.createElement('canvas');
  [c.width, c.height] = [640, 360];
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 640, 360);
  sky.addColorStop(0, '#8d97a0');
  sky.addColorStop(1, '#5a6068');
  g.fillStyle = sky;
  g.fillRect(0, 0, 640, 360);
  g.filter = 'blur(14px)';
  for (const [x, y, w, h, color] of [[40, 40, 150, 200, '#4a4f57'], [420, 30, 180, 120, '#b9c0c6'], [230, 200, 160, 160, '#6d5f52'], [520, 220, 100, 140, '#39424c']]) {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export async function createHand(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(canvas.width, canvas.height, false);
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.background = background();
  const camera = new THREE.PerspectiveCamera(VIEW.fov, canvas.width / canvas.height, 0.05, 10);
  camera.position.z = VIEW.distance;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7566, 1.7));
  const key = new THREE.DirectionalLight(0xfff2e6, 2.2);
  key.position.set(-0.5, 0.8, 1);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -0.5, right: 0.5, top: 0.5, bottom: -0.5, near: 0.1, far: 3 });
  key.shadow.bias = -0.0008;
  scene.add(key);

  const { scene: model } = await new GLTFLoader().loadAsync('app://rig/assets/right.glb');
  model.updateMatrixWorld(true);
  const joints = {};
  const skin = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.8, 0.52, 0.4), roughness: 0.62 });
  model.traverse((o) => {
    if (/^(wrist|thumb|.*finger)/.test(o.name)) joints[o.name] = o;
    if (o.isSkinnedMesh) Object.assign(o, { material: skin, frustumCulled: false, castShadow: true, receiveShadow: true });
  });
  // GLB để mọi khớp phẳng cùng cấp; nối lại thành chuỗi để gập ngón kéo theo các đốt sau.
  const chain = (names) => names.reduce((parent, name) => (parent.attach(joints[name]), joints[name]), joints.wrist);
  chain(['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip']);
  for (const f of Object.values(FINGERS)) chain(['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((s) => `${f}-finger-${s}`));

  const wrist = joints.wrist.getWorldPosition(new THREE.Vector3());
  const upright = new THREE.Group();
  upright.add(model);
  model.position.sub(wrist);
  // Ngón hướng lên, lòng bàn tay quay về camera.
  upright.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0), new THREE.Vector3(-1, 0, 0)));
  const root = new THREE.Group();
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.027, 0.5, 8, 24), skin);
  arm.scale.set(1.05, 1, 0.75);
  arm.position.set(0, -0.265, 0);
  arm.castShadow = arm.receiveShadow = true;
  root.add(upright, arm);
  scene.add(root);

  const rest = Object.fromEntries(Object.entries(joints).map(([k, o]) => [k, o.quaternion.clone()]));
  const euler = new THREE.Euler();
  const q = new THREE.Quaternion();
  const rotate = (name, x, y = 0, z = 0) => joints[name].quaternion.copy(rest[name]).multiply(q.setFromEuler(euler.set(x * RAD, y * RAD, z * RAD)));
  const height = 2 * VIEW.distance * Math.tan((VIEW.fov / 2) * RAD);
  const width = height * camera.aspect;

  return {
    pose(p) {
      ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal'].forEach((j, n) => rotate(j, ...p.t.slice(n * 3, n * 3 + 3)));
      for (const [k, f] of Object.entries(FINGERS)) {
        const [base, middle, tip, spread] = p[k];
        rotate(`${f}-finger-phalanx-proximal`, -base, spread);
        rotate(`${f}-finger-phalanx-intermediate`, -middle);
        rotate(`${f}-finger-phalanx-distal`, -tip);
      }
    },
    /** x, y: vị trí cổ tay theo góc nhìn người dùng (0..1, trái sang phải); camera thật thấy ảnh ngược lại. */
    place({ x = 0.5, y = 0.75, z = 0, roll = 0, yaw = 0, pitch = 0 }) {
      root.position.set((0.5 - x) * width, (0.5 - y) * height, z);
      root.rotation.set(pitch * RAD, yaw * RAD, roll * RAD);
    },
    hide: (hidden) => { root.visible = !hidden; },
    /** Vị trí thật của đầu ngón trỏ, cùng hệ toạ độ với place(). */
    tip() {
      root.updateMatrixWorld(true);
      const p = joints['index-finger-tip'].getWorldPosition(new THREE.Vector3()).project(camera);
      return { x: 1 - (p.x + 1) / 2, y: (1 - p.y) / 2 };
    },
    render: () => renderer.render(scene, camera),
  };
}
