# action: cử chỉ ra ý định

Biến cú chạm từ engine `gesture` thành ý định của chuột (nhấn, kéo, cuộn) và những việc người dùng đổi được (`job`). Chưa biết toạ độ màn hình hay hệ điều hành. Mỗi lúc chỉ giữ một thao tác.
Máy trạng thái là `Contact.stage` trong `interaction.ts`: chờ, đè, kéo, đã bỏ. Cuộn không phải cú chạm nên có trạng thái riêng, `Swipe`.

## Bấm

Chạm nhanh thì bấm lúc ngón **mở ra**, vì tới lúc đó mới chắc là một ngón hay cả ba, và nắm tay nghỉ giữa chừng thì không gửi gì. Giữ quá `HOLD_MS` là đè, để kéo.
Ngón giữa nhấc trước `TAP_MS` là chuột phải, giữ quá mốc đó thì mở hay đóng kính lúp (`lens`); máy không có kính lúp thì coi là nghỉ tay. Hai việc phải chung một mốc: mốc kính lúp sớm hơn là ăn mất chuột phải.
Kính lúp tự đóng sau cú bấm, kéo xong, việc khác, nắm tay, hạ tay, tạm dừng (`stepLens` trong `session.ts`). Vòng đang mở thì không có kính lúp, vì ngón giữa lúc đó cũng lấy được ô.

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

## Bốn thao tác đổi được

Chạm ngón giữa, bung ba ngón, giơ chữ V, giơ bốn ngón (`SWAPPABLE` trong `shared/gestures.ts`) chỉ ra `{ type: 'job', gesture }`. Việc là gì nằm trong cài đặt: `gestures` của `shared/config.ts`, `bind` trong `main/signs.ts` đổi nó thành lệnh của máy này, `session.ts` phát lệnh đó.
Chưa ai đổi gì thì là chuột phải, chọn ứng dụng, mở vòng chọn nhanh, mở vòng chế độ (`USUAL`). Chuột trái không đổi được: mất nó là tay không bấm được cả nút để đổi lại.

- **Đổi việc**: thế tay giữ nguyên, `action` là việc khác hoặc null (không làm gì).
- **Đổi thế tay**: `takes` là ba lần giơ mẫu. Thao tác đó thành một cử chỉ riêng mang đúng tên của nó, và thế có sẵn không làm gì nữa.

Chữ V và bốn ngón là hai thế giơ lên (`POSED`). Mỗi lần giơ chỉ ra một lần; tay đi quá mức được xê thì đếm lại từ đầu. Bao lâu là tuỳ việc và tuỳ thế (`holdFor`):

| | bật ra từ nắm tay (`flicked`) | ngón giữa vừa bật lên (`sprung`) | các ngón giơ sẵn từ trước (`raised`) | tay được xê |
|---|---|---|---|---|
| bốn ngón mở một vòng, `AT_ONCE` | ra ngay | ra ngay | ra ngay | – |
| chữ V mở một vòng, `WHEEL_HOLD` | ra ngay | ra ngay | 0,7 giây | 0,25 lòng bàn tay |
| đóng ứng dụng, `CLOSE_HOLD` | 2 giây | 2 giây | 2 giây | 0,12 |
| chữ V làm việc khác, `VICTORY_HOLD` | ra ngay | 1 giây | 1 giây | 0,12 |

Vòng mở ngay vì mở nhầm một vòng thì chưa mất gì: hạ tay là hết. Gán việc khác thì phải giữ.
Giơ kiểu nào thì xét **đúng lúc thế đó hiện ra** (`Closing.how`): gập ngón giữa lại để thôi chữ V cũng là "mới đây còn gập", xét muộn là vòng mở ngay lúc người dùng bỏ.

Đóng ứng dụng bằng thế tay tự đặt cũng phải giữ 2 giây (`holdMs` của mẫu). Chạm ngón giữa và bung ba ngón ra việc tức thì nên không gán được đóng ứng dụng, kể cả tự gõ Alt+F4 (`isCloseApp`, `isTooQuick`).

Bung là `isBurst` từ engine `gesture`. Chụm ba ngón không làm gì, nhưng vẫn phải nhận ra để nó không thành bấm.
Bung xong thì ngón chạm nhau trong `CLOSING_HAND_MS` kể từ lúc tay thôi xoè bị bỏ, vì lúc khép tay lại ngón hay quệt nhau; con trỏ vẫn đi.
Phím nào thì engine `device` chọn, xem `device.md`.

## Các vòng

Vòng chọn nhanh (chữ V) có sáu việc. Vòng chế độ (bốn ngón) có sáu chế độ: lấy một chế độ thì vòng việc của nó mở tiếp tại chỗ, lấy xong một việc là về lại bình thường. Không có lúc nào app "đang ở" một chế độ.
`action/wheel.ts` là luật chọn, `pointer/stick.ts` đổi ngón trỏ thành hướng, `session.ts` lo mở, đóng và mở tiếp, `shared/wheel.ts` là hướng của sáu ô và danh sách chế độ. Hình vẽ ở `renderer/overlay/wheel.ts`.

