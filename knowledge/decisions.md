# Đã chọn gì, vì sao

Mục mới ghi lên đầu: đổi gì, vì sao, số trước và sau, khi nào xem lại. Số lấy từ `node tooling/score.mjs`, trừ khi ghi khác.

## 30/12/2026: con trỏ theo tâm bàn tay thay vì đầu ngón cái

Ngón cái tham gia mọi cú chạm, nên dẫn bằng nó thì bấm là kéo con trỏ đi. Cùng đợt này `PRECISION` cũng đổi để nhích chậm thì con trỏ đi ít hơn.
Đo trên hai lần dùng thật đầu tiên, 9 phút thấy tay, 46 cú bấm có ngắm:

| | Trước: ngón cái | Chỉ đổi sang tâm bàn tay | Đổi cả `PRECISION` |
|---|---|---|---|
| bấm lệch, p50 và p95 | 5,4 và 31,7 px | 4,2 và 35,9 px | 2,6 và 24,1 px |
| con trỏ lắc khi tay đứng yên, p50 và p95 | 11,7 và 37,2 px | 8,1 và 21,1 px | 5,4 và 13,4 px |
| tay dừng rồi con trỏ mới tới nơi | 100 ms | 100 ms | 67 ms |
| cổ tay phải đi cho mỗi bề ngang màn | 1,32 | 1,43 | **1,55** lòng bàn tay |

Dòng cuối là cái giá. **Xem lại khi** người dùng nói mỏi cổ tay, hoặc phải đưa tay nhiều lần mới tới: nới `PRECISION` trước.
Ngón cái vẫn chọn lại được trong app, và cũng đỡ hơn trước nhờ `FLEX`: lắc p95 còn 12,7 px, bấm lệch p50 còn 2,8 px.

## 30/12/2026: chưa thêm model AI

Câu hỏi: thêm một model nhỏ chạy trên máy để nhận cú chạm chính xác hơn, đoán trước, hiểu ý định. Kết luận: chưa. Thiếu dữ liệu có nhãn, không thiếu tốc độ
(model chỉ tốn 0,01–0,07 ms mỗi khung hình).

Nhận cú chạm ngón trỏ, 231 cú, mọi model đều chỉnh về cùng mức báo ngoài nhãn với luật:

| | Bắt được | Nhầm rõ mỗi phút | Trễ p50 và p90 |
|---|---|---|---|
| **Luật hiện tại** | **177 (77%)** | **0,06** | **60 và 124 ms** |
| MLP 9.285 tham số | 182 (79%) | 0,23 | 100 và 242 ms |
| GRU 32 | 180 (78%) | 0,23 | 119 và 272 ms |
| MLP trên điểm thô | 168 (73%) | 0,17 | 68 và 236 ms |

- Chênh giữa MLP và luật nằm trong khoảng −6,7 tới +8,5 điểm %, tức là chưa phân biệt được. Model nhầm nhiều hơn và báo muộn hơn.
- Nhìn tận mắt 50 cú luật bỏ sót thì khoảng 15 là gõ thật, 15 không rõ. Vậy luật bắt chừng 84–91% chứ không phải 77%.
- Đoán trước để bấm sớm: sớm được 23% số cú thì bấm oan 5,3 lần mỗi phút.
- LLM hay VLM chạy trên máy: 0,42 giây mới ra chữ đầu tiên, chậm hơn một khung hình 7–13 lần.

Phép đo này có giới hạn: tay của một người, nhãn suy từ hình học nên chưa sạch, mỗi model train một lần. Ngón giữa, áp út, út chỉ có 10, 18 và 4 nhãn
nên không kết luận gì được.

**Xem lại khi** có khoảng 400 cú chạm nhãn thật, mỗi ngón ít nhất 100 (app ra đề "chạm ngón X" rồi ghi, chừng 10–12 phút), và model hơn luật trên 5 điểm %.
Đường cong học còn dốc (2, 4, 8, 16 bản ghi: 35, 59, 68, 80%), nên có thêm dữ liệu thì đáng thử lại.
Chỗ đặt: thay ruột `readTouch` trong engine `gesture`, TypeScript thuần. Cách làm và script chạy lại: `tooling/research/local-ai/report.md`.

## 30/12/2026: thả lỏng tay, chạm từng ngón vào ngón cái

Người dùng yêu cầu. Trước đó con trỏ theo ngón trỏ duỗi thẳng, và mỗi việc là một thế tay riêng. Giờ tay chỉ cần thả lỏng, mỗi đầu ngón chạm vào ngón cái là
một việc. Mỗi bên đo trên đúng những lần người dùng dùng kiểu đó:

| | Ngón trỏ, 19 lần, 32 phút thấy tay | Thả lỏng, 2 lần đầu, 9 phút thấy tay |
|---|---|---|
| việc làm được bằng cách chạm | 1 ngón | 4 ngón |
| cú chạm phải làm lại | 14% (180 cú) | 16% (111 cú) |
| con trỏ tự khựng rồi đi tiếp, mỗi phút | 7,2 | 2,4 |
| con trỏ giật lùi, mỗi phút | 0,69 | 0 |
| bấm lệch, p95 | 48 px (21 cú) | 24 px (46 cú) |
| con trỏ lắc khi tay đứng yên, p95 | 156 px (33 đoạn) | 13 px (17 đoạn) |
| cổ tay phải đi cho mỗi bề ngang màn | 1,29 | 1,55 lòng bàn tay |
| tay ảo chạm mà ra nhầm việc khác, trên 240 cú | 5 | 11 |

Số cú phải làm lại chưa bớt, và hai dòng cuối kém đi: hai việc cần làm tiếp nằm ở đầu `gesture.md`.

## 30/12/2026: những lựa chọn nhỏ đi kèm

| Chọn | Không chọn | Vì sao |
|---|---|---|
| khép ngón thì ghìm phần ngón | ghìm cả bàn tay | ghìm cả bàn tay thì con trỏ khựng mỗi lần khép và không kéo thả được. Chỉ còn cần khi người dùng chọn dẫn bằng ngón |
| vùng điều khiển đi theo chỗ đặt tay | cố định trong khung hình | nằm hay tựa thì tay ở thấp, vùng cố định bắt họ phải giơ lên |
| làm lại double click bị hụt | chèn thêm một cú nhấn để cứu | chèn sai thành click thừa. 9/13 cặp nhấn thật nằm ở 400–500 ms, đúng chỗ GNOME không nhận mà app nhận |
| ngón ra ngoài khung hình một chút vẫn điều khiển | dừng ngay | tay tựa thấp nên hay chạm mép hình; MediaPipe vẫn đoán đủ mượt. Lòng bàn tay ra ngoài mới dừng |
| giữ nhịp webcam khi đang thấy tay | để webcam tự chỉnh | thiếu sáng webcam tụt từ 30 xuống 17 fps. **Chưa đo trong phòng tối thật** |
| hiệu chỉnh theo từng điểm dẫn, tính bằng lòng bàn tay | theo camera và màn hình | đổi màn, đổi chỗ ngồi không phải hiệu chỉnh lại. Điểm chưa đo thì suy từ lần đo gần nhất |

## 30/12/2026: năm engine

Người dùng yêu cầu: chỗ nào nghẽn thì chỉ tối ưu chỗ đó. `vision`, `gesture`, `pointer`, `action`, `device` nối thành một chiều, mỗi engine đo mili giây riêng
(xem trong app, hoặc `live.metrics.engines`). `session.ts` ghép chúng và là hàm thuần, nhờ vậy bộ chấm chạy được không cần camera hay chuột.
