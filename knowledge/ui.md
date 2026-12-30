# Giao diện: cửa sổ chính và lớp phủ

`app/src/renderer/ui/` là cửa sổ chính. `app/src/renderer/overlay/` là lớp phủ trên màn hình: thanh trạng thái, bảng đổi màn, màn hiệu chỉnh.
Lời văn ở `app/src/shared/locales/`, tên việc và lời giải thích ghép ở `app/src/shared/describe.ts`.

## Thoải mái, áp vào giao diện

Người dùng bấm bằng con trỏ điều khiển bằng tay, có khi đang nằm và nhìn từ xa.

- Chỗ bấm cao và rộng từ 44 px (`--tap` trong `ui.css`), cả thẻ cử chỉ là một nút chứ không chỉ mũi tên nhỏ.
- Không việc nào bắt phải kéo chính xác hay gõ phím. Thanh kéo nào cũng có nút trừ và cộng, danh sách việc thấy hết một lượt không phải cuộn.
- Đổi là lưu và dùng được ngay, không có nút Lưu. Chỉ "Về mặc định" hỏi lại, vì nó bỏ cả bộ đã chỉnh.
- Việc chắc chắn vướng thì không mời chọn, và nói rõ vướng với cử chỉ nào (`choices`, `canAssign`, `blockerOf` trong `ui/assign.ts`).
- Hiệu chỉnh: mỗi bước một câu, không đếm ngược, làm sai chỉ nhắc nhẹ rồi đi tiếp, lúc nào cũng có đường thoát.
- Ngưỡng nhận diện không đưa ra giao diện. Người dùng không biết kéo nó về đâu; nhận sai thì sửa engine.

## Chỗ dễ vấp

- Danh sách việc là `<select>` kiểu `appearance: base-select`. Đóng danh sách thì trình duyệt trả focus về `<select>` sau khi `onChange` đã chạy,
  nên mở ô ghi phím tắt ngay trong đó là ô mất focus và tự đóng. Vì vậy có `setTimeout` trong `Guide.tsx`.
- Màn hiệu chỉnh nhận khoảng 30 view mỗi giây. DOM dựng một lần (`calibrationStage`) rồi chỉ sửa từng phần; dựng lại cả trang thì các chuyển động
  êm đứng khựng, và trình đọc màn hình đọc đi đọc lại một câu.
- Đừng lấy tên engine làm class: `pointer` trùng với khối Con trỏ và từng làm vỡ hàng "Đặt con trỏ" trong bảng số đo.
- Mã lỗi từ engine (`camera.detail`, `input.reason`) hiện thẳng ở dòng dưới trạng thái, nên thêm mã mới là phải thêm lời ở cả hai ngôn ngữ.
- Đổi cấu trúc cấu hình thì tăng `CONFIG_VERSION` và nâng cấp file cũ trong `main/store.ts`. Thứ người dùng đã chỉnh phải còn nguyên.

## Chấm

```bash
npm --prefix tooling run ui                   # khoảng 1 phút; chỉ vài ca: -- live calibration
```

Giao diện thật chạy với tiến trình chính giả (`tooling/ui/stub.ts`), nên dựng được mọi trạng thái mà không cần camera hay bàn tay.
Đường đi thật từ nút bấm tới engine thì có ca `calibrate` và `calibrateCancel` của e2e.

Script thấy được chỗ bấm nhỏ, chữ bị cắt, bảng vỡ, phần tử lòi ra hay đè nhau. Nó không thấy cái xấu hay cái khó hiểu, và từng báo đạt trong khi
bảng số đo đang vỡ. Mở vài ảnh trong `tooling/.cache/ui/shots` ra xem rồi hãy nói là xong.
Ảnh chụp cả trang hẹp hơn bố cục 15 px vì thanh cuộn, nên mép phải hơi cụt trong ảnh chưa phải là lỗi.
