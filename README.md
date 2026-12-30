# Gesture Desktop Controller

Điều khiển máy tính thật bằng một bàn tay trước webcam. Tay thả lỏng, tựa đâu cũng được, ngồi hay nằm đều dùng được.
Nắm hờ bàn tay để rê chuột, búng từng ngón ra là một việc. Con trỏ đi theo tâm bàn tay. Mọi thứ xử lý ngay trên máy, không gửi gì ra mạng.

## Chạy

Cần Node.js 22.12 trở lên và một webcam.

```bash
./run.sh
```

Lần đầu mất vài phút để cài thư viện và tải model. Trong cửa sổ app, bấm **Bật** rồi giơ bàn tay thả lỏng, lòng bàn tay hướng về camera, đặt cạnh mặt chứ đừng che mặt.
Chưa muốn đụng vào chuột thật thì bấm **Chạy thử, không đụng chuột**.

Hình rõ thì tay được nhận tốt hơn: có ánh sáng phía trước mặt, đừng ngồi quay lưng vào cửa sổ. Phòng tối thì webcam tự chạy chậm lại và con trỏ sẽ giật.

## Tay làm gì, máy làm gì

Chế độ Air Mouse, bật sẵn:

| Cử chỉ | Việc | Cách làm |
|---|---|---|
| Búng ngón trỏ | Chuột trái, kéo thả | Co lại ngay là bấm. Để ngón duỗi là đè, di tay là kéo |
| Búng ngón giữa | Bấm chuột phải | |
| Búng ngón út | Đổi ứng dụng | Co lại ngay là về ứng dụng vừa dùng. Để ngón duỗi rồi đưa tay sang ngang để chọn ứng dụng khác |
| Búng ngón áp út | Quay lại trang trước | Ngón này khó búng riêng, đổi việc khác được trong app |
| Giơ hai ngón | Cuộn | Đưa tay lên hoặc xuống, càng xa càng nhanh |
| Vuốt lên | Cuộn lên | Xoè thẳng tay rồi vẩy cổ tay |
| Vuốt xuống | Cuộn xuống | |
| Vuốt sang trái | Sang màn bên trái | |
| Vuốt sang phải | Sang màn bên phải | |
| Xoè thẳng bàn tay | Tạm dừng, tiếp tục | Giữ 1,5 giây |

**Muốn nghỉ** thì nắm tay lại hoặc hạ tay xuống, con trỏ đứng yên chờ.

**Dừng khẩn cấp**: Ctrl+Alt+X, hoặc nút Dừng trong app, hoặc menu ở khay hệ thống. Ctrl+Alt+G để bật hoặc tạm dừng. Trên GNOME Wayland,
hai phím này chỉ có sau khi bấm **Thêm phím tắt vào GNOME** trong app.

Ba chế độ còn lại, chọn ở mục Chế độ:

| Cử chỉ | Presentation | Media | Custom |
|---|---|---|---|
| Búng ngón trỏ | | Phát hoặc dừng | Chuột trái, kéo thả |
| Búng ngón giữa | | | Bấm chuột phải |
| Búng ngón út | | | Đổi ứng dụng |
| Búng ngón áp út | | | Quay lại trang trước |
| Giơ hai ngón | Phím B | Tắt tiếng | Cuộn |
| Ngón cái lên | Phím F5 | Tăng âm lượng | Sao chép |
| Ngón cái xuống | Esc | Giảm âm lượng | Dán |
| Vuốt lên | | | Cuộn lên |
| Vuốt xuống | | | Cuộn xuống |
| Vuốt sang trái | Mũi tên phải | Bài sau | |
| Vuốt sang phải | Mũi tên trái | Bài trước | Sang màn kế tiếp |
| Nắm tay, Vuốt sang trái | | | Hoàn tác |
| Xoè thẳng bàn tay | Tạm dừng, tiếp tục | Tạm dừng, tiếp tục | Tạm dừng, tiếp tục |

Presentation và Media không di chuyển con trỏ.

## Chỉnh cho hợp tay bạn

