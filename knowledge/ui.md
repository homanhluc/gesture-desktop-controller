# Giao diện: cửa sổ chính và lớp phủ

`app/src/renderer/ui/` là cửa sổ chính. `app/src/renderer/overlay/` là lớp phủ trên màn hình: dấu cạnh con trỏ và màn hiệu chỉnh.
Màu, cỡ chữ, bo góc dùng chung ở `ui/tokens.css`. Lời văn ở `app/src/shared/locales/`.

| File trong `renderer/ui/` | Việc |
|---|---|
| `situation.ts` | trạng thái app ra hai câu: đang có chuyện gì, phải làm gì tiếp. Thêm trạng thái hay mã lỗi thì sửa ở đây |
| `Stage.tsx` | hình camera và bàn tay sống; không chạy thì là hình thế tay; thông báo |
| `Hand.tsx` | hình minh hoạ, vẽ từ toạ độ khớp ngón nên đổi thế tay chỉ là đổi vài con số |
| `Guide.tsx`, `Signs.tsx`, `Settings.tsx` | ba trang bên phải: cách dùng, cử chỉ riêng, cài đặt |
| `Brush.tsx` | vòng bút lông của logo, hiện khi camera chưa chạy |

## Thoải mái, áp vào giao diện

Người dùng bấm bằng con trỏ điều khiển bằng tay, có khi đang nằm và nhìn từ cách cả mét.

- **Tay không cuộn trang được**, nên mọi thứ phải vừa một màn ở cả cỡ nhỏ nhất. Thiếu chỗ thì hình co lại, chữ và nút thì không. Vì vậy Cài đặt nằm ở trang riêng cạnh Cách dùng.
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

Ba chấm là ba đầu ngón có nghĩa: trên hình camera, trên hình minh hoạ, trên dấu cạnh con trỏ. Ngón nào đang làm việc thì các chấm đó nhập lại và lên màu son.
Người dùng nhìn vào đây để biết app đã nhận thế tay chưa, nên ba mức phải khác nhau rõ: chấm rỗng là chưa thấy tay, chấm trắng là thấy tay mà con trỏ đứng yên
(`phase` là `tracking`), chấm trỏ màu son nhích lên là đang dẫn con trỏ (`move`). Trong cửa sổ app thì có thêm nhãn chữ trên hình camera.
Hình camera là đen trắng, để ngón màu son nổi lên và mắt nhìn tay chứ không nhìn căn phòng.
Nền sáng vì chữ đậm trên nền sáng dễ đọc từ xa hơn, và phòng phải đủ sáng thì camera mới thấy tay. Màn hiệu chỉnh phủ cả màn hình nên dùng nền mực cho khỏi chói.
Dấu trạng thái đi cạnh con trỏ (`besidePointer` trong `main/windows.ts`), không còn thanh nào trên đầu màn hình. Đang đưa tay thì chỉ còn một chấm nhỏ, vì mắt đang nhìn thứ sắp bấm;
bấm, kéo, cuộn, chụm thì nền và ba chấm hiện ngay, xong thì nán lại 0,22 giây để cú bấm nhanh vẫn kịp thấy. Chữ (16 px, ngoại lệ của mức 17 px) chỉ hiện khi sắp đóng ứng dụng, đang giơ cử chỉ riêng,
đang mở camera hoặc có lỗi. Sát mép màn thì dấu lật sang bên kia con trỏ. Cài đặt `showHud` ẩn hẳn nó.

Giơ chữ V để đóng ứng dụng thì phải giữ, nên trong lúc chờ có vạch trên hình camera và vòng quanh ba chấm đầy dần. Lúc cuộn thì chấm ngón cái lên màu son, có mũi tên theo chiều trang chạy.
Hình cuộn (`ThumbOut` trong `Hand.tsx`) vẽ theo ảnh tay thật của người dùng: bốn ngón gập, ngón cái dày ở gốc, thuôn dần và chỉ chéo ra ngoài, hai mũi tên cong quanh đầu ngón.
Người dùng đã chê hai bản: ngón dựng đứng với mũi tên thẳng, và ngón cái là một nét đều như cái que.

## Cử chỉ riêng và ra đề

Chọn việc trước, rồi giơ mẫu ba lần. Tổ hợp phím lạ thì phải gõ bàn phím một lần, đó là ngoại lệ duy nhất của luật không bắt gõ phím. Hình trong danh sách vẽ lại từ chính mẫu đã giơ (`OwnHand`). Xoá phải bấm hai lần, vì một cú chạm nhầm không nên làm mất mẫu.
Ra đề (Ghi bài mẫu) chỉ có khi app đang ghi toạ độ tay. Lúc đó **không** vẽ khung xương: thấy app nhận gì là người ta chỉnh tay theo app, và nhãn mất giá trị. Đề đổi theo giờ (`main/drill.ts`), không chờ app nhận ra.

## Chỗ dễ vấp

- Danh sách chọn màn và camera là `<select>` kiểu `appearance: base-select`: danh sách của hệ thống có hàng quá thấp để bấm bằng tay.
- `Live` tới 30 lần mỗi giây. Bàn tay vẽ thẳng lên canvas, phần còn lại đi qua `useLive`, chỉ vẽ lại khi giá trị đổi.
- `Live.act` chỉ có ở đúng một khung hình, nên `Stage.tsx` tự giữ tên việc lại gần một giây.
- Vạch chờ là animation CSS chạy khi `phase` là `closing`, dài đúng `CLOSE_SHOWN_MS` (phần cuối của `CLOSE_HOLD_MS`, để tay dừng một thoáng thì không nháy); engine không gửi tiến độ. Phần tử mà bị dựng lại giữa chừng
  thì vạch chạy lại từ đầu. Nó vẫn chạy khi máy bật giảm chuyển động, vì nó là thông tin chứ không phải trang trí.
- Số giây trong lời văn là `{seconds}`, điền từ `CLOSE_HOLD_MS`, nên đổi thời gian giữ thì lời tự theo.
- Vừa bấm xong, tay thoáng ở phase `tracking` như đang nghỉ. Dòng Nghỉ và nhãn “Con trỏ đứng yên” chờ 0,3 giây mới hiện (`ui.css`), bỏ đi là chúng nháy sau mỗi cú bấm.
- Màn hiệu chỉnh và dấu cạnh con trỏ dựng DOM một lần rồi chỉ sửa từng phần; dựng lại thì các chuyển động êm đứng khựng, và trình đọc màn hình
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
