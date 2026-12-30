# action: cử chỉ ra ý định

Biến cú chạm từ engine `gesture` thành ý định của chuột (nhấn, kéo, cuộn, chọn hay đóng ứng dụng). Chưa biết toạ độ màn hình hay hệ điều hành. Mỗi lúc chỉ giữ một thao tác.
Máy trạng thái là `Contact.stage` trong `interaction.ts`: chờ, đè, kéo, cuộn, đã bỏ.

## Bấm

Chạm nhanh thì bấm lúc ngón **mở ra**, vì tới lúc đó mới chắc là một ngón hay cả ba, và nắm tay nghỉ giữa chừng thì không gửi gì. Giữ quá `HOLD_MS` là đè, để kéo.
Ngón giữa giữ quá `TAP_MS` thì coi là nghỉ tay, không bấm.

## Cuộn

Cuộn như cần gạt: chụm ba ngón rồi rời chỗ bắt đầu càng xa thì trang chạy càng nhanh, về chỗ cũ là dừng. Hằng số là `SCROLL` trong `interaction.ts`.
Than "gắt" thì hỏi đúng loại nào: nhanh quá là `notchesPerSecond`, vọt lên đột ngột là `exponent`, giật cục là nhịp camera.

## Double click

App cho hai lần nhấn cách nhau tối đa 500 ms, GNOME chỉ nhận trong 400 ms. 9 trong 13 cặp nhấn thật nằm ở 400–500 ms, nên app thấy double còn GNOME thì không.
Đã cân nhắc chèn thêm một cú nhấn để cứu và bỏ: chèn sai là thành click thừa, còn làm lại double click thì chỉ mất một giây.

## Chọn và đóng ứng dụng

Bung cả bàn tay là chọn ứng dụng: `isBurst` từ engine `gesture`. Chụm ba ngón giữ yên `CLOSE_HOLD_MS` là đóng ứng dụng đang dùng; đã kéo để cuộn rồi thì giữ bao lâu cũng không đóng.
Phím nào thì engine `device` chọn, xem `device.md`.

## Thêm một việc cho cử chỉ

Thêm loại vào `Intent` trong `interaction.ts` rồi typecheck dẫn qua `session.ts` tới `engines/device/controller.ts` và từng hệ điều hành. Chỗ typecheck **không** báo:

- `EXPECTED` trong `tooling/score/acts.mjs`, và cảnh cho tay ảo trong `tooling/virtual-hand/touches.mjs`: thiếu thì bộ chấm không biết việc mới.

Việc kéo dài tới lúc thôi cử chỉ (như giữ chuột) còn phải nhả được trong `releaseHeld`, nếu không mất tay là kẹt.

Riêng **khoá màn hình**: gán phím thì gọn, nhưng trên Ubuntu khoá xong app vẫn mở camera và vẫn nhận cử chỉ, vì Electron chỉ báo `lock-screen` trên Windows
và macOS. Làm phần tự dừng trước: GNOME phát tín hiệu `ActiveChanged` ở `org.gnome.ScreenSaver` trên D-Bus session, cùng chỗ có sẵn lệnh `Lock()`.
Thư viện D-Bus thì app đã dùng cho portal. macOS khoá bằng Ctrl+Cmd+Q; Windows chặn Win+L giả lập nên phải gọi `LockWorkStation`. Cả ba chưa thử.