- Ngón trỏ là cần gạt: lệch khỏi giữa về phía nào là chỉ về phía đó. Ô đã sáng thì sáng luôn, buông ngón về cũng không tắt.
- Giữa vòng là chỗ tay chậm nhất sau khi gập ngón giữa (`FOLD`), vì lúc gập cả bàn tay trôi theo. Đưa xa thì giữa vòng bị kéo theo, nhưng phần đã kéo được nhớ (`LEASH`): thả lỏng tay không làm sáng ô đối diện.
- **Chỉ cú bấm mới lấy**, như chuột trái. Trong vòng thì chạm hờ cũng tính (`EASY` trong `gesture/touch.ts`), vì bấm nhầm chỉ lấy đúng ô đang sáng. Ô đóng ứng dụng phải giữ thêm `CLOSE_GRIP_MS`. Âm lượng, phóng to thì giữ ngón là làm tiếp, vòng vẫn mở.
- Hạ tay, nắm tay nghỉ (`LEAVE_MS`), để yên `IDLE_MS`, tạm dừng, đổi cài đặt hay rút màn hình đều là thôi, không ra việc gì.
- Lúc vòng mở thì con trỏ thật đứng yên và không cử chỉ nào ra việc riêng của nó.
- Ngón đang khép để bấm thì hướng đứng yên (`CLOSING`), vì đầu ngón đi mà người dùng không chỉ đâu cả. Cú chụm kéo ngón từ trước cả lúc nhận ra nó, nên lúc chạm, ô mới sáng chưa đủ `SEEN_MS` thì bị bỏ, lấy ô mắt đã thấy trước đó.

| Người dùng nói | Chỗ |
|---|---|
| ô sáng nháy qua nháy lại | `LIT` trong `action/wheel.ts`, `FILTER` trong `pointer/stick.ts` |
| phải nhích xa mới sáng ô, hoặc chưa nhích đã sáng | `LIT.palms` |
| vừa mở vòng đã sáng một ô, hoặc nét đầu sáng sai ô | `FOLD`, `LANDING` trong `pointer/stick.ts` |
| thả lỏng tay thì nhảy sang ô đối diện, hoặc quay lại mà ô không đổi | `LEASH.back` trong `pointer/stick.ts` |
| chỉ một ô mà bấm thì ra ô khác | `SEEN_MS` trong `action/wheel.ts`, `CLOSING` trong `pointer/stick.ts` |
| bấm trong vòng mà không ăn | `EASY` trong `gesture/touch.ts` |
| vòng tự đóng | `LEAVE_MS`, `IDLE_MS` |
| lấy xong thì con trỏ chạy đi, hoặc đứng ì quá lâu | `HOMING` trong `pointer/stick.ts` |

Đo: `node tooling/research/cues/ring.mjs <bản cũ> app/src` (nét đầu, lấy nhầm, từng cú bấm thật đổi ô) và `wheel.mjs` (mỗi lần vòng mở trong bản ghi).

Các ô nằm trong cài đặt (`wheel` và `modes` của `shared/config.ts`), ô trống là null. `bind` bỏ những ô mà máy này không làm được, chế độ không còn ô nào thì không hiện trong vòng.

## Phím tắt người dùng tự gán

Không đi qua `Intent`: `session.ts` phát thẳng lệnh đã gán khi `engines/gesture/signs.ts` nhận ra mẫu. Việc có sẵn nằm ở `PRESETS` trong `shared/actions.ts`, mỗi việc một tổ hợp cho từng hệ điều hành; thiếu hệ nào thì hệ đó không hiện. `native` là việc không phải bấm phím: chuột phải, chọn và đóng ứng dụng, mở một vòng (`NATIVE_JOBS` trong `session.ts`).
Tên phím ở `shared/keys.ts`, mã của từng hệ điều hành ở `engines/device/keycodes.ts`. Âm lượng, phóng to thu nhỏ làm lại khi giữ (`repeats`).
Ra phím xong thì trong 0,5 giây mở tay không tính là bung để chọn ứng dụng.

## Thêm một việc cho cử chỉ

Việc gói gọn trong một tổ hợp phím thì chỉ cần thêm một dòng vào `PRESETS`. Còn lại thì thêm loại vào `Intent` trong `interaction.ts` rồi typecheck dẫn qua `session.ts` tới `engines/device/controller.ts` và từng hệ điều hành. Chỗ typecheck **không** báo:

- `EXPECTED` trong `tooling/score/acts.mjs`, và cảnh cho tay ảo trong `tooling/virtual-hand/touches.mjs`: thiếu thì bộ chấm không biết việc mới.

Việc kéo dài tới lúc thôi cử chỉ (như giữ chuột) còn phải nhả được trong `releaseHeld`, nếu không mất tay là kẹt.

Riêng **khoá màn hình**: gán phím thì gọn, nhưng trên Ubuntu khoá xong app vẫn mở camera và vẫn nhận cử chỉ, vì Electron chỉ báo `lock-screen` trên Windows
và macOS. Làm phần tự dừng trước: GNOME phát tín hiệu `ActiveChanged` ở `org.gnome.ScreenSaver` trên D-Bus session, cùng chỗ có sẵn lệnh `Lock()`.
Thư viện D-Bus thì app đã dùng cho portal. macOS khoá bằng Ctrl+Cmd+Q; Windows chặn Win+L giả lập nên phải gọi `LockWorkStation`. Cả ba chưa thử.
