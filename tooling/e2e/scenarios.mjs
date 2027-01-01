// Kịch bản tay cho camera giả. Mỗi kịch bản chạy một lần rồi để trống phần còn lại, tránh lặp lại khi video quay vòng.
const END = [{ pose: null, ms: 20000 }];

/** Tay thả lỏng như đang cầm cốc: thế lúc nghỉ, từ đó từng cú chạm xuất phát. */
const REST = 'ready';
// Người thật đưa tay mở vào khung hình rồi mới thả lỏng; bộ phát hiện của MediaPipe cũng dễ bắt bàn tay mở hơn.
const enter = [{ pose: null, ms: 1500 }, { pose: 'palm', x: 0.5, y: 1.0, ms: 33 }, { y: 0.8, ms: 400 }, { pose: REST, ms: 200 }, { ms: 1000 }];
/** Con trỏ chỉ đi theo tay lúc ngón trỏ duỗi thẳng. */
const POINT = { pose: 'point', ms: 200 };
/** Dẫn con trỏ ra giữa ứng dụng đích (lúc đầu nó nằm trên cửa sổ app) rồi thả lỏng tay. */
const AIM = [POINT, { x: 0.55, y: 0.78, ms: 700 }, { ms: 500 }, { pose: REST, ms: 200 }, { ms: 200 }];
/** Đưa ngón vào chạm, làm gì đó trong lúc giữ, rồi mở ra. */
const hold = (pose, ...during) => [{ pose, ms: 130 }, ...during, { pose: REST, ms: 130 }];
const tap = (pose) => hold(pose, { ms: 150 });
/** Nắm tay, chìa ngón cái ra rồi chờ hơn một giây cho cú vuốt có hiệu lực. */
const THUMB = [{ pose: 'thumb', roll: -20, ms: 400 }, { ms: 1500 }];
/** GTK và GNOME chỉ nhận double click khi hai lần bấm cách nhau dưới 400 ms, nên hai cú phải liền tay. */
const doubleTap = [1, 2].flatMap((n) => [{ pose: 'touchIndex', ms: 100 }, { ms: 60 }, { pose: REST, ms: 100 }, ...(n === 1 ? [{ ms: 60 }] : [])]);
/** Chạm ngón trỏ, giữ tới lúc app nhấn xuống, rồi mới đưa tay đi. */
const startDrag = [...AIM, { pose: 'touchIndex', ms: 130 }, { ms: 400 }, { x: 0.47, y: 0.81, ms: 900 }];

/** Đưa tay vào, di chuyển, click, double click, kéo thả, chuột phải. */
const basics = [
  ...enter,
  ...AIM,
  ...tap('touchIndex'), { ms: 900 },
  ...doubleTap, { ms: 900 },
  ...hold('touchIndex', { ms: 400 }, { x: 0.47, y: 0.81, ms: 900 }, { ms: 200 }), { ms: 700 },
  ...tap('touchMiddle'), { ms: 900 },
  ...END,
];
/** Giơ chữ V tới khi vòng chọn nhanh mở ra (1,2 giây) và người dùng kịp nhìn, rồi gập về chỉ một ngón. */
const openWheel = [{ pose: 'victory', ms: 130 }, { ms: 1900 }, { pose: 'point', ms: 150 }, { ms: 500 }];
/** Giơ bốn ngón là vòng chế độ mở ngay, rồi gập về chỉ một ngón. */
const openModes = [{ pose: 'four', ms: 130 }, { ms: 900 }, { pose: 'point', ms: 150 }, { ms: 500 }];
/** Đang chỉ vào một ô thì bấm, giữ chừng này. */
const press = (ms) => [{ pose: 'touchIndex', ms: 130 }, { ms }, { pose: 'point', ms: 130 }, { ms: 700 }];

