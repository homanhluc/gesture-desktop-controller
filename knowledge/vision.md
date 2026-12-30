# vision: webcam ra landmark

MediaPipe GestureRecognizer trả 21 điểm cho mỗi bàn tay. Nó chạy trên GPU, trong một cửa sổ ẩn vì cần camera và WebGL.

## Nghẽn ở camera, không ở model

Đo trên Intel Iris Xe, Ubuntu 24.04:

| | p50 | p95 |
|---|---|---|
| nhận diện trên GPU, đo riêng | 13 ms | 20 ms |
| nhận diện trên CPU, đo riêng | 28–30 ms | |
| nhận diện lúc người dùng chạy app | 18–22 ms | 24–38 ms |
| chờ camera ra hình, đủ sáng | 32 ms (30,8 fps) | |
| chờ camera ra hình, thiếu sáng | 60 ms (16,6 fps) | |
| chờ camera ra hình, độ sáng 0,14 | 100 ms (10 fps) | |

GPU đã bật sẵn. Có than giật thì xem fps và độ sáng trong bản ghi trước (`node tooling/analyze.mjs`), đừng bắt đầu từ model.

Webcam tự hạ nhịp khi thiếu sáng để phơi sáng lâu hơn. `engines/device/webcam.ts` thử giữ nhịp lúc đang thấy tay và trả lại ngay khi mất tay,
chỉ trên Linux. Chưa đo trên camera thật trong phòng tối: giữ nhịp thì hình tối đi, có còn thấy tay không là chưa biết.
Log của app có dòng "nhịp camera" cho biết nó giữ được hay đã trả lại.

## Nhãn thế tay của MediaPipe không đủ tin

- Tay thả lỏng bị gọi là `Open_Palm` ở 7/12 góc tay ảo.
- 60% số khung hình thật đang giơ hai ngón không được gán nhãn `Victory`.

Vì vậy engine `gesture` chỉ dùng hình học, nhãn chỉ được ghi lại để phân tích. Đổi sang nhãn của model là gặp lại hai lỗi trên.

## Nâng MediaPipe hoặc đổi model

Checksum của model nằm ở `app/src/shared/models.json`, runtime WASM được chép từ `node_modules` bởi `app/scripts/fetch-assets.mjs`.

Bộ chấm và unit test đều dùng landmark đã ghi bằng bản cũ, nên nâng xong mà không tạo lại thì điểm vẫn đẹp dù bản mới tệ hơn:

1. `node tooling/score.mjs`, giữ lại bảng số.
2. Nâng, rồi tạo lại: `node tooling/virtual-hand/touches.mjs` và `npm --prefix tooling run fixtures`.
3. Chấm lại và so hai bảng. Bản ghi tay thật vẫn là landmark cũ, chỉ phần tay ảo là mới.
4. `npm --prefix tooling run e2e:x11 -- basics` để lấy fps và mili giây trong app thật.
