# Di chuột bằng ngón trỏ khi tay tựa yên

Nghiên cứu ngày 01/01/2027, làm trên bản sao. **Kết quả: bước 1 và 3 đã vào app, bước 2 vào với đường cong khác, kèm một luật không có ở đây.** Số đo của bản đang chạy và lý do ở mục “con trỏ ngắm chắc hơn” trong [decisions.md](decisions.md). Phần dưới giữ nguyên như lúc viết.

**Ưu tiên giữ đầu ngón trỏ làm điểm dẫn, giảm độ nhạy khi ngắm và ngăn cú đi bù sai lúc đổi thế.** Đo riêng lúc chỉ xuống vì động tác này rất dễ bị coi là chuẩn bị bấm. Giữ nguyên cách kéo và chọn ô trên vòng.

## Ba điều thấy trên tay thật

1. **Nhích rất ít cũng đi xa.** Giữa phiên `23-34-27`, người dùng hiệu chỉnh lại. Tầm ngang × dọc từ 1,70 × 0,80 còn 0,97 × 0,42 chiều dài lòng bàn tay. Trên màn 1920 × 1200 ở tốc độ 100%, dịch đúng 1% chiều dài đó theo ngang hoặc dọc cho quãng con trỏ 13,8 / 15,1 px trước đây và 23,7 / 28,9 px hiện nay. Đây là độ dài sau [quy đổi hai trục](../app/src/engines/pointer/range.ts#L19) và [quy đổi ra pixel](../app/src/engines/pointer/cursor.ts#L136), trước giảm tốc, lọc và bù mép. Dùng lại tầm cũ sẽ buộc tay phải đi xa hơn.
2. **Đang đi thì khựng, rồi đi bù.** Trong 24 lần phát lại thấy đích chuột đứng dù đầu ngón vẫn đi, 19 lần có tín hiệu nghi bấm trái, 2 lần chỉ có tín hiệu nghi bấm phải. Thời gian đứng trung vị 104 ms, bước kế tiếp 195 px. [Luật nghi bấm](../app/src/engines/pointer/settle.ts#L33) có thể [giữ cả bước](../app/src/engines/session.ts#L253), rồi [trả quãng đang giữ](../app/src/engines/pointer/cursor.ts#L241). Trong bản ghi gốc, ở các đoạn chủ yếu chỉ ngón cử động, con trỏ theo được 55% quãng quy đổi khi đi xuống và 65% ở hướng khác trong 400 ms. Đây là tỷ lệ quãng đường, không phải tỷ lệ trỏ trúng.
3. **Một cú văng có thể tái hiện.** Lúc 08:59,853 của phiên `23-58-33`, đích chuột đi 557 px, 33 ms sau quay lại. Bản phát lại tích 444 px, [bỏ qua một khung hình bất thường](../app/src/engines/pointer/cursor.ts#L257), nên lần kế tiếp dùng khoảng 68 ms để giới hạn tốc độ. Đích nhảy 613 px rồi luật dừng đưa nó về chỗ cũ. Qua lò xo `Glide`, độ xê dịch ước tính ở mẫu kế tiếp khoảng 240 px. Chỉ cần chờ thêm một mẫu ở tình huống này thì bước đó bằng 0. Mới xác nhận được một ca như vậy.

Hai phiên có nhịp hình trung vị 33,2 ms lúc di. Từ khi mã nhận khung hình tới khi xử lý xong lệnh là 20 ms ở trung vị, 27 ms ở p95. Con số đó chưa gồm lúc camera thu hình và con trỏ chạy tới đích. Thử riêng [Glide](../app/src/engines/device/glide.ts#L43) với một bước 100 px, nó tới nửa đường sau 40 ms, 90% sau 84 ms và vượt 3,5 px trước khi ổn định. Chưa có lý do ưu tiên đổi camera hoặc model.

## Bản thử đáng đưa vào so sánh A/B

| Thứ tự | Thay đổi thử nghiệm | Lý do và giới hạn |
|---|---|---|
| 1 | Khi vừa bỏ qua mẫu tay và đang giữ hơn 80 px, hoãn đi bù thêm một mẫu, trừ khi kéo hoặc đang trong vòng. Nếu đổi thế thì bỏ quãng đó, còn chỉ thì đi tiếp. | Khử cú văng nêu trên. Khi triển khai nên lưu rõ lý do bỏ mẫu, thử thêm khi rớt hình ở 17 fps. 80 px là mốc thử trên màn này. |
| 2 | Riêng lúc chỉ, dùng hệ số `0,08 + 0,92 × min(1, v / 0,75)²`, với `v` là tốc độ đã làm mượt theo lòng bàn tay mỗi giây. Dùng hằng số thời gian 85 ms khi tăng tốc, 45 ms khi giảm, hiện tại cả hai là 120 ms. | Ở tốc độ 0,2, hệ số giảm từ 0,30 xuống 0,15. Khi lia nhanh vẫn đạt 1. Hạ ngón để dừng thì độ nhạy giảm nhanh hơn. Vẫn cần kiểm tra quãng tay và độ trôi sau khi lia. |
| 3 | Chỉ nới ngưỡng nghi bấm từ 0,05 lên 0,07 khi đồng thời có khe trỏ–cái trên 0,33, độ thẳng trên 0,90 và khớp giữa đi về phía ngón cái trên 0,02 lòng bàn tay trong cửa sổ 75 ms. | Giảm số lần giữ nhầm khi chỉ xuống. Giữ nguyên điều kiện nhận cú chạm thật. Nếu nới mọi lúc, số lần khựng còn 11 nhưng độ lệch đích bấm trái p95 tăng từ 109 lên 172 px. |

Các mức trên chỉ là ứng viên cho tầm tay ngắn. Giữ nguyên bộ lọc 1€, vùng chết, cơ chế sang màn và lò xo. Chỉ thay đổi từng phần khi thử với người dùng.

### Phát lại hai phiên cùng tầm tay

| Chỉ số | Hiện tại | Chỉ giảm tốc toàn cục còn 80% | Bản thử đủ ba bước |
|---|---:|---:|---:|
| Xê dịch khi đã ngắm ổn định, trung vị / p95, px | 14,5 / 63,1 | 11,6 / 50,4 | **6,6 / 36,7** |
| Số đoạn xê dịch quá 12 px trong 160 đoạn | 98 | 75 | **42** |
| Số lần khựng khi đầu ngón vẫn đi | 24 | 25 | **19** |
| Tổng thời gian khựng, giây | 3,61 | 3,78 | **3,07** |
| Đích bấm trái lệch chỗ ngắm, trung vị / p95, px, 80 cú | 1,2 / 108,6 | 0,9 / 85,5 | **0,5 / 76,7** |
| Khung có lệnh ngoài di chuột khác mốc | — | 1 | 0 |

Hạ tốc toàn cục cũng ảnh hưởng vòng chọn. Cùng đường tay ở giây 136,4 phiên thứ hai, lệnh chuyển từ Ctrl+R sang Ctrl+S. Chưa biết ô người dùng muốn lấy. Bản thử chỉ đổi độ nhạy khi trỏ bình thường.

**Chỗ bản thử còn kém.** Nếu tính cả lúc vừa dừng, p95 quãng đích đi trong khoảng nửa giây tăng từ 192 lên 200 px trên 471 đoạn. Qua `Glide` ước tính 336 lên 368 px. Còn 19 lần khựng, trung vị của các lần còn lại là 131 ms. Chỉ 20 cú nhả rồi tay quay về đủ điều kiện đo, cú trôi lớn nhất tăng từ 223 lên 376 px. Cần xem riêng lúc dừng và khi vừa nhả trước khi phát hành.

### Ngắm đích mô phỏng

Cùng màn, tầm tay mới, người mô phỏng đưa ngón thẳng về phía đích. Mỗi bản có 114 đoạn nhiễu tay × 24 đích. Hết 8 giây chưa giữ được trong đích đủ 200 ms thì tính quá hạn.

| Chỉ số | Hiện tại | Tốc độ 80% | Bản thử |
|---|---:|---:|---:|
| Thời gian trung bình mọi đích, giây | 2,34 | 2,09 | **2,06** |
| Đích 24 px, giây | 3,20 | 2,78 | **2,57** |
| Số lần chỉnh thêm ở đích 24 px | 5,71 | 4,66 | **4,28** |
| Quá hạn ở đích 24 px, trên 912 lượt | 90 | 47 | **22** |
| Đích 80 px, giây | 1,55 | **1,47** | 1,58 |
| Vượt bán kính 0,55 lòng bàn tay, phần trăm đích | **44,2%** | 56,8% | 53,8% |

Trên đích nhỏ, trung bình số học giảm khoảng 20%. So từng cặp bằng trung bình log thời gian theo đoạn tay cho mức giảm 14,1%, khoảng bootstrap 95% xấp xỉ 10–18%. Với đích 80 px chưa phân biệt được hơn kém. Bán kính 0,55 chỉ là dấu hiệu có thể phải đưa cả tay. Chưa đo được độ mỏi.

**Giữ góc hiệu chỉnh.** Tầm mới biến một đường ngang trong ảnh thành đường dốc khoảng 10° trên màn. Bỏ góc bù và giữ độ dài hai trục làm thời gian theo cặp giảm 15,4% so với hiện tại nếu ngón đi thẳng về đích, nhưng tăng 8,9% nếu ngón đi theo hai trục cũ đã quen. Bản thử giữ góc cải thiện ở cả hai giả định, lần lượt 6,8% và 5,1%. Cần đích thật để biết người dùng muốn trỏ hướng nào.

## Đo và kiểm tra tiếp

- Phát lại trên máy hai bản ghi ngày 31/12/2026 theo tên file UTC, từ sau hiệu chỉnh ở `23-34-27` và toàn bộ thời gian bật ở `23-58-33`. Có 46.425 khung bật, 15.564 khung gốc đang di, có tay, không chạm và không mở vòng. Khởi tạo con trỏ ở vị trí đầu đoạn, dùng cấu hình và các vòng đã ghi. Vị trí tính lại có thể khác vì điểm tay bị làm tròn và trạng thái khởi đầu. Không gửi lệnh ra chuột thật.
- Đo ổn định trên cùng 160 đoạn 750–800 ms, lòng bàn tay cách đầu đoạn tối đa 0,04, đầu ngón tối đa 0,07 lòng bàn tay. Bỏ 250 ms đầu rồi lấy độ xa nhất từ mẫu đầu còn lại. Dựng lại `Glide` bằng đồng hồ ảo theo thời điểm ghi lệnh, lấy mẫu ở từng khung camera. Đây là ước lượng, chưa quan sát trực tiếp con trỏ hệ điều hành. Độ lệch bấm tính từ đích chuột trước lúc khép ngón theo [finger.mjs](../tooling/research/feel/finger.mjs).
- Đếm khựng khi đích đứng ít nhất 85 ms, đầu ngón đi từ 0,05 lòng bàn tay, cách mép trên 4 px và cách đầu hoặc cuối đoạn di liên tục ít nhất 500 ms. Chỉ tính đoạn có bước đi tiếp. Nhãn nghi bấm lấy từ trạng thái thuật toán. Bản ghi thiếu vị trí mục tiêu nên chưa kết luận được ý định từng lần.
- Dùng [aiming.mjs](../tooling/score/aiming.mjs) với tầm cuối trong hai bản ghi thay cho hằng `RANGE` cũ. Lấy dữ liệu từ `2026-12-30T15-20` tới hết `2026-12-31T23-58-33`. Trong 154 đoạn đủ điều kiện, dùng 40 đoạn đầu để thử tham số rồi so 114 đoạn còn lại theo cùng mã đoạn, cỡ đích, quãng và hạt giống. Tất cả là dữ liệu một người. Chỉ dùng kết quả mô phỏng để so các bản.
- Thử trực tiếp trong màn tập có con trỏ ảo. Luân phiên bản hiện tại và từng bước thử, tay luôn có chỗ tựa. Đưa ngón ngang, dọc, chéo, đổi chiều, dừng ở nút 24 / 40 / 80 px rồi bấm. Ghi riêng thời gian tới đích, số lần ra khỏi đích, độ trôi sau khi dừng, cú bấm trượt và số lần phải dời bàn tay. **Chỉ đổi mặc định khi ngắm nút nhỏ tốt hơn, con trỏ không trôi xa hơn sau khi lia và không phải với tay thêm.** Kiểm tra kéo, bấm đúp, bỏ khung hình và chọn vòng trước khi phát hành.

### Chạy lại trên máy đã đo

Các bản sao và phép đo nằm trong `tooling/.cache/index-study/`, chỉ có trên máy này. `base` là mã lúc bắt đầu nghiên cứu, `gate` thử bước 1, `safe` thử bước 1 và 2, `pick` thử cả ba. Để xem riêng 114 đoạn kiểm tra, dùng kết quả của lệnh cuối. Lệnh mô phỏng trước đó in cả 40 đoạn thăm dò.

```bash
DETAIL=1 node tooling/.cache/index-study/fixed.mjs base gate safe pick p80 wide
LIMIT=160 node tooling/.cache/index-study/sim.mjs base pick p80
node tooling/.cache/index-study/change.mjs
```

## Cơ sở nghiên cứu

[Casiez, Roussel và Vogel](https://gery.casiez.net/1euro/) hướng dẫn cân chỉnh riêng khi tay yên và lúc đi nhanh. Trên 960 lượt thăm dò, hạ cặp thông số lọc từ 1 / 12 xuống 0,8 / 6 làm thời gian trung bình tăng từ 2,26 lên 2,42 giây. Tăng gấp đôi vùng chết cũng lên 2,42 giây.

[Pavlovych và Stuerzlinger](https://vvise.iat.sfu.ca/pubs/pavlovych2009tradeoff) cho thấy rung ảnh hưởng đặc biệt mạnh đến lỗi khi chọn đích nhỏ. [AutoGain](https://arxiv.org/abs/1611.08154) gợi ý đo các nhịp chỉnh thừa hoặc thiếu để chọn độ nhạy. Các nghiên cứu này định hướng cách đo. Thông số đề xuất ở đây đến từ thử nghiệm trong dự án.
