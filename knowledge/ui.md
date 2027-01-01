# Giao diện: cửa sổ chính và lớp phủ

`app/src/renderer/ui/` là cửa sổ chính. `app/src/renderer/overlay/` là lớp phủ trên màn hình: dấu cạnh con trỏ (`hud.ts`), các vòng (`wheel.ts`) và màn hiệu chỉnh (`overlay.ts`).
Màu, cỡ chữ, bo góc dùng chung ở `ui/tokens.css`. Lời văn ở `app/src/shared/locales/`.

| File trong `renderer/ui/` | Việc |
|---|---|
| `situation.ts` | trạng thái app ra hai câu: đang có chuyện gì, phải làm gì tiếp. Thêm trạng thái hay mã lỗi thì sửa ở đây |
| `Stage.tsx` | hình camera và bàn tay sống; không chạy thì là hình thế tay; thông báo |
| `Hand.tsx` | hình minh hoạ, vẽ từ toạ độ khớp ngón nên đổi thế tay chỉ là đổi vài con số |
| `Guide.tsx`, `Signs.tsx`, `Settings.tsx` | ba trang bên phải: cách dùng, cử chỉ riêng, cài đặt |
| `Swap.tsx` | mở từ nút Đổi trong Cách dùng: đổi việc hoặc đổi thế tay của một thao tác có sẵn |
| `WheelEditor.tsx`, `wheel.ts` | bày các ô của vòng chọn nhanh và vòng chế độ; `wheel.ts` là hình học của vòng, lớp phủ dùng chung |
| `icons.ts`, `IconMark.tsx` | hình của từng việc. Thêm việc vào `PRESETS` thì typecheck đòi vẽ thêm hình ở đây |
| `Brush.tsx`, `ink.ts` | vòng bút lông của logo, hiện khi camera chưa chạy |

## Thoải mái, áp vào giao diện

Người dùng bấm bằng con trỏ điều khiển bằng tay, có khi đang nằm và nhìn từ cách cả mét.

- **Tay không cuộn trang được**, nên mọi thứ phải vừa một màn ở cả cỡ nhỏ nhất. Thiếu chỗ thì hình co lại, chữ và nút thì không. Vì vậy Cài đặt nằm ở trang riêng cạnh Cách dùng, và mỗi hàng ở đó chỉ một dòng ghi chú ngắn: đủ mười hàng là vừa khít cửa sổ 900×620, thêm hàng nữa thì phải bớt chỗ khác.
- Chỗ bấm cao và rộng từ 44 px, chữ nhỏ nhất 17 px.
- Không việc nào bắt phải kéo chính xác hay gõ phím. Thanh kéo có nút trừ và cộng.
- Đổi là lưu và dùng được ngay, không có nút Lưu.
- Hiệu chỉnh: mỗi bước một câu, không đếm ngược, làm sai chỉ nhắc nhẹ rồi đi tiếp, lúc nào cũng có đường thoát. Lời nhắc bảo đưa ngón, đừng viết "đưa tay": người dùng sẽ đưa cả cánh tay, rồi lúc dùng cũng phải đưa chừng ấy.
- Ngưỡng nhận diện không đưa ra giao diện. Người dùng không biết kéo nó về đâu; nhận sai thì sửa engine.
- Nút Thoát app chỉ hiện khi đã tắt. Lúc đó tay không bấm được gì, nên không cần hỏi lại mà vẫn không ai lỡ thoát giữa chừng.
- Hỏng mà app không tự thử lại thì có một nút Bật lại, thay cho việc bắt tắt rồi bật.

## Bản sắc

Lấy từ logo: mực đen trên giấy trắng, một dấu son. Góc gần vuông, kẻ bằng nét mảnh, không thẻ bo tròn, không bóng đổ. Thứ đang chọn hay đang diễn ra thì đảo thành giấy trên mực.
Son (`--seal`, trên nền mực là `--live`) chỉ dành cho nút chính, ngón đang làm việc và vạch đang chờ. Lỗi thì **không** dùng son, để đỏ không mang hai nghĩa: tiêu đề đảo màu mực, lớp phủ dùng `--alert`.
Người dùng đã chê bản xanh ngọc và vàng là "trông AI quá".

## Hình

