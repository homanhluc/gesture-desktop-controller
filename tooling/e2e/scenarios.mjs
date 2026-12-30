// Kịch bản tay cho camera giả. Mỗi kịch bản chạy một lần rồi để trống phần còn lại, tránh lặp lại khi video quay vòng.
const END = [{ pose: null, ms: 20000 }];
// Người thật đưa tay mở vào khung hình rồi mới thả lỏng; bộ phát hiện của MediaPipe cũng dễ bắt bàn tay mở hơn.
const ENTER = [{ pose: null, ms: 1500 }, { pose: 'palm', x: 0.5, y: 1.0, ms: 33 }, { y: 0.8, ms: 400 }, { pose: 'ready', ms: 200 }, { ms: 1000 }];
/** Khép một ngón vào ngón cái, làm gì đó trong lúc giữ, rồi mở ra. */
const hold = (finger, ...during) => [{ pose: `touch${finger}`, ms: 130 }, ...during, { pose: 'ready', ms: 130 }];
const tap = (finger) => hold(finger, { ms: 150 });
/** GTK và GNOME chỉ nhận double click khi hai lần bấm cách nhau dưới 400 ms, nên hai cú chạm phải liền tay. */
const doubleTap = [{ pose: 'touchIndex', ms: 100 }, { ms: 60 }, { pose: 'ready', ms: 100 }, { ms: 60 }, { pose: 'touchIndex', ms: 100 }, { ms: 60 }, { pose: 'ready', ms: 100 }];

export const SCENARIOS = {
  // Đưa tay vào, di chuyển, click, double click, kéo thả, chuột phải, lùi trang, cuộn hai ngón.
  basics: [
    ...ENTER,
    { x: 0.55, y: 0.78, ms: 700 }, { ms: 500 },
    ...tap('Index'), { ms: 900 },
    ...doubleTap, { ms: 900 },
    ...hold('Index', { ms: 200 }, { x: 0.47, y: 0.81, ms: 900 }, { ms: 200 }), { ms: 700 },
    ...tap('Middle'), { ms: 900 },
    ...tap('Pinky'), { ms: 900 },
    { pose: 'victory', ms: 100 }, { ms: 500 }, { y: 0.91, ms: 400 }, { ms: 700 }, { pose: 'fist', ms: 200 }, { ms: 300 },
    ...END,
  ],
  // Hai cú chạm cách nhau 440 ms: chậm hơn mức double click của GTK.
  slowDouble: [...ENTER, ...tap('Index'), { ms: 30 }, ...tap('Index'), { ms: 700 }, ...END],
  // Chạm nhanh ngón áp út để về ứng dụng trước, rồi chạm giữ và đưa tay sang phải để chọn ứng dụng xa hơn.
  apps: [
    ...ENTER,
    { x: 0.6, ms: 500 }, { ms: 500 },
    ...tap('Ring'), { ms: 1500 },
    ...hold('Ring', { ms: 600 }, { x: 0.645, ms: 300 }, { ms: 600 }), { ms: 700 },
    ...END,
  ],
  // Giữ bảng chọn ứng dụng thật lâu, để giết app giữa chừng.
  holdApps: [...ENTER, { x: 0.6, ms: 500 }, { pose: 'touchRing', ms: 130 }, { ms: 15000 }, ...END],
  // Vuốt phải sang màn bên phải, trỏ ở đó, vuốt trái quay về.
  screens: [
    ...ENTER,
    { x: 0.36, ms: 500 }, { ms: 500 },
    { pose: 'palm', ms: 130 }, { ms: 300 }, { x: 0.74, ms: 260 }, { ms: 200 }, { pose: 'ready', ms: 130 }, { ms: 700 }, { x: 0.7, y: 0.76, ms: 500 }, { ms: 900 },
    { pose: 'palm', ms: 130 }, { ms: 300 }, { x: 0.32, ms: 260 }, { ms: 200 }, { pose: 'ready', ms: 130 }, { ms: 1400 },
    { pose: 'fist', ms: 200 }, { ms: 300 },
    ...END,
  ],
  // Xoè tay giữ yên để tạm dừng, di và chạm lúc đang dừng, rồi xoè tay giữ yên để tiếp tục.
  pause: [
    ...ENTER,
    { pose: 'palm', ms: 130 }, { ms: 2200 }, { pose: 'ready', ms: 130 }, { ms: 500 }, { x: 0.6, ms: 400 }, ...hold('Index', { ms: 200 }), { ms: 400 }, ...hold('Ring', { ms: 200 }), { ms: 900 },
    { pose: 'palm', ms: 130 }, { ms: 2200 }, { pose: 'ready', ms: 130 }, { ms: 900 },
    ...END,
  ],
  // Chạm từng ngón một lần, cách nhau đủ xa để không cú nào dính vào cú trước.
  touches: [...ENTER, { x: 0.55, y: 0.78, ms: 500 }, { ms: 500 }, ...['Index', 'Middle', 'Ring', 'Pinky'].flatMap((finger) => [...tap(finger), { ms: 900 }]), ...END],
  // Làm trọn hiệu chỉnh: để yên ở chỗ nghỉ, rồi trái, phải, lên, xuống, tới đâu dừng ở đó một chút.
  calibrate: [
    ...ENTER,
    { ms: 2600 },
    { x: 0.43, ms: 500 }, { ms: 1200 },
    { x: 0.57, ms: 700 }, { ms: 1200 },
    { x: 0.5, y: 0.73, ms: 600 }, { ms: 1200 },
    { y: 0.86, ms: 600 }, { ms: 1200 },
    { y: 0.8, ms: 400 }, { ms: 600 },
    ...END,
  ],
  // Đang kéo thì tay biến mất khỏi khung hình.
  loseHand: [...ENTER, { pose: 'touchIndex', ms: 130 }, { ms: 200 }, { x: 0.56, y: 0.77, ms: 600 }, { ms: 300 }, ...END],
  // Giữ kéo thật lâu, để giết app hoặc rút camera giữa chừng.
  holdDrag: [...ENTER, { pose: 'touchIndex', ms: 130 }, { ms: 200 }, { x: 0.56, y: 0.77, ms: 600 }, { ms: 15000 }, ...END],
};

/** Từ lúc camera mở tới lúc tay rời khung hình, ms. */
export const lengthOf = (name) => SCENARIOS[name].slice(0, -1).reduce((sum, { ms }) => sum + ms, 0);
