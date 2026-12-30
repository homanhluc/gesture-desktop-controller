# action: cử chỉ ra ý định

Đọc mapping của người dùng rồi phát ý định (nhấn, kéo, cuộn, đổi ứng dụng). Chưa biết toạ độ hay hệ điều hành. Mỗi lúc chỉ giữ một thao tác.

## Cuộn

Cuộn như cần gạt: hai ngón rời chỗ bắt đầu càng xa thì chạy càng nhanh. Hằng số là `SCROLL` trong `interaction.ts`. Đo trên 24 lần cuộn thật:

- Giơ hai ngón rồi 405 ms sau trang mới chạy: 150 ms giữ, phần còn lại là tay chưa ra khỏi vùng chết `SCROLL_DEAD_PALMS`.
- 620 trong 925 khung hình đang cuộn, trang đứng yên vì tay còn trong vùng chết.
- Tốc độ p50 3,5 nấc/giây, p95 14,2. Đổi giữa hai khung hình liền nhau p95 1,3 nấc/giây.

Than "gắt" thì hỏi đúng loại nào: nhanh quá là `notchesPerSecond` hoặc "Tốc độ cuộn" trong app, vọt lên đột ngột là `exponent`, giật cục là
nhịp camera. Tốc độ cuộn là ý thích, nên bộ chấm chỉ in số chứ không phán hơn kém.

## Double click

App cho hai lần nhấn cách nhau tối đa 500 ms, GNOME chỉ nhận trong 400 ms. 9 trong 13 cặp nhấn thật nằm ở 400–500 ms, nên app thấy double còn GNOME thì không.
Đã cân nhắc chèn thêm một cú nhấn để cứu và bỏ: chèn sai là thành click thừa, còn làm lại double click thì chỉ mất một giây.

## Chọn và đóng ứng dụng

Bung cả bàn tay là chọn ứng dụng: `isBurst` từ engine `gesture`. Chụm ba ngón giữ yên `CLOSE_HOLD_MS` là đóng ứng dụng đang dùng; đã kéo để cuộn rồi thì giữ bao lâu cũng không đóng.
Phím nào thì engine `device` chọn, xem `device.md`.

## Thêm một việc cho cử chỉ

Việc đó có sẵn phím tắt thì chỉ cần đặt tên cho phím trong `namedKeys` (`app/src/shared/describe.ts`) và thêm lời ở `app/src/shared/locales/`. Không cần loại mới.

Cần loại mới thì thêm vào `action` trong `app/src/shared/config.ts`, rồi typecheck dẫn qua `defaults.ts`, `interaction.ts`, `session.ts`. Hai chỗ typecheck **không** báo:

- `run()` trong `engines/device/controller.ts`. Thiếu thì cử chỉ được nhận mà không có gì xảy ra.
- `choices()` trong `app/src/renderer/ui/assign.ts`. Thiếu thì người dùng không có chỗ nào để chọn.

Việc kéo dài tới lúc thôi cử chỉ (như giữ chuột) còn phải có trong `LASTING` của `config.ts` và nhả được trong `releaseHeld`, nếu không mất tay là kẹt.

Riêng **khoá màn hình**: gán phím thì gọn, nhưng trên Ubuntu khoá xong app vẫn mở camera và vẫn nhận cử chỉ, vì Electron chỉ báo `lock-screen` trên Windows
và macOS. Làm phần tự dừng trước: GNOME phát tín hiệu `ActiveChanged` ở `org.gnome.ScreenSaver` trên D-Bus session, cùng chỗ có sẵn lệnh `Lock()`.
Thư viện D-Bus thì app đã dùng cho portal. macOS khoá bằng Ctrl+Cmd+Q; Windows chặn Win+L giả lập nên phải gọi `LockWorkStation`. Cả ba chưa thử.
