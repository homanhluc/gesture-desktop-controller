# action: cử chỉ ra ý định

Biến cú chạm từ engine `gesture` thành ý định của chuột (nhấn, kéo, cuộn, chọn hay đóng ứng dụng). Chưa biết toạ độ màn hình hay hệ điều hành. Mỗi lúc chỉ giữ một thao tác.
Máy trạng thái là `Contact.stage` trong `interaction.ts`: chờ, đè, kéo, đã bỏ. Cuộn không phải cú chạm nên có trạng thái riêng, `Swipe`.

## Bấm

Chạm nhanh thì bấm lúc ngón **mở ra**, vì tới lúc đó mới chắc là một ngón hay cả ba, và nắm tay nghỉ giữa chừng thì không gửi gì. Giữ quá `HOLD_MS` là đè, để kéo.
Ngón giữa giữ quá `TAP_MS` thì coi là nghỉ tay, không bấm.

Đang đè mà tâm bàn tay **hoặc** chỗ hai ngón chụm (`grip`) đi quá `DRAG_PALMS` thì thành kéo: tay tựa yên mà chỉ xoay cổ tay thì tâm bàn tay không đi. Khe ngón đang rộng ra (`LETTING_GO_PALMS`) là đang nhả, không tính là kéo, không thì mất double click.

## Cuộn

Nắm tay, chìa ngón cái (`thumbing` từ engine `gesture`), khựng một nhịp rồi lắc cổ tay: ngón lên thì cuộn xuống, ngón xuống thì cuộn lên. Vuốt chậm thì trang đi theo ngón, vuốt nhanh
thì trang bắt đà rồi trôi chậm dần. Đưa ngón về thì trang đứng yên và vuốt tiếp cùng chiều được ngay; dừng ngón chừng nửa giây thì vuốt chiều nào cũng được.
Hằng số là `SWIPE` và `COAST` trong `interaction.ts`. Con trỏ đứng yên suốt lúc chìa ngón cái.

| Người dùng nói | Chỗ |
|---|---|
| trang đi nhanh quá, chậm quá | `SWIPE.notchesPerPalm` |
| vuốt nhanh trôi xa quá, hoặc vuốt vừa vừa cũng trôi | `COAST.fastest`, `COAST.fadeS`, `COAST.palmsPerSecond` |
| đưa ngón về mà trang lùi lại; hoặc đổi chiều phải chờ lâu | `SWIPE.turnMs`: ngắn quá thì lùi, dài quá thì chờ lâu |
| lần đầu phải chờ lâu | `SWIPE.armMs` và `SWIPE.settleMs`; số đo ở `decisions.md` |
| chìa ngón cái mà app không nhận | `THUMB` trong `gesture.ts` |
| trang giật cục | `engines/device/flow.ts` chia nhỏ lệnh cuộn |

## Double click

App cho hai lần nhấn cách nhau tối đa 500 ms, GNOME chỉ nhận trong 400 ms. 9 trong 13 cặp nhấn thật nằm ở 400–500 ms, nên app thấy double còn GNOME thì không.
Đã cân nhắc chèn thêm một cú nhấn để cứu và bỏ: chèn sai là thành click thừa, còn làm lại double click thì chỉ mất một giây.

## Chọn và đóng ứng dụng

Đang nắm nghỉ mà bung ba ngón là chọn ứng dụng: `isBurst` từ engine `gesture`. Giơ chữ V giữ yên `CLOSE_HOLD_MS` là đóng ứng dụng đang dùng, một lần cho mỗi lần giơ; tay đi quá `STILL_PALMS` thì đếm lại từ đầu. Chụm ba ngón không làm gì, nhưng vẫn phải nhận ra để nó không thành bấm.
Bung xong thì ngón chạm nhau trong `CLOSING_HAND_MS` kể từ lúc tay thôi xoè bị bỏ, vì lúc khép tay lại ngón hay quệt nhau; con trỏ vẫn đi.
Phím nào thì engine `device` chọn, xem `device.md`.

## Phím tắt người dùng tự gán

Không đi qua `Intent`: `session.ts` phát thẳng lệnh `keys` khi `signs.ts` nhận ra mẫu. Việc có sẵn nằm ở `PRESETS` trong `shared/actions.ts`, mỗi việc một tổ hợp cho từng hệ điều hành; thiếu hệ nào thì hệ đó không hiện.
Tên phím ở `shared/keys.ts`, mã của từng hệ điều hành ở `engines/device/keycodes.ts`. Chỉ âm lượng làm lại khi giữ (`repeats`).
Ra phím xong thì trong 0,5 giây mở tay không tính là bung để chọn ứng dụng.

## Thêm một việc cho cử chỉ

Thêm loại vào `Intent` trong `interaction.ts` rồi typecheck dẫn qua `session.ts` tới `engines/device/controller.ts` và từng hệ điều hành. Chỗ typecheck **không** báo:

- `EXPECTED` trong `tooling/score/acts.mjs`, và cảnh cho tay ảo trong `tooling/virtual-hand/touches.mjs`: thiếu thì bộ chấm không biết việc mới.

Việc kéo dài tới lúc thôi cử chỉ (như giữ chuột) còn phải nhả được trong `releaseHeld`, nếu không mất tay là kẹt.

Riêng **khoá màn hình**: gán phím thì gọn, nhưng trên Ubuntu khoá xong app vẫn mở camera và vẫn nhận cử chỉ, vì Electron chỉ báo `lock-screen` trên Windows
và macOS. Làm phần tự dừng trước: GNOME phát tín hiệu `ActiveChanged` ở `org.gnome.ScreenSaver` trên D-Bus session, cùng chỗ có sẵn lệnh `Lock()`.
Thư viện D-Bus thì app đã dùng cho portal. macOS khoá bằng Ctrl+Cmd+Q; Windows chặn Win+L giả lập nên phải gọi `LockWorkStation`. Cả ba chưa thử.
