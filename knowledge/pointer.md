# pointer: chỗ bàn tay ra chỗ con trỏ

Con trỏ đi theo đầu ngón trỏ khi ngón duỗi thẳng, trong một vùng phủ vừa màn đang có con trỏ. Mặc định nó đi qua mọi màn: đẩy quá mép `CROSS_PALMS` thì sang màn bên cạnh. Điểm dẫn là tâm bàn tay cộng đoạn `lead`; đoạn này chỉ trượt ra đầu ngón trong lúc tay
đi (`LEAD_PALMS`), nên ngón run hay co lại để bấm không kéo con trỏ. Vừa đi vừa co ngón để bấm thì đoạn này đứng yên (`isClosing`). Vùng nằm ở chỗ tay đặt chứ không cố định trong khung hình, nên nằm, ngồi hay để
tay thấp đều dùng được. Mọi thông số tính theo "quãng chuẩn" (`REACH`): đổi tầm tay chỉ đổi phép quy về quãng chuẩn trong `range.ts`.

## Ba lời hứa

1. **Tay không đi thì con trỏ không đi.** Giơ tay lên, mở nắm tay, đặt tay chỗ khác: con trỏ ở yên. Tay đi thì con trỏ đi
   y như tay. Chỉ khi nó còn xa mép hơn hẳn tay và tay đi nhanh thì mới đi nhanh hơn (`CATCH_UP`), để đưa tay hết tầm là tới mép.
2. **Bấm là trúng chỗ đang ngắm.** Chạm rồi thì lùi về chỗ trước lúc ngón khép (`settle.ts`). Nhả rồi thì con trỏ còn ở đó cho tới khi tay đi hẳn (`HOLD`).
3. **Tới mép thì chạm đúng pixel cuối**, vì góc nóng và thanh ẩn nằm ở đó, kể cả mép giáp màn khác. Tay đi quá tầm thì kéo cả vùng theo, nên quay lại là con trỏ rời mép ngay.

## Đường đi của một khung hình

`stepCursor`: lọc nhiễu (`oneEuro.ts`), vùng chết, chỗ đặt tay (`aim`), rồi quãng đi (`followHand`). `session.ts` lùi về chỗ ngắm nếu vừa chạm.
`engines/device/glide.ts` kéo con trỏ thật theo như lò xo, mỗi bước 8 ms.

## Bắt đầu ở đâu

| Triệu chứng | Chỗ |
|---|---|
| rung lúc ngắm | `PRECISION`, `DEAD_ZONE_PALMS`, `FILTER` trong `cursor.ts` |
| trễ | `FILTER` trong `cursor.ts`, `SPRING_MS` trong `engines/device/glide.ts` |
| khựng theo nhịp camera | `SPRING_MS` trong `engines/device/glide.ts` |
| ì, đưa tay chậm mà con trỏ tới thiếu | giảm `PRECISION.fullSpeed`; ngắm đích nhỏ sẽ khó hơn |
| bấm lệch | `NOISE` và `MAX_REWIND` trong `settle.ts` |
| vừa di vừa bấm thì con trỏ tụt xuống | `CLOSING_PALMS` trong `settle.ts` |
| trôi sau khi bấm, hoặc ngược lại là dính sau khi bấm | `HOLD` trong `cursor.ts` |
| con trỏ đi chệch hướng tay, dọc nhạy hơn ngang | `EVENNESS` trong `range.ts` |
| lỡ sang màn khác, hoặc phải đẩy mạnh mới sang | `CROSS_PALMS` trong `cursor.ts` |
| phải với tay, mỏi cổ tay | hiệu chỉnh tầm tay trước, rồi mới tới `range.ts`, `PRECISION`, `EASE` trong `calibration.ts` |
| sau khi nghỉ con trỏ chạy nhanh hay chậm bất thường | `CATCH_UP`, `LANDING` trong `cursor.ts` |

## Đo

- `node tooling/score/aiming.mjs [app/src cần chấm ...]`: một người dùng mô phỏng nhìn con trỏ trễ 170 ms rồi chỉnh tay tới đích, trên nhiễu của tay thật lúc giữ yên. Dùng số
  này để **chọn**. Đổi mẫu ngẫu nhiên thì trung bình xê dịch chừng 2–4%, nên hơn kém nhau dưới mức đó thì coi như bằng. Chỉ để so các bản, không phải thời gian của người thật.
- `node tooling/research/feel/compare.mjs <mốc/app/src> <app/src>`: cũng người mô phỏng đó nhưng so theo cặp và có khoảng tin 95%. **Dùng cái này để kết luận hơn kém**, có cả người hay hạ tay nghỉ.
- `node tooling/research/feel/feel.mjs [app/src ...]`: con trỏ đi có giống tay không: lệch hướng, dọc so với ngang, đi rồi về.
- `node tooling/score/pointer.mjs [app/src cần chấm ...]`: phát lại bản ghi, dùng làm **hàng rào**. Nó từng khen một bản làm ngắm đích nhỏ kém đi, nên đừng chọn chỉ theo nó.

- "Lắc" ở mức 95% vẫn cao vì trong nửa giây đó tay thật có xê dịch tới 0,05 lòng bàn tay, tức khoảng 70 px. Nhìn số giữa.
- "Bấm lệch" ở mức 95% là những cú bấm lúc con trỏ còn đang chạy, nên chỗ đang ngắm là chỗ nào cũng không rõ. Tay đã dừng rồi mới bấm thì 90% số cú lệch không quá 6 px.
- Bản ghi cho biết tay đi đâu chứ không cho biết người dùng nhìn thấy gì: họ đã chỉnh tay theo con trỏ của bản cũ. `aiming.mjs` bù một phần chỗ đó; chắc chắn thì vẫn phải nhờ họ dùng thử.