- **Hiệu chỉnh tầm tay.** Thấy phải với tay thì làm cái này trước. Để tay chỗ thoải mái rồi đưa nhẹ sang trái, phải, lên, xuống theo lời nhắc, vài giây là xong.
  Từ đó tay chỉ cần đi trong quãng ấy là tới mọi góc màn hình. Đổi chỗ ngồi không phải làm lại.
- **Con trỏ đi theo**: tâm bàn tay (mặc định), đầu một ngón bất kỳ, hoặc gốc ngón trỏ. Theo tâm bàn tay thì bấm không kéo con trỏ đi.
  Theo đầu ngón trỏ thì cổ tay đi ít hơn một chút nhưng bấm dễ lệch hơn. Mỗi điểm có hiệu chỉnh riêng, chưa đo thì app suy từ lần đo gần nhất.
- **Mỗi cử chỉ làm một việc**: bấm vào cử chỉ để đổi việc cho nó. Có sẵn chuột, cuộn, đổi ứng dụng, nhạc, màn hình; việc khác thì chọn "Ghi phím tắt khác…" và bấm phím bạn muốn.
- **Tốc độ, Độ mượt, Tốc độ cuộn**, và "Đẩy như touchpad" nếu không thích con trỏ bám sát tay.
- **Màn hình**: "Từng màn một" (mặc định, vuốt để đổi màn), "Tất cả màn" (con trỏ đi liền qua mọi màn), "Khoá một màn".

App làm sai thì bấm **Vừa bị sai** ngay lúc đó. Bản ghi sẽ đánh dấu chỗ ấy để tìm nguyên nhân.

## Hệ điều hành và quyền

| | Trạng thái | Cần cho phép |
|---|---|---|
| Ubuntu 24.04, X11 | Đã kiểm trong desktop ảo, 3 màn | Không cần gì |
| Ubuntu 24.04, GNOME 46 Wayland | Đã kiểm trong desktop ảo và trên một máy thật, 3 màn | Hộp thoại chia sẻ màn hình: chọn tất cả màn, bật "Allow Remote Interaction", bấm Share |
| KDE, Wayland khác | **Not tested** | |
| Windows | **Not tested** | Cửa sổ chạy quyền admin thì Windows không cho app điều khiển |
| macOS | **Not tested** | System Settings, Privacy & Security: Camera và Accessibility |
| Màn hình scale khác 100% | **Not tested** | |
| Bộ cài đặt (`npm run dist` trong `app/`) | **Not tested** | |

## Giới hạn đã biết

- Chạm thật khẽ lúc tay đang thả lỏng đôi khi không nhận. Mở ngón ra một chút rồi chạm thì ăn.
- Khép ngón thật chậm tới ngón giữa hoặc áp út thì đôi khi ra click trái.
- Khoảng một trong bảy cú chạm phải làm lại lần nữa.
- Hạ tay xuống nghỉ thỉnh thoảng vẫn lọt một cú click (4 trong 90 lần đo).
- Phòng tối thì giật, vì webcam chỉ còn 10–17 hình mỗi giây.
- Khoá màn hình trên Ubuntu không tự tắt camera. Dừng app trước khi khoá.
- Các số trên đo trên tay của một người, tay khác có thể khác.

## Riêng tư

App không gọi mạng khi chạy và không lưu hình. `./run.sh` có ghi lại toạ độ tay vào `tooling/recordings/` để tìm lỗi, chỉ nằm trên máy này và không theo git.
Không muốn ghi thì chạy `npm start` trong `app/`. Xoá thư mục đó lúc nào cũng được.

## Sửa app

Đường đi của một khung hình: webcam → `vision` → `gesture` → `pointer` và `action` → `device` → chuột và phím của hệ điều hành. Mỗi chặng là một engine trong `app/src/engines/`.

`CLAUDE.md` là chỗ bắt đầu, cho cả người lẫn AI: muốn sửa gì thì mở engine nào, và chấm bằng lệnh nào. Số đo và lý do nằm trong `knowledge/`.
