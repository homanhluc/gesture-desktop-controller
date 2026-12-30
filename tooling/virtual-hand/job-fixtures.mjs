// Chạy MediaPipe trên bàn tay ảo ở nhiều góc nhìn, ghi landmark thật làm dữ liệu test cho app/tests.
import { createHand, mixPose, POSES } from './hand.mjs';
import { createRecognizer, round, toHands } from './recognizer.mjs';

const VIEWS = [
  {}, { yaw: 20 }, { yaw: -20 }, { pitch: 15 }, { pitch: -20 }, { roll: 15 }, { roll: -15 }, { z: 0.12 }, { z: -0.2 },
  { x: 0.3, y: 0.7, roll: 10 }, { x: 0.7, y: 0.65, roll: -10, yaw: 12 }, { x: 0.35, y: 0.85, pitch: -12, yaw: -12 },
];
// Ảnh tay người thật: bộ mẫu của MediaPipe (Apache 2.0) và Wikimedia Commons (CC0, CC BY, CC BY-SA). Chỉ lưu lại toạ độ landmark.
const MEDIAPIPE = 'https://storage.googleapis.com/mediapipe-';
const COMMONS = 'https://commons.wikimedia.org/wiki/Special:FilePath/';
const PHOTOS = [
  ['fist', `${MEDIAPIPE}assets/fist.jpg`],
  ['victory', `${MEDIAPIPE}assets/victory.jpg`],
  ['thumbUp', `${MEDIAPIPE}assets/thumb_up.jpg`],
  ['thumbUp', `${MEDIAPIPE}tasks/gesture_recognizer/thumbs_up.jpg`],
  ['point', `${MEDIAPIPE}assets/pointing_up.jpg`],
  ['point', `${MEDIAPIPE}tasks/gesture_recognizer/pointing_up.jpg`],
  ['relaxed', `${MEDIAPIPE}tasks/hand_landmarker/woman_hands.jpg`],
  ['pinchOpen', `${COMMONS}OK_Hand_Gesture_(cropped).jpg?width=960`],
];
/** Tay đặt nằm, các ngón ngả ra xa camera. */
const LYING = [{ pitch: -45 }, { pitch: -60 }];
const TOUCHES = ['touchIndex', 'touchMiddle', 'touchRing', 'touchPinky'];
const FLICKS = ['flickIndex', 'flickMiddle', 'flickRing', 'flickPinky'];
/** Nửa đường từ thế nghỉ tới từng thế, để kiểm lúc ngón còn đang đi. */
const halfway = (rest, names) => names.flatMap((name) => [0.25, 0.5, 0.75].flatMap((k) => VIEWS.slice(0, 3).map((view) => ({ name: `${name}${k * 100}`, pose: mixPose(POSES[rest], POSES[name], k), view }))));

const describe = (r, i) => {
  const { label, score, side, landmarks, world } = toHands(r)[i];
  return { label, score, hand: side, landmarks, world };
};

export async function run({ out }, { save, log }) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
  const hand = await createHand(canvas);
  const recognizer = await createRecognizer();
  const cases = [
    ...['palm', 'point', 'victory', 'fist', 'ily', 'pinch', 'pinchOpen'].flatMap((name) => VIEWS.map((view) => ({ name, pose: POSES[name], view }))),
    ...VIEWS.map((view) => ({ name: 'thumbUp', pose: POSES.thumb, view: { x: 0.35, y: 0.5, ...view, roll: 90 + (view.roll ?? 0) } })),
    ...VIEWS.map((view) => ({ name: 'thumbDown', pose: POSES.thumb, view: { x: 0.65, y: 0.5, ...view, roll: -90 + (view.roll ?? 0) } })),
    ...[0.25, 0.5, 0.75].flatMap((k) => VIEWS.slice(0, 7).map((view) => ({ name: `closing${k * 100}`, pose: mixPose(POSES.point, POSES.pinch, k), view }))),
    ...['ready', ...TOUCHES].flatMap((name) => VIEWS.map((view) => ({ name, pose: POSES[name], view }))),
    ...halfway('ready', TOUCHES),
    ...['grip', ...FLICKS].flatMap((name) => VIEWS.map((view) => ({ name, pose: POSES[name], view }))),
    ...halfway('grip', FLICKS),
    ...['grip', ...FLICKS].flatMap((name) => LYING.map((view) => ({ name: `${name}Lying`, pose: POSES[name], view }))),
  ];
  const samples = [];
  let missed = 0;
  let now = 0;
  for (const { name, pose, view } of cases) {
    hand.place(view);
    // Đi từ bàn tay mở tới thế cần đo như người thật, để model bám liên tục thay vì phát hiện lại từ đầu.
    let r;
    for (const k of [0, 0, 0.3, 0.6, 0.85, 1, 1, 1]) {
      hand.pose(mixPose(POSES.palm, pose, k));
      hand.render();
      r = recognizer.recognizeForVideo(canvas, (now += 33));
    }
    if (!r.landmarks[0]) { missed++; log(`không thấy tay: ${name} ${JSON.stringify(view)}`); continue; }
    samples.push({ name, view, aspect: 16 / 9, ...describe(r, 0) });
  }
  await recognizer.setOptions({ runningMode: 'IMAGE', numHands: 2 });
  for (const [name, url] of PHOTOS) {
    const image = await createImageBitmap(await (await fetch(url)).blob());
    const r = recognizer.recognize(image);
    if (!r.landmarks.length) log(`không thấy tay: ${url}`);
    r.landmarks.forEach((_, i) => samples.push({ name, photo: true, aspect: round(image.width / image.height), ...describe(r, i) }));
  }
  await save(out, new TextEncoder().encode(`[\n${samples.map((s) => JSON.stringify(s)).join(',\n')}\n]\n`));
  log(`${samples.length} mẫu, ${missed} ảnh không thấy tay → ${out}`);
}