/** Các kịch bản quay lật gương để thành tay trái. */
export const LEFT_HANDED = ['leftBasics'];
export const SCENARIOS = {
  basics,
  // Bàn tay trái đi đúng đường của basics: video sẽ lật gương nên đường đi phải lật trước.
  leftBasics: basics.map((step) => (step.x === undefined ? step : { ...step, x: 1 - step.x })),
  // Đang kéo thì đưa tay sang phải hẳn, qua mép màn, rồi mới thả.
  roam: [...enter, ...AIM, { pose: 'touchIndex', ms: 130 }, { ms: 400 }, { x: 0.85, ms: 1100 }, { ms: 400 }, { pose: REST, ms: 130 }, { ms: 900 }, ...END],
  // Giơ ngón cái, lắc cổ tay lên, đưa về, chờ, rồi lắc xuống, đưa về: chỉ hai lần vuốt làm trang chạy.
  scroll: [
    ...enter, ...AIM, ...THUMB,
    { roll: 20, ms: 500 }, { ms: 500 }, { roll: -20, ms: 400 }, { ms: 300 }, { roll: 20, ms: 400 }, { ms: 1400 }, { roll: -20, ms: 500 }, { ms: 500 }, { roll: 0, ms: 300 },
    { pose: 'fist', ms: 200 }, { ms: 300 }, { pose: REST, roll: 0, ms: 400 }, { ms: 700 }, ...END,
  ],
  // Đang cuộn thì nắm tay lại, rồi đưa nắm tay đi xuống.
  scrollFist: [
    ...enter, ...AIM,
    ...THUMB, { roll: 20, ms: 500 }, { ms: 300 }, { pose: 'fist', ms: 200 }, { ms: 500 }, { y: 0.88, ms: 500 }, { ms: 1000 },
    { pose: REST, roll: 0, y: 0.78, ms: 400 }, { ms: 700 }, ...END,
  ],
  // Nắm nghỉ rồi bung ba ngón để mở chỗ chọn ứng dụng, làm lần nữa để đóng.
  apps: [
    ...enter, ...AIM,
    { pose: 'fist', ms: 200 }, { ms: 500 }, { pose: 'burst', ms: 130 }, { ms: 1500 }, { pose: REST, ms: 200 }, { ms: 1000 },
    { pose: 'fist', ms: 200 }, { ms: 500 }, { pose: 'burst', ms: 130 }, { ms: 1500 }, { pose: REST, ms: 200 }, { ms: 700 },
    ...END,
  ],
  // Giơ chữ V giữ yên để đóng ứng dụng. Giữ lâu gấp đôi mức cần: vẫn chỉ được ra một lần.
  close: [...enter, ...AIM, ...hold('victory', { ms: 4200 }), { ms: 1500 }, ...END],
  // Vòng chọn nhanh bốn lần: sang trái rồi bấm; nắm tay nghỉ lúc đang sáng một ô; sáng một ô rồi hạ tay; sang phải, bấm và giữ.
  wheel: [
    ...enter, ...AIM,
    ...openWheel, { x: 0.5, ms: 300 }, { ms: 600 }, ...press(150), { pose: REST, x: 0.55, ms: 300 }, { ms: 600 },
    ...openWheel, { x: 0.5, ms: 300 }, { ms: 500 }, { pose: 'fist', ms: 150 }, { ms: 1300 }, { pose: REST, x: 0.55, ms: 300 }, { ms: 800 },
    ...openWheel, { x: 0.5, ms: 300 }, { ms: 500 }, { y: 1.35, ms: 400 },
    ...enter, ...AIM,
    ...openWheel, { x: 0.6, ms: 300 }, { ms: 600 }, ...press(1600), { pose: REST, ms: 200 }, { ms: 900 },
    ...END,
  ],
  // Bốn ngón mở vòng chế độ: sang phải bấm Media, vòng Media mở tiếp, đưa sang trái bấm Bài trước, rồi chỉ và bấm chuột như thường.
  modes: [
    ...enter, ...AIM,
    ...openModes, { x: 0.6, ms: 300 }, { ms: 600 }, ...press(150), { x: 0.5, ms: 400 }, { ms: 600 }, ...press(150),
    { pose: REST, ms: 200 }, { ms: 900 }, ...tap('touchIndex'), { ms: 900 }, ...END,
  ],
  // Giơ ngón cái, trỏ, út ba lần làm mẫu, rồi giơ lần thứ tư để dùng.
  sign: [...enter, { ms: 2500 }, ...[1, 2, 3].flatMap(() => [...hold('ily', { ms: 1700 }), { ms: 500 }]), { ms: 500 }, ...AIM, ...hold('ily', { ms: 1500 }), { ms: 700 }, ...END],
  // Chụm ba ngón, thả ngay hay giữ lâu: không ra gì.
  threeQuick: [...enter, ...AIM, ...tap('touchBoth'), { ms: 700 }, ...hold('touchBoth', { ms: 3000 }), { ms: 1500 }, ...END],
  // Giữ ngón giữa cho kính lúp mở, để yên một lúc cho còn kịp nhìn, rồi bấm.
  lens: [...enter, ...AIM, ...hold('touchMiddle', { ms: 1200 }), { ms: 2500 }, ...tap('touchIndex'), { ms: 1500 }, ...END],
  // Chỉ vào một chỗ, giữ yên thật lâu, rồi bấm.
  focus: [...enter, ...AIM, POINT, { y: 0.84, ms: 500 }, { ms: 9000 }, ...tap('touchIndex'), { ms: 1500 }, ...END],
  // Nắm tay nghỉ, đưa nắm tay đi chỗ khác, mở ra rồi hạ tay khỏi khung hình.
  rest: [
    ...enter, ...AIM,
    { pose: 'fist', ms: 200 }, { ms: 800 }, { x: 0.45, y: 0.85, ms: 500 }, { ms: 300 },
    { pose: REST, ms: 200 }, { ms: 700 }, { y: 1.35, ms: 500 }, { ms: 500 },
    ...END,
  ],
  // Chụm ba ngón để thôi hiệu chỉnh, rồi đưa tay qua lại cho phần còn lại của ca.
  cancel: [...enter, { ms: 1500 }, ...tap('touchBoth'), { ms: 700 }, POINT, ...Array.from({ length: 8 }, () => [{ x: 0.56, ms: 700 }, { x: 0.46, ms: 700 }]).flat(), ...END],
  // Bàn tay thả lỏng, ngón trỏ cong, đưa qua lại: không phải thế dẫn con trỏ.
  openStill: [
    ...enter,
    { x: 0.42, ms: 600 }, { x: 0.58, ms: 700 }, { y: 0.72, ms: 500 }, { x: 0.45, ms: 600 }, { y: 0.84, ms: 600 }, { ms: 500 },
    ...END,
  ],
  // Đang dẫn con trỏ thì nắm tay lại, rồi đưa nắm tay đi xa.
  fistStop: [
    ...enter, POINT,
    { x: 0.56, ms: 700 }, { pose: 'fist', ms: 200 }, { x: 0.42, ms: 700 }, { y: 0.7, ms: 500 }, { x: 0.56, ms: 600 }, { ms: 500 },
    ...END,
  ],
  // Làm trọn hiệu chỉnh: để yên ở chỗ nghỉ, rồi trái, phải, lên, xuống, tới đâu dừng ở đó một chút.
  calibrate: [
    ...enter, POINT,
    { ms: 2600 },
    { x: 0.43, ms: 500 }, { ms: 1200 },
    { x: 0.57, ms: 700 }, { ms: 1200 },
    { x: 0.5, y: 0.73, ms: 600 }, { ms: 1200 },
    { y: 0.86, ms: 600 }, { ms: 1200 },
    { y: 0.8, ms: 400 }, { ms: 600 },
    ...END,
  ],
  // Đang kéo thì tay biến mất khỏi khung hình.
  loseHand: [...enter, ...startDrag, { ms: 300 }, ...END],
  // Giữ kéo thật lâu, để dừng, giết app hoặc rút camera giữa chừng.
  holdDrag: [...enter, ...startDrag, { ms: 15000 }, ...END],
  // Chỉ để đo tài nguyên: tay lúc nào cũng trong hình, dẫn con trỏ rồi bấm, quay vòng không có đoạn trống.
  busy: [{ pose: 'palm', x: 0.5, y: 0.78, ms: 400 }, { pose: REST, ms: 200 }, ...Array.from({ length: 6 }, () => [POINT, { x: 0.58, ms: 800 }, { x: 0.44, y: 0.74, ms: 900 }, { x: 0.5, y: 0.78, ms: 500 }, { pose: REST, ms: 200 }, ...tap('touchIndex'), { ms: 300 }]).flat()],
  // Chỉ để đo tài nguyên: người dùng không giơ tay.
  away: END,
};

/** Từ lúc camera mở tới lúc tay rời khung hình, ms. */
export const lengthOf = (name) => SCENARIOS[name].slice(0, -1).reduce((sum, { ms }) => sum + ms, 0);
