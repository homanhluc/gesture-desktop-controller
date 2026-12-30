// Kịch bản tay cho camera giả. Mỗi kịch bản chạy một lần rồi để trống phần còn lại, tránh lặp lại khi video quay vòng.
const END = [{ pose: null, ms: 20000 }];
// Người thật đưa tay mở vào khung hình rồi mới chỉ; bộ phát hiện của MediaPipe cũng dễ bắt bàn tay mở hơn.
const ENTER = [{ pose: null, ms: 1500 }, { pose: 'palm', x: 0.5, y: 1.0, ms: 33 }, { y: 0.8, ms: 400 }, { pose: 'point', ms: 200 }, { ms: 1000 }];

export const SCENARIOS = {
  // Đưa tay vào, trỏ, di chuyển, click, kéo thả, chạm hai ngón, cuộn hai ngón.
  basics: [
    ...ENTER,
    { x: 0.6, y: 0.75, ms: 700 }, { ms: 500 },
    { pose: 'pinch', ms: 130 }, { ms: 150 }, { pose: 'point', ms: 130 }, { ms: 900 },
    { pose: 'pinch', ms: 130 }, { ms: 200 }, { x: 0.42, y: 0.82, ms: 900 }, { ms: 200 }, { pose: 'point', ms: 130 }, { ms: 700 },
    { pose: 'victory', ms: 100 }, { ms: 250 }, { pose: 'point', ms: 100 }, { ms: 900 },
    { pose: 'victory', ms: 100 }, { ms: 500 }, { y: 0.92, ms: 400 }, { ms: 700 }, { pose: 'fist', ms: 200 }, { ms: 300 },
    ...END,
  ],
  // Vuốt phải sang màn bên phải, trỏ ở đó, vuốt trái quay về, rồi vuốt xuống để cuộn trang.
  screens: [
    ...ENTER,
    { x: 0.36, ms: 500 }, { ms: 500 },
    { pose: 'palm', ms: 130 }, { ms: 300 }, { x: 0.74, ms: 260 }, { ms: 200 }, { pose: 'point', ms: 130 }, { ms: 700 }, { x: 0.7, y: 0.76, ms: 500 }, { ms: 900 },
    { pose: 'palm', ms: 130 }, { ms: 300 }, { x: 0.32, ms: 260 }, { ms: 200 }, { pose: 'point', ms: 130 }, { ms: 1400 },
    { pose: 'fist', ms: 200 }, { ms: 300 },
    ...END,
  ],
  // Xoè tay giữ yên để tạm dừng, chỉ và chụm lúc đang dừng, rồi xoè tay giữ yên để tiếp tục.
  pause: [
    ...ENTER,
    { pose: 'palm', ms: 130 }, { ms: 2200 }, { pose: 'point', ms: 130 }, { ms: 500 }, { x: 0.6, ms: 400 }, { pose: 'pinch', ms: 130 }, { ms: 200 }, { pose: 'point', ms: 130 }, { ms: 900 },
    { pose: 'palm', ms: 130 }, { ms: 2200 }, { pose: 'point', ms: 130 }, { ms: 900 },
    ...END,
  ],
  // Đang kéo thì tay biến mất khỏi khung hình.
  loseHand: [...ENTER, { pose: 'pinch', ms: 130 }, { ms: 200 }, { x: 0.62, y: 0.76, ms: 600 }, { ms: 300 }, ...END],
  // Giữ kéo thật lâu, để giết app hoặc rút camera giữa chừng.
  holdDrag: [...ENTER, { pose: 'pinch', ms: 130 }, { ms: 200 }, { x: 0.6, y: 0.76, ms: 600 }, { ms: 15000 }, ...END],
};
