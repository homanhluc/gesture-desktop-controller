# gesture: landmark ra cử chỉ

Khoảng cách và quãng đường đều tính bằng lòng bàn tay, nên tay gần hay xa camera không đổi ngưỡng. Ngón đánh số 0 trỏ, 1 giữa, 2 áp út, 3 út.

## Đang biết là chưa tốt (đo tối 30/12/2026)

1. **Chạm khẽ từ tay thả lỏng hay bị sót.** Trái với "chạm khẽ là nhận", nên đây là việc đáng làm trước. Lúc dùng thật, tay thả lỏng để ngón trỏ cách
   ngón cái 0,28–0,31, ngón giữa 0,30–0,36 và hơi co (duỗi 0,92–1,00). `LIGHT` đòi trước đó phải cách trên 0,3 và `APART` đòi duỗi trên 0,95 liền
   60 ms, nên chuỗi đứt. Ví dụ bản ghi `2026-12-30T13-38-22`, chỗ `analyze.mjs` báo 05:56: ba cú chuột phải
   khẽ liền nhau đều trượt, có cú sát tới 0,11.
   - Nới thẳng `LIGHT` (`apart` 0,27, `drop` 0,12): thêm 6 cú trên hai lần dùng mới nhất, nhưng 2 cú là tay trôi xuống 0,24–0,28 rồi nằm yên, một cú
     còn thành kéo. Không dùng được.
   - Thêm luật riêng, chỉ nhận khi lúc chạm cách không quá 0,2 và khép trong 150 ms: thêm 5 cú trỏ, 1 cú giữa, hết hai ca nhầm kia, tay ảo không đổi.
     Còn một ca nhầm rõ lúc đang thôi giơ hai ngón, nên phải bỏ qua chạm khẽ ngay sau khi cuộn. Chưa đưa vào app.
2. **Khép thong thả tới ngón giữa hay áp út thì đôi khi ra click trái.** Tay ảo khép trong 520 ms: đúng 16/20 cho mỗi ngón. Trên đường đi, ngón cái
   lướt sát ngón trỏ. Bắt đầu ở `chooseFinger` và `LEAD` trong `touch.ts`, soi bằng `--show Pinch_Ring`.
3. **Khoảng 15% cú chạm có một cú hụt ngay trước nó**, tức là người dùng phải làm lại. Nguyên nhân từng cú thì xem bằng `analyze.mjs`.
4. **Khoảng 1 trong 20 lần hạ tay xuống nghỉ lọt ra một click trái** (4 trong 90 lần).
5. Ngón giữa, áp út, út mới có chưa tới 20 cú mỗi ngón trên tay thật, nên ngưỡng của ba ngón này chủ yếu dựa vào tay ảo.

## Thế tay

- **Dẫn con trỏ** (`POINTING`): ngón trỏ thẳng theo hướng bàn tay. Bàn tay mở cũng có ngón trỏ thẳng nên cũng dẫn.
- **Bung tay** (`SPLAY`, `BURST`): từ co ngón tới xoè hết cỡ. Số đo ở `decisions.md`.

## Vì sao ngưỡng như vậy

| Ở đâu | Số đo đứng sau |
|---|---|
| khoảng cách ngón (`GAP_ZERO`) | Chạm thật 0,11–0,25, tay thả lỏng từ 0,28. Hai dải gần như dính nhau, nên khoảng cách một mình không đủ: `readClosing` còn đòi ngón đó vừa mở ra rồi khép lại |
| `APART.reach` 0,95 | Ngón thả lỏng duỗi 1,00–1,06 nhưng có khung hình tụt còn 0,99. Để 1 thì chuỗi "đã tách đủ 60 ms" hay đứt. Đổi 1 sang 0,95: tay ảo trượt 31 cú còn 0, nhầm 13 còn 11, không số nào xấu đi |
| `LEAD` xét cả chỗ ngón sắp tới | Đi được nửa đường tới áp út hay út, ngón cái chỉ cách ngón trỏ 0,26–0,34, gần bằng đang chạm trỏ |
| áp út mặc định 0,45, ngón khác 0,55 | 28 góc tay ảo ở ngưỡng 0,55: trỏ 28, giữa 28, út 26, áp út chỉ 18. Camera thấy áp út còn cách ngón cái dù đã chạm |
| hai bộ điều kiện `WIDE` và `LIGHT` | Người dùng bấm hai kiểu: mở hẳn rồi khép, hoặc để tay thả lỏng rồi nhấp nhẹ. Bấm thật khép trong 66–244 ms |
| hai ngón chỉ xét hình học | MediaPipe bỏ nhãn 60% số khung hình thật đang giơ hai ngón |
| vuốt đòi tay xoè sẵn | Bỏ điều kiện này thì 997 giây dẫn con trỏ có 24 lần trông y hệt một cú vuốt |

Cú vuốt thật của người dùng: khuỷu tay tì bàn, chỉ cổ tay xoay, đầu ngón đi 1,2–3,6 lòng bàn tay trong 70–300 ms. Đòi quãng dài hơn là bắt họ nhấc cả tay.

## Đã thử

- Chỉnh thêm được một ít: `LIGHT.apart` 0,3 xuống 0,27 cùng `LIGHT.maxClosingMs` 300 lên 450 thì bắt 158 lên 164 trong 208 cú, không thêm nhầm rõ.
  Chỉ 2 trong 6 cú thêm nhìn rõ là thật, nên chưa đổi.
- Đừng siết `othersChange` xuống 0,2: mất 13 cú. Đừng hạ `APART.forMs` xuống 30: thêm 12 lần báo mập mờ.
- Thay luật bằng model nhỏ: xem mục model AI trong `decisions.md`.

## Thêm hoặc đổi một cử chỉ

Khai báo trong `app/src/shared/gestures.ts`, rồi typecheck dẫn tới chỗ tính thế tay. Typecheck không báo hai chỗ:

- `SIGNS` trong `tooling/score/measure.mjs`. Thiếu thì bộ chấm không đếm cử chỉ đó. `node --test tooling/score/score.test.mjs` sẽ kêu nếu nó nằm trong bộ mặc định.
- Tư thế cho tay ảo trong `tooling/virtual-hand/hand.mjs`. Thiếu thì cử chỉ mới không có gì để kiểm ngoài tay thật.
