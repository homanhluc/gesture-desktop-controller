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

## Vắng tay thì dò thưa

`engines/vision/pace.ts`: quá 5 giây không thấy tay thì model chỉ chạy khoảng 10 lần mỗi giây, thấy tay lại là đủ nhịp ngay. CPU lúc đó từ khoảng 30% xuống 17% một nhân.
39% thời gian app bật là không có tay (`node tooling/research/vision-cost/idle.mjs`). Khung hình bị bỏ thì không gửi gì cho main, nên fps lúc vắng tay hiện 10 là đúng.
Đo tài nguyên: `tooling/rigs/x11.sh node tooling/research/rust/app-cost.mjs busy` hoặc `away`. Xem cột MHz trước khi tin: máy nóng tự hạ xung còn 400 MHz thì mọi số đều phồng lên.

## Độ nét camera

Cài đặt Hình camera (`quality`) chọn cỡ hình xin từ camera, `WANTED` trong `engines/vision/camera.ts`: Thường 1280×720, Mượt 1280×720 ở 60 hình mỗi giây, Nét 1920×1080, Nét và mượt 1920×1080 ở 60.
Webcam của người dùng chỉ có 30 hình ở mọi cỡ, nên trên máy đó hai mức Mượt không thêm gì. Mặc định là Thường. Cỡ và nhịp mà camera báo hiện dưới nhãn trong Cài đặt.

| Tay ảo, `node tooling/virtual-hand/quality.mjs` | 640×360 | 1280×720 | 1920×1080 |
|---|---|---|---|
| đầu ngón rung, tay gần (% lòng bàn tay) | 0,76–1,49 | 0,45–0,95 | 0,40–0,79 |
| đầu ngón rung, tay xa và hình nhiễu | 2,96 | 1,70 | 1,19 |
| thấy tay, tay xa và hình nhiễu | 44% | 44% | 78% |
| nhận diện, p50 | 21 ms | 23 ms | 19–25 ms |

Phép đo coi nhiễu trên mỗi điểm ảnh là như nhau ở mọi cỡ, còn cảm biến thật thì có thể nhiễu hơn ở 1080p.

## Dò khuôn mặt

`createHeadFinder` chạy sau khi khung hình đã gửi đi, trên ảnh thu còn 320 px, bằng CPU (p50 9 ms). `shouldFindHead` trong `pace.ts` giữ nhịp thưa. Kết quả đi kèm khung hình kế tiếp ở `head`: có khung, null là dò mà không thấy, không có là khung đó không dò.
Nạp hay chạy hỏng thì chỉ mất phần nhận ra tay chống cằm, camera vẫn chạy. Dùng nó làm gì: `gesture.md`.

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