Ba chấm là ba đầu ngón, trên hình camera và trên hình minh hoạ. Ngón nào đang làm việc thì các chấm đó nhập lại và lên màu son.
Hình camera là đen trắng, để ngón màu son nổi lên và mắt nhìn tay chứ không nhìn căn phòng.
Nền sáng vì chữ đậm trên nền sáng dễ đọc từ xa hơn, và phòng phải đủ sáng thì camera mới thấy tay. Màn hiệu chỉnh phủ cả màn hình nên dùng nền mực cho khỏi chói.

**Dấu cạnh con trỏ** (`overlay/hud.ts`, chỗ đứng là `besidePointer` trong `main/windows.ts`). Người dùng nhìn nó từ cách cả mét, bằng khoé mắt, nên nghĩa nằm ở hình và cỡ chứ không ở chi tiết.

- Không có việc gì thì là một dấu nhỏ, vì mắt đang nhìn thứ sắp bấm: vòng rỗng là chưa thấy tay, vạch ngang là thấy tay mà con trỏ đứng yên (`tracking`), giọt son là đang dẫn (`move`). Ba dạng khác nhau cả ở hình, đừng chỉ đổi màu.
- Có việc thì dấu nhỏ nở thành con dấu to mang hình của việc đó. Nền son là chuột trái, nền mực là việc khác, vàng là phải xử lý.
- Mỗi cú bấm một vòng loang, bấm đúp hai vòng. Con dấu nán lại 0,42 giây để cú bấm nhanh vẫn kịp thấy.
- Chữ chỉ hiện khi chữ V hay thế tay tự đặt đang chờ ra việc, đang mở camera hoặc có lỗi. Trong lúc chờ thì nét son chạy hết một vòng quanh con dấu.
- Sát mép màn thì dấu lật sang bên kia con trỏ. Cài đặt `showHud` ẩn hẳn nó.

**Các vòng** (`overlay/wheel.ts`). Vòng là một nét bút lông quét ra quanh con trỏ, giữa là đĩa giấy có tên việc sắp làm. Ô đang trỏ thì đảo thành giấy và nhô ra, chấm son trong đĩa chỉ hướng ngón. Lấy xong thì một dấu son đóng xuống giữa vòng.
Lấy một chế độ thì vòng chế độ bị hút vào dấu son, dấu thu lại thành dấu của chế độ (`.badge`) và vòng của nó quét ra từ đó. Giữ ngón ở ô âm lượng thì mỗi lần làm là ô nảy một nhịp.
Nền trong để còn thấy trang bên dưới: mực `--veil` trong `overlay.css`, đĩa giữa loãng hơn chút nữa. Chữ và hình thì đặc, có quầng mực tách khỏi chữ của trang. Đặc hơn là che nội dung, loãng hơn là không đọc được tên việc từ xa; số đo ở `decisions.md`.
Mọi chuyển động chỉ là hình: ô chọn được ngay từ khung hình đầu, không chờ nét bút chạy xong. Cửa sổ của vòng được dựng sẵn và ẩn đi, vì đợi tới lúc mở mới nạp trang thì vòng ra trễ.

Đóng ứng dụng bằng thế tay nào cũng phải giữ, nên trong lúc chờ có vạch trên hình camera. Lúc cuộn thì dấu có mũi tên theo chiều trang chạy.
Hình cuộn (`ThumbOut` trong `Hand.tsx`) vẽ theo ảnh tay thật của người dùng: bốn ngón gập, ngón cái dày ở gốc, thuôn dần và chỉ chéo ra ngoài, hai mũi tên cong quanh đầu ngón.
Người dùng đã chê hai bản: ngón dựng đứng với mũi tên thẳng, và ngón cái là một nét đều như cái que.
Chữ V đi kèm vòng sáu chấm, chính hình của việc `quickWheel`, và chỉ khi nó còn mở vòng đó. Trước là đồng hồ, từ hồi chữ V là giữ để đóng ứng dụng; người dùng thấy nó không còn hợp.

## Cử chỉ riêng và ra đề

