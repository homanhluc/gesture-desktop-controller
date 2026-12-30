// Kịch bản tay cho camera giả. Mỗi kịch bản chạy một lần rồi để trống phần còn lại, tránh lặp lại khi video quay vòng.
const END = [{ pose: null, ms: 20000 }];

/** Thế tay lúc nghỉ của từng kiểu: `flick` nắm hờ rồi búng một ngón ra, `touch` thả lỏng rồi chạm một ngón vào ngón cái. */
const RESTS = { flick: 'grip', touch: 'ready' };
export const STYLES = Object.keys(RESTS);

function scenariosFor(style) {
  const rest = RESTS[style];
  // Người thật đưa tay mở vào khung hình rồi mới thả lỏng; bộ phát hiện của MediaPipe cũng dễ bắt bàn tay mở hơn.
  const enter = [{ pose: null, ms: 1500 }, { pose: 'palm', x: 0.5, y: 1.0, ms: 33 }, { y: 0.8, ms: 400 }, { pose: rest, ms: 200 }, { ms: 1000 }];
  /** Đưa một ngón ra làm việc của nó, làm gì đó trong lúc giữ, rồi cho ngón về. */
  const hold = (finger, ...during) => [{ pose: `${style}${finger}`, ms: 130 }, ...during, { pose: rest, ms: 130 }];
  const tap = (finger) => hold(finger, { ms: 150 });
  /** GTK và GNOME chỉ nhận double click khi hai lần bấm cách nhau dưới 400 ms, nên hai cú phải liền tay. */
  const doubleTap = [1, 2].flatMap((n) => [{ pose: `${style}Index`, ms: 100 }, { ms: 60 }, { pose: rest, ms: 100 }, ...(n === 1 ? [{ ms: 60 }] : [])]);

  return {
    // Đưa tay vào, di chuyển, click, double click, kéo thả, chuột phải, lùi trang, mở cả bàn tay, cuộn hai ngón.
    basics: [
      ...enter,
      { x: 0.55, y: 0.78, ms: 700 }, { ms: 500 },
      ...tap('Index'), { ms: 900 },
      ...doubleTap, { ms: 900 },
      ...hold('Index', { ms: 200 }, { x: 0.47, y: 0.81, ms: 900 }, { ms: 200 }), { ms: 700 },
      ...tap('Middle'), { ms: 900 },
      ...tap('Ring'), { ms: 900 },
      { pose: 'palm', ms: 130 }, { ms: 500 }, { pose: rest, ms: 130 }, { ms: 700 },
      { pose: 'victory', ms: 100 }, { ms: 500 }, { y: 0.91, ms: 400 }, { ms: 700 }, { pose: 'fist', ms: 200 }, { ms: 300 },
      ...END,
    ],
    // Hai cú cách nhau 440 ms: chậm hơn mức double click của GTK.
    slowDouble: [...enter, ...tap('Index'), { ms: 30 }, ...tap('Index'), { ms: 700 }, ...END],
    // Một cú nhanh ngón út để về ứng dụng trước, rồi giữ ngón út và đưa tay sang phải để chọn ứng dụng xa hơn.
    apps: [
      ...enter,
      { x: 0.6, ms: 500 }, { ms: 500 },
      ...tap('Pinky'), { ms: 1500 },
      ...hold('Pinky', { ms: 600 }, { x: 0.645, ms: 300 }, { ms: 600 }), { ms: 700 },
      ...END,
    ],
    // Giữ bảng chọn ứng dụng thật lâu, để giết app giữa chừng.
    holdApps: [...enter, { x: 0.6, ms: 500 }, { pose: `${style}Pinky`, ms: 130 }, { ms: 15000 }, ...END],
    // Vuốt phải sang màn bên phải, trỏ ở đó, vuốt trái quay về.
    screens: [
      ...enter,
      { x: 0.36, ms: 500 }, { ms: 500 },
      { pose: 'palm', ms: 130 }, { ms: 300 }, { x: 0.74, ms: 260 }, { ms: 200 }, { pose: rest, ms: 130 }, { ms: 700 }, { x: 0.7, y: 0.76, ms: 500 }, { ms: 900 },
      { pose: 'palm', ms: 130 }, { ms: 300 }, { x: 0.32, ms: 260 }, { ms: 200 }, { pose: rest, ms: 130 }, { ms: 1400 },
      { pose: 'fist', ms: 200 }, { ms: 300 },
      ...END,
    ],
    // Xoè tay giữ yên để tạm dừng, di tay và động ngón lúc đang dừng, rồi xoè tay giữ yên để tiếp tục.
    pause: [
      ...enter,
      { pose: 'palm', ms: 130 }, { ms: 2200 }, { pose: rest, ms: 130 }, { ms: 500 }, { x: 0.6, ms: 400 }, ...hold('Index', { ms: 200 }), { ms: 400 }, ...hold('Pinky', { ms: 200 }), { ms: 900 },
      { pose: 'palm', ms: 130 }, { ms: 2200 }, { pose: rest, ms: 130 }, { ms: 900 },
      ...END,
    ],
    // Mỗi ngón một cú, cách nhau đủ xa để không cú nào dính vào cú trước.
    fingers: [...enter, { x: 0.55, y: 0.78, ms: 500 }, { ms: 500 }, ...['Index', 'Middle', 'Ring', 'Pinky'].flatMap((finger) => [...tap(finger), { ms: 900 }]), ...END],
    // Làm trọn hiệu chỉnh: để yên ở chỗ nghỉ, rồi trái, phải, lên, xuống, tới đâu dừng ở đó một chút.
    calibrate: [
      ...enter,
      { ms: 2600 },
      { x: 0.43, ms: 500 }, { ms: 1200 },
      { x: 0.57, ms: 700 }, { ms: 1200 },
      { x: 0.5, y: 0.73, ms: 600 }, { ms: 1200 },
      { y: 0.86, ms: 600 }, { ms: 1200 },
      { y: 0.8, ms: 400 }, { ms: 600 },
      ...END,
    ],
    // Đang kéo thì tay biến mất khỏi khung hình.
    loseHand: [...enter, { pose: `${style}Index`, ms: 130 }, { ms: 200 }, { x: 0.56, y: 0.77, ms: 600 }, { ms: 300 }, ...END],
    // Giữ kéo thật lâu, để giết app hoặc rút camera giữa chừng.
    holdDrag: [...enter, { pose: `${style}Index`, ms: 130 }, { ms: 200 }, { x: 0.56, y: 0.77, ms: 600 }, { ms: 15000 }, ...END],
  };
}

export const SCENARIOS = Object.fromEntries(STYLES.map((style) => [style, scenariosFor(style)]));

/** Từ lúc camera mở tới lúc tay rời khung hình, ms. Hai kiểu tay đi cùng một nhịp nên dài như nhau. */
export const lengthOf = (name) => SCENARIOS[STYLES[0]][name].slice(0, -1).reduce((sum, { ms }) => sum + ms, 0);
