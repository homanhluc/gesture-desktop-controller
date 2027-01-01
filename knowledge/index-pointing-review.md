# Khi ngón trỏ đã đi mà chuột chưa đi

Đánh giá ngày 01/01/2027, rồi làm tiếp cùng ngày. **Kết quả: cả hai chỗ làm mất chuyển động nêu trong bản đánh giá đã được sửa trong app, cùng hai lỗi nữa tìm thấy khi đo.** Lý do từng thay đổi và những thứ đã bỏ nằm ở mục đầu của [decisions.md](decisions.md). Người dùng mới chạy bản này chừng năm phút. Mọi số dưới đây là phát lại bản ghi cũ, mà người trong bản ghi không thấy con trỏ của bản mới.

## Trước và sau, theo đúng thước của bản đánh giá

| | Sáng | Chiều |
|---|---:|---:|
| Lượt chờ từ 150 ms dù đầu ngón đã dịch >0,08 lòng bàn tay | 108/299 → **81/303** | 25/63 → **17/63** |
| Trung vị tới khi đích ra khỏi 5 px | 170 → 139 ms | 167 → 135 ms |
| Ngón thẳng ở góc (45°, 55°] còn chờ từ 150 ms | 29 → 22 | 7 → 5 |
| Trong đó tay đi hẳn | 10 → 6 | 5 → 3 |
| Tín hiệu sạch: trỏ lại đúng chỗ cũ, so với trỏ liên tục | 1,75 → **23,65** / 23,65 px | 1,51 → **20,33** / 20,33 px |
| Nhả trái rồi tay về chỗ cũ mà trôi, p95 | 5,4 → 5,4 px | không có mẫu |

Bản nhả sớm đề xuất trong bản đánh giá ra 70/299 và 17/63. Bản trong app còn chờ tới khi khớp thôi mở, nên buổi sáng để sót hơn một chút.
Trên mọi phiên từ 30/12, tổng thời gian tay đưa đi mà chuột không nhận vì ngón hơi chúc còn 33 giây, trước là 87 giây (`waits.mjs`).

## Toán ba chiều giúp được ở đâu

Đưa và xoay bàn tay là phép dời hình `p → R·p + T`. Phép đó giữ nguyên mọi góc và khoảng cách giữa các điểm trên tay, nên những số sau đo trong không gian **không đổi** khi người ta trỏ, và đổi ngay khi ngón duỗi, gập hay lấy đà để bấm:

- góc gập `θ = ∠(gốc ngón − cổ tay, đầu ngón − gốc ngón)`, độ thẳng `|đầu ngón − gốc ngón| / tổng ba đốt`, và khe giữa ngón cái với ngón giữa.

Trên hình thì không được như vậy, vì hình là bóng của bàn tay đã xoay. Xoay 30° là khe cái–giữa trên hình từ 1,10 còn 0,67 lòng bàn tay, gấp ba ngưỡng nghi bấm, trong khi khe thật vẫn 1,06.
Vì thế ba chiều dùng để **hỏi** ngón đang cử động hay cả bàn tay đang đưa nó đi: `STEADY`, `EXTENDING`, `REACHING`.

Dùng ba chiều để **dẫn** con trỏ thì không được:

- Toạ độ không gian của MediaPipe lấy gốc ở [giữa bàn tay](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker), nên mất hẳn `T`: không biết cả bàn tay đi đâu.
- Chiều sâu chỉ học từ [ảnh dựng bằng máy](https://arxiv.org/abs/2006.10214). Trên bản ghi, lúc tay yên nó rung 0,011 lòng bàn tay, hai chiều kia 0,005; và chỉ báo 40–50% quãng đi thật.
- Kéo dài ngón thành tia rồi lấy chỗ tia chạm màn: người khác đã thử, [sai 22,5% so với 3,5% của cách đi tương đối](https://www.dgp.toronto.edu/public_user/ravin/papers/uist2005_distantpointing.pdf) như app đang làm.

## So với các hướng nghiên cứu hay được gợi ý

| Hướng | App | Đo thử |
|---|---|---|
| Bộ lọc: One Euro, Kalman, trung bình trượt thích nghi | One Euro | Giữ. Kalman muốn ít rung bằng thì trễ 62 ms thay vì 7, muốn ít trễ bằng thì rung gấp 1,7 lần. Trung bình trượt theo tốc độ mượt hơn nhưng trễ 22 ms và lệch gấp hơn ba lần lúc đi chậm. Xem `filters.mjs` |
| Độ nhạy theo tốc độ: sigmoid, luỹ thừa, từng đoạn, smoothstep | luỹ thừa 1,5 (`PRECISION`) | Giữ. Smoothstep nhanh hơn 1–3,5% với người mô phỏng, nhưng trước khi bấm con trỏ nhích p95 91 → 116 px |
| Điểm dẫn: đầu ngón hay trung bình nhiều điểm | đầu ngón | Giữ. Trung bình có trọng số tốt nhất chỉ bớt 1–11% nhiễu |
| Chụm ngón: hai ngưỡng, chờ xác nhận, máy trạng thái, lùi về chỗ ngắm | có đủ (`touch.ts`, `interaction.ts`, `settle.ts`) | Không đổi |
| Chấm theo Fitts, 15 / 30 / 60 khung hình mỗi giây | `compare.mjs`, `aiming.mjs`; 15 bằng `waits.mjs --every 2` | Chưa có bản ghi 60 khung hình mỗi giây |

## Bài nghiên cứu đã kiểm

Xếp theo mức dùng được cho app này.

1. Wolf, Gugenheimer, Combosch, Rukzio, [Understanding the Heisenberg Effect of Spatial Interaction](https://www.uni-ulm.de/fileadmin/website_uni_ulm/iui.inst.100/institut/mitarbeiterbereiche/wolf/HeisenbergCHI20.pdf), CHI 2020. Chính động tác bấm làm lệch điểm trỏ và gây 30,45% số lỗi, với tay cầm VR. Cùng chuyện với bốn lớp bảo vệ trong [pointer.md](pointer.md). Đọc hai trang đầu.
2. Vogel, Balakrishnan, [Distant Freehand Pointing and Clicking](https://www.dgp.toronto.edu/public_user/ravin/papers/uist2005_distantpointing.pdf), UIST 2005, tr. 33–42. Trỏ tay không: đi tương đối hơn tia ở đích nhỏ, và đa số người thử thích nó vì nhấc tay giống nhấc chuột. Đọc phần đầu và phần kết quả.
3. Casiez, Roussel, Vogel, [1€ Filter](https://gery.casiez.net/1euro/), CHI 2012, tr. 2527–2530. Bộ lọc đang dùng. Đọc trang hướng dẫn.
4. Zhang và cộng sự, [MediaPipe Hands](https://arxiv.org/abs/2006.10214), 2020. Cho biết chiều sâu từ đâu ra.
5. Lee, Nancel, Kim, Oulasvirta, [AutoGain](https://arxiv.org/abs/1611.08154), CHI 2020. Tự học độ nhạy theo từng người từ những lần đi lố và đi thiếu, chạy được cả trên Leap Motion. Hướng đáng thử kế tiếp. Mới đọc tóm tắt.
6. Casiez, Vogel, Balakrishnan, Cockburn, [The Impact of Control-Display Gain](https://doi.org/10.1080/07370020802278163), HCI 23(3), 2008, tr. 215–250. Độ nhạy theo tốc độ nhanh hơn độ nhạy cố định 3,3%, tới 5,6% với đích nhỏ: đáng có nhưng không phải phép màu. Mới đọc tóm tắt qua nguồn khác.

## Còn lại

- **Ngay sau cú bấm** vẫn 85/314 lượt chờ từ 100 ms. Đã thử thả sớm khi góc đứng yên 100–200 ms: ngón gần như để yên mà con trỏ cũng trôi, p90 từ 9 lên 15–20 px. Giữ.
- **Đang trỏ mà khựng** còn 175 lần, 26 giây trong 65 phút. Quãng bị ghìm lại 65% do nghi bấm trái, 29% do nghi bấm phải. Luật học từ dữ liệu không hơn luật đang có. Muốn đi tiếp thì cần thêm bản ghi, nhất là cú bấm phải.
- **Nhờ người dùng thử**, mỗi việc một phút: nghỉ tay rồi trỏ tiếp; trỏ với ngón hơi chúc; xoay cổ tay để trỏ; bấm mạnh vào nút nhỏ. Hỏi riêng: con trỏ có tự đi lúc không muốn không.

## Bản đánh giá ban đầu

Giữ nguyên như lúc viết. Số dòng trong các đường dẫn là của `52717c2`.

Đánh giá lại ngày 01/01/2027 trên `52717c2`. **Ưu tiên sửa cách bắt đầu và tiếp tục di chuột.** [Lần sửa trước](decisions.md) đã xử lý cú văng 557 px, giảm rung khi ngắm và cho cả bàn tay tiếp tục đi lúc nghi bấm. Khi tay tựa, chỉ đầu ngón di chuyển, vẫn còn hai chỗ có thể làm mất chuyển động. Các bản thử dưới đây chỉ chạy ngoại tuyến.

### 1. Thấy ngón trỏ nhưng chưa nhận là đang chỉ

Trong phiên 15 giờ 16 phút 53 giây, từ giây 259,471 đến 260,243, app vẫn thấy tay giơ lên, ngón trỏ thẳng, cách xa ngón cái. Đầu ngón dịch 0,41 chiều dài lòng bàn tay. Đích chuột đứng ở (234, 906) suốt khoảng 0,77 giây. Một phần đầu đoạn này tay còn yên.

[Góc giữa hướng ngón trỏ và hướng từ cổ tay đến gốc ngón](../app/src/engines/gesture/landmarks.ts#L131) nằm trong khoảng trên 45° tới 55°. [Luật vào thế](../app/src/engines/gesture/gesture.ts#L74) đòi góc tối đa 45° và độ thẳng tối thiểu 0,88. Khi đã vào, ngón có thể lệch 55°, thậm chí 75° nếu đủ thẳng. Vì vậy cùng một tư thế có thể di được khi đã chỉ từ trước, nhưng khó bắt đầu lại. Góc này đo trong không gian 3D, có thể lệch theo nhiều hướng.

Thử thêm đường vào ở góc tối đa 55° khi độ thẳng ≥0,90 và khe trỏ–cái >0,33 lòng bàn tay. Trong ví dụ trên, phát lại cho trạng thái `move` ở giây 259,501 thay vì 260,318. **Nới ngưỡng chung có giá phải trả** ở các lần vừa bấm xong, xem bảng dưới.

### 2. Đã nhận là đang di nhưng vẫn giữ con trỏ

Khi được di trở lại, [HOLD](../app/src/engines/pointer/cursor.ts#L234) còn giữ chuột nếu ngón đang mở trong 300 ms đầu, hoặc điểm dẫn vẫn nằm trong bán kính ban đầu 0,2 lòng bàn tay co về 0 sau 600 ms. Đây là hai điều kiện thoát sớm. [Điểm dẫn vẫn cập nhật](../app/src/engines/pointer/cursor.ts#L272) trong lúc giữ. Phần dịch chuyển này mất đi, khác với phần tạm hoãn khi nghi bấm có thể được trả sau.

Thử trực tiếp `stepCursor` ở 30 khung hình/giây, màn 1920 × 1200, tốc độ 100%. Lòng bàn tay đứng yên, đầu ngón dịch ngang 0,1 chiều dài lòng bàn tay trong 300 ms rồi dừng. Không nhiễu, không nghi bấm, không báo đang mở ngón. Chỉ thay đổi việc có ngừng chỉ 3 khung ngay trước khi đi hay không.

| Tầm tay đã đo, ngang × dọc | Trỏ liên tục | Trỏ lại đúng chỗ cũ |
|---|---:|---:|
| Buổi sáng, 2,07 × 0,71 | 23,65 px | 1,75 px |
| Sau hiệu chỉnh trong phiên chiều, 2,08 × 1,00 | 20,33 px | 1,51 px |

Đo độ lệch so với điểm xuất phát sau 1,2 giây. Cả hai lần hiệu chỉnh đều mất khoảng 93% quãng đi trong tình huống thử này. Thay camera không giải quyết được trường hợp đã tái hiện bằng tọa độ lý tưởng.

### Đo trên tay thật

Dữ liệu từ một người. Chọn 7 phiên sáng sau lần đổi tầm tay và cố định 360 giây đầu phiên chiều, có lần đo lại ở giây 112. Chỉ lấy lúc bật điều khiển, bỏ lúc hiệu chỉnh. Các mốc giờ trong tên file là UTC.

| Dấu hiệu trong bản ghi | Sáng | Chiều |
|---|---:|---:|
| Ngón giơ, thẳng ≥0,90, khe >0,33, góc (45°, 55°], còn ở `tracking` ít nhất 150 ms | 29 | 7 |
| Trong đó đầu ngón dịch >0,08 lòng bàn tay từ đầu đến cuối | 10 | 5 |
| Lượt `move` liên tục đủ 400 ms | 296 | 63 |
| Đích chuột còn trong 5 px ít nhất 150 ms và đầu ngón đã dịch >0,08 lòng bàn tay trong lúc chờ | 106 | 25 |
| Trong số đó, phát lại thấy cơ chế giữ đang hoạt động ngay khung đầu | 94 | 22 |

Một lượt cần thấy tay, không chạm, không mở vòng, cách mép ít nhất 5 px lúc đầu, các mẫu cách nhau dưới 90 ms. Đo từ khung `move` đầu tiên tới khi đích ra khỏi bán kính 5 px hoặc hết lượt. Dùng độ dịch lớn nhất của đầu ngón so với khung đầu trước khi đích ra ngoài. Bộ đếm [khựng giữa đường](../tooling/research/feel/finger.mjs#L55) bỏ 500 ms mỗi đầu nên không thấy phần này.

Các lượt trên đáng xem lại, chưa thể coi là lỗi. Ngón có thể đang duỗi lại sau khi bấm, người dùng có thể muốn giữ nguyên đích. Không cộng hai nhóm vì một động tác có thể gặp cả hai. Vị trí ghi là đích nội bộ, chưa qua phần làm mượt hiển thị.

### Các bản thử trên cùng dữ liệu

| Cách thử | Số lượt chờ sáng | Số lượt chờ chiều | Trôi khi nhả trái rồi tay về chỗ cũ, p95 sáng |
|---|---:|---:|---:|
| Phát lại bản hiện tại | 108/299 | 25/63 | 5,4 px |
| Giảm một nửa cả ba tham số giữ | 31/299 | 12/63 | 161,7 px |
| Nới góc vào thế có kiểm tra độ thẳng và khe | 120/312 | 27/65 | 90,1 px |
| **Nhả sớm có điều kiện** | **70/299** | **17/63** | **5,4 px** |

- Bản nhả sớm chỉ thử khi đã ở `move`, ngoài vòng, đã về tâm, không có ứng viên chạm hay dấu hiệu nghi bấm, được đi theo ngón hoàn toàn, độ thẳng >0,90 và khe >0,33. Phải qua 700 ms từ hành động gần nhất. Từ 65 ms sau lần giữ cuối, cho đi nếu điểm dẫn dịch ít nhất 0,03 lòng bàn tay hoặc đã qua 150 ms. Các tình huống khác giữ luật cũ.
- Thời gian trung vị tới khi ra khỏi 5 px giảm từ 170 xuống 132 ms buổi sáng và từ 167 xuống 134 ms buổi chiều. Có cả thời gian tay tự đứng yên. Bản này vẫn giữ ngưỡng vào thế 45°, nên riêng ca ở giây 259 còn tồn tại.
- Đo trôi bằng [tiêu chuẩn tay quay lại sau nhả](../tooling/research/feel/finger.mjs#L93). Chỉ có 26 mẫu sáng, 27 khi nới góc, không có mẫu chiều đủ chuẩn. p95 nhạy với từng mẫu. Phát lại thiếu ảnh màn hình để tái tạo tự động focus, tọa độ tay đã làm tròn và trạng thái được dựng lại. Vì thế cần so các bản phát lại với nhau. Thay đổi góc còn làm thay đổi tập lượt trỏ.
- Ở giữa lượt, 25/35 đoạn khựng buổi sáng trùng lúc [luật theo dõi ngón giữa](../app/src/engines/pointer/settle.ts#L46) bật khi phát lại. Kiểm tra thêm ngón giữa thực sự duỗi hay chỉ có ngón cái dịch làm đổi khe trước khi cho luật này chặn cả ngón trỏ. Giữ kiểm tra bấm phải.

### Thứ tự thử với người dùng

1. Thử nhả sớm có điều kiện trước. Giữ nguyên đường cong tốc độ và hiệu chỉnh để tách tác dụng. Thử riêng trỏ lại sau nghỉ, sau click, sau cuộn và nhích ngón khi tay tựa.
2. Thử cho trở lại thế chỉ ở 45–55° khi đầu ngón và khớp giữa cùng đi ổn định qua vài khung, không khép về ngón cái. Tách lần quay lại sau nghỉ ngắn khỏi nhả click. Đếm cả lúc người dùng muốn nghỉ mà chuột lại chạy.
3. Chấm bằng bài có đích 24 và 40 px theo bốn hướng, xen kẽ bài nhả click rồi giữ yên. Đo thời gian từ lúc ngón bắt đầu đi tới khi nhận thế, khi chuột ra khỏi 5 px, khi trúng đích, số lần sửa hướng và độ trôi sau nhả. Chỉ chọn bản nhanh hơn nếu vẫn giữ được độ chính xác và không tăng thao tác nhầm.

Camera trong phiên chiều cho mẫu mới cách nhau trung vị 33,3 ms. [MediaPipe](https://developers.google.com/edge/mediapipe/solutions/vision/gesture_recognizer?tab=Web) cung cấp các mốc bàn tay và nhãn cử chỉ. Ứng dụng phải tự phân biệt ý định chỉ, nghỉ và bấm. [Bộ lọc 1€](https://gery.casiez.net/1euro/) còn có đánh đổi giữa rung và độ trễ. Bản ghi không đo được trọn thời gian từ phơi sáng tới khi con trỏ hiện trên màn hình.

#### Đo lại ngoại tuyến

```bash
node tooling/research/feel/starts.mjs --since 2027-01-01T01-25-58 --through 2027-01-01T02-20-47
node tooling/research/feel/starts.mjs --since 2027-01-01T08-16-53 --through 2027-01-01T08-16-53 --seconds 360 --list
```

Thêm `--replay app/src` để thay vị trí đã ghi bằng kết quả phát lại, hoặc truyền đường dẫn bản sao có thay đổi cần so. Phép thử tín hiệu sạch dùng cấu hình cuối trong khoảng đã chọn và gọi riêng tầng con trỏ.