Chọn việc trước, rồi giơ mẫu ba lần. Tổ hợp phím lạ thì phải gõ bàn phím một lần, đó là ngoại lệ duy nhất của luật không bắt gõ phím. Hình trong danh sách vẽ lại từ chính mẫu đã giơ (`OwnHand`). Xoá phải bấm hai lần, vì một cú chạm nhầm không nên làm mất mẫu.
**Đổi thao tác có sẵn** dùng lại đúng hai thứ đó: bảng chọn việc (`Picker`) và phần ghi mẫu (`Sampling`). Dòng nào trong Cách dùng đổi được thì cả dòng là chỗ bấm, vì chữ Đổi nhỏ quá để ngắm bằng tay; nút của dòng không lún xuống khi nhấn như nút khác, lún là lớp phủ co lại và mất cú bấm.
Chọn việc xong là lưu và về lại danh sách. Đã đổi thì luôn có một nút đưa về như ban đầu.
**Đổi các ô của vòng** nằm trong nút Đổi của chữ V và của bốn ngón: bấm một ô trên vòng rồi chọn việc bằng chính bảng `Picker`. Ở vòng chế độ thì bấm chế độ trước, y như lúc dùng tay. Vòng ở đây xếp ô đúng như vòng ngoài màn hình, để nhớ hướng tay chứ không nhớ danh sách.

Ra đề (Ghi bài mẫu) chỉ có khi app đang ghi toạ độ tay. Lúc đó **không** vẽ khung xương: thấy app nhận gì là người ta chỉnh tay theo app, và nhãn mất giá trị. Đề đổi theo giờ (`main/drill.ts`), không chờ app nhận ra.

## Chỗ dễ vấp

- Danh sách chọn màn và camera là `<select>` kiểu `appearance: base-select`: danh sách của hệ thống có hàng quá thấp để bấm bằng tay.
- `Live` tới 30 lần mỗi giây. Bàn tay vẽ thẳng lên canvas, phần còn lại đi qua `useLive`, chỉ vẽ lại khi giá trị đổi.
- **CSP của app chặn thuộc tính `style`**, nên `setAttribute('style', …)` không có tác dụng mà cũng không làm hỏng trang. Đặt bằng `styled` trong `overlay/draw.ts`, hay `style={{…}}` của React. Vòng chọn nhanh từng ra tay người dùng mà không có chữ nào vì lỗi này.
- `Live.act` chỉ có ở đúng một khung hình, nên `Stage.tsx` tự giữ tên việc lại gần một giây.
- Vạch chờ là animation CSS, dài bao lâu do `waitMs` trong `shared/config.ts` tính từ việc đang gán (chữ V trừ đi `HOLD_HIDDEN_MS`, để tay dừng một thoáng thì không nháy); engine không gửi tiến độ. Phần tử mà bị dựng lại giữa chừng
  thì vạch chạy lại từ đầu. Nó vẫn chạy khi máy bật giảm chuyển động, vì nó là thông tin chứ không phải trang trí.
- Số giây trong lời văn là `{seconds}`, điền từ `CLOSE_HOLD_MS`, nên đổi thời gian giữ thì lời tự theo.
- Vừa bấm xong, tay thoáng ở phase `tracking` như đang nghỉ. Dòng Nghỉ và nhãn “Con trỏ đứng yên” chờ 0,3 giây mới hiện (`ui.css`), bỏ đi là chúng nháy sau mỗi cú bấm.
- Lớp phủ, vòng chọn nhanh và màn hiệu chỉnh dựng DOM một lần rồi chỉ sửa từng phần; dựng lại thì các chuyển động êm đứng khựng, và trình đọc màn hình
  đọc đi đọc lại một câu.
- Mã lỗi từ engine (`input.reason`) hiện thẳng ở dòng dưới trạng thái, nên thêm mã mới là phải thêm lời ở cả hai ngôn ngữ. `locales.test.ts` tìm mã trong
  mã nguồn và kêu nếu thiếu, và kêu cả lời không còn ai dùng.
- Đổi cấu trúc cấu hình thì tăng `CONFIG_VERSION` và nâng cấp file cũ trong `main/store.ts`. Thứ người dùng đã chỉnh phải còn nguyên.

## Chấm

```bash
npm --prefix tooling run ui                   # khoảng 2 phút; chỉ vài ca: -- live calibration
```

Giao diện thật chạy với tiến trình chính giả (`tooling/ui/stub.ts`), nên dựng được mọi trạng thái mà không cần camera hay bàn tay. Căn phòng và bàn tay
trong ảnh là hình vẽ. Đường đi thật từ nút bấm tới engine thì có ca `calibrate` và `calibrateCancel` của e2e.

Script thấy được chỗ bấm nhỏ, chữ tràn, phần tử ra ngoài cửa sổ hay đè nhau. Nó không thấy cái xấu hay cái khó hiểu. Mở vài ảnh trong
`tooling/.cache/ui/shots` ra xem rồi hãy nói là xong.
