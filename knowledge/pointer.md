# pointer: chỗ bàn tay ra chỗ con trỏ

Con trỏ đi theo đầu ngón trỏ khi ngón duỗi thẳng, trong một vùng phủ vừa màn đang có con trỏ. Mặc định nó đi qua mọi màn: đẩy quá mép `CROSS_PALMS` thì sang màn bên cạnh.
Vùng nằm ở chỗ tay đặt chứ không cố định trong khung hình, nên nằm, ngồi hay để tay thấp đều dùng được. Mọi thông số tính theo "quãng chuẩn" (`REACH`): đổi tầm tay chỉ đổi phép quy về quãng chuẩn trong `range.ts`.

Lúc một vòng đang mở thì con trỏ đứng yên và ngón trỏ thành cần gạt: `stick.ts`, luật ở `action.md`.

Người chống khuỷu tay thì ngả cẳng tay thay cho nâng tay: `lean.ts` đổi cỡ bàn tay thành quãng lên xuống rồi cộng vào điểm dẫn, trước cả phần kéo thả. Chỉ chạy khi hiệu chỉnh đã nhận ra kiểu đó (`range.lean`).

## Điểm nào dẫn con trỏ

| Lúc | Điểm dẫn |
|---|---|
| đang chỉ | đầu ngón trỏ, nên tay tựa yên mà nhích ngón hay xoay cổ tay là đủ |
| đang kéo | chỗ hai ngón chụm |
| ngón đang đổi thế | tâm bàn tay cộng đoạn `lead` nhớ từ lúc chỉ |

Đổi điểm dẫn thì con trỏ ở yên, như nhấc chuột lên đặt lại. Với chưa tới thì co ngón, đưa tay về rồi duỗi ra đi tiếp.

Cái giá là cú bấm cũng làm đầu ngón đi. Bốn lớp lo chuyện đó, theo thứ tự thời gian. Bỏ một lớp thì phải đo lại bằng `finger.mjs`:

1. Ngón tự đi về phía ngón cái thì hiện trễ một khung hình (`DOUBTFUL_SPEED`), để kịp biết có phải bấm không.
2. Nghi là sắp bấm (`isTapping`, `isReaching`) thì con trỏ chờ. Hoá ra không phải thì đi bù trong `REPAY_S`. Riêng khi cả bàn tay đang đưa đi (`TRAVELLING_SPEED`) thì phần của bàn tay vẫn hiện ra, chỉ phần của ngón là chờ: lúc bấm thật thì bàn tay gần như yên.
3. Chạm rồi thì lùi về chỗ trước lúc ngón khép (`settle.ts`), quãng còn nợ thì bỏ.
4. Nhả rồi thì ở yên trong lúc ngón duỗi về (`HOLD`).

Hạ cả ngón để trỏ xuống khác cong ngón để bấm ở khớp giữa: hạ thì khớp giữa cũng đi (`knuckle`). Ngón còn thẳng, còn xa ngón cái mà khớp giữa đi theo thì là đang hạ (`LOWERING`), phải đi xa hơn mới bị nghi. Còn khép nhanh cả ngón vào ngón cái thì giống hệt cú bấm, không số nào tách được, nên con trỏ đứng chờ.

## Ba lời hứa

1. **Tay không đi thì con trỏ không đi.** Giơ tay lên, mở nắm tay, đặt tay chỗ khác: con trỏ ở yên. Tay đi thì con trỏ đi
   y như tay. Chỉ khi nó còn xa mép hơn hẳn tay và tay đi nhanh thì mới đi nhanh hơn (`CATCH_UP`), để đưa tay hết tầm là tới mép. Hai trục chung một hệ số nên không bị bẻ hướng.
2. **Bấm là trúng chỗ đang ngắm.** Chạm rồi thì lùi về chỗ trước lúc ngón khép (`settle.ts`). Nhả rồi thì con trỏ còn ở đó cho tới khi tay đi hẳn (`HOLD`).
3. **Tới mép thì chạm đúng pixel cuối**, vì góc nóng và thanh ẩn nằm ở đó, kể cả mép giáp màn khác. Tay đi quá tầm thì kéo cả vùng theo, nên quay lại là con trỏ rời mép ngay.

## Đường đi của một khung hình

`stepCursor`: bỏ khung hình model đặt sai đầu ngón (`LEAP`) và chờ thêm một khung hình nữa rồi mới đi bù (`hasSkipped`), lọc nhiễu (`oneEuro.ts`), vùng chết, chỗ đặt tay (`aim`), rồi quãng đi (`followHand`). `session.ts` lùi về chỗ ngắm nếu vừa chạm.
`engines/device/glide.ts` kéo con trỏ thật theo như lò xo, mỗi bước 8 ms.

## Bắt đầu ở đâu

| Triệu chứng | Chỗ |
|---|---|
| rung lúc ngắm | `PRECISION`, `DEAD_ZONE_PALMS`, `FILTER` trong `cursor.ts` |
| trễ | `FILTER` trong `cursor.ts`, `SPRING_MS` trong `engines/device/glide.ts` |
| khựng theo nhịp camera | `SPRING_MS` trong `engines/device/glide.ts` |
| ì, đưa tay chậm mà con trỏ tới thiếu | giảm `PRECISION.fullSpeed` hoặc `PRECISION.curve`, tăng `PRECISION.slowest`; ngắm đích nhỏ sẽ khó hơn |
| vừa dừng tay mà con trỏ còn trôi, hoặc vừa lia đã ì | `PACE_SMOOTHING_S` trong `cursor.ts` |
| đang đưa đi thì con trỏ khựng rồi nhảy một đoạn | `LOWERING` trong `settle.ts`, `TRAVELLING_SPEED` trong `cursor.ts`; đếm bằng `finger.mjs` |
| ngón đi mà con trỏ không đi, nhất là lúc đưa xuống | `TAPPING` trong `settle.ts` (tưởng sắp bấm), hoặc `POINTING` trong `gesture.ts` (tưởng thôi chỉ) |
| con trỏ nhích đi ngay trước khi bấm, hoặc tụt xuống khi vừa di vừa bấm | `TAPPING` trong `settle.ts`, `DOUBTFUL_SPEED` trong `cursor.ts` |
| bấm phải kéo con trỏ đi | `REACHING` trong `settle.ts` |
| bấm lệch | `NOISE` và `MAX_WALK` trong `settle.ts` |
| con trỏ văng đi rồi quay về trong một hai khung hình | `LEAP` trong `cursor.ts` |
| kéo mà đoạn đầu con trỏ đứng im | `aim` trong `cursor.ts` (tưởng vừa đặt tay chỗ mới), `missed` trong `session.ts` |
| tay đã quay vào mà con trỏ còn dính mép, hoặc nhảy một phát sau khi chờ | `payable`, `MAX_SPEED` trong `cursor.ts` |
| giữ rồi xoay cổ tay mà không thành kéo | `DRAG_PALMS` trong `engines/action/interaction.ts` |
| trôi sau khi bấm, hoặc ngược lại là dính sau khi bấm | `HOLD` trong `cursor.ts` |
| con trỏ đi chệch hướng tay, dọc nhạy hơn ngang | `EVENNESS` trong `range.ts` |
| lỡ sang màn khác, hoặc phải đẩy mạnh mới sang | `CROSS_PALMS` trong `cursor.ts` |
| phải với tay, mỏi cổ tay | hiệu chỉnh lại, chỉ dùng ngón và cổ tay: tầm đo bằng cả cánh tay thì lúc dùng cũng phải đưa cả cánh tay. Rồi mới tới `range.ts`, `PRECISION`, `EASE` trong `calibration.ts` |
| sau khi nghỉ con trỏ chạy nhanh hay chậm bất thường | `CATCH_UP`, `LANDING` trong `cursor.ts` |

## Tự động focus

`magnet.ts`, mặc định tắt. `findTarget` tìm vật đứng riêng gần con trỏ nhất trong hình màn hình; hai vật xa gần ngang nhau thì không đoán. `stepAim` giữ viền đứng vững: thấy vật khác đủ lâu mới dời.
`stepFocus` trong `session.ts` chỉ tìm lúc tay đi chậm. Chỉ cú chạm nhanh rơi vào vật (`landOn`), giữ và kéo thì nhấn đúng chỗ con trỏ.
Đo: `node tooling/research/magnet/measure.mjs` (trúng, nhầm, viền đổi mấy lần mỗi giây khi ngón run).

## Đo

- `node tooling/research/feel/finger.mjs [app/src cần chấm ...]`: trên bản ghi thật, tay tựa yên mà chỉ ngón hay cổ tay cử động thì con trỏ có theo không, có khựng không, và cái giá: nhích trước khi bấm, lệch, trôi, lắc. **Đổi điểm dẫn thì xem cái này trước.**
- `node tooling/research/feel/drag.mjs [app/src cũ]`: mọi cú kéo trên tay thật, tay kéo xa mà con trỏ đi được bao nhiêu, mấy lần bị nuốt đoạn đầu.
- `node tooling/score/aiming.mjs [app/src cần chấm ...]`: một người dùng mô phỏng nhìn con trỏ trễ 170 ms rồi chỉnh tay tới đích, trên nhiễu của tay thật lúc giữ yên. Có người chỉ cử động ngón trỏ, có người đưa cả tay. Dùng số
  này để **chọn**. Đổi mẫu ngẫu nhiên thì trung bình xê dịch chừng 2–4%, nên hơn kém nhau dưới mức đó thì coi như bằng. Chỉ để so các bản, không phải thời gian của người thật.
- `node tooling/research/feel/compare.mjs <mốc/app/src> <app/src>`: cũng người mô phỏng đó nhưng so theo cặp và có khoảng tin 95%. **Dùng cái này để kết luận hơn kém**, có cả người hay hạ tay nghỉ.
- `node tooling/research/feel/feel.mjs [app/src ...]`: con trỏ đi có giống tay không: lệch hướng, dọc so với ngang, đi rồi về.
- `node tooling/score/pointer.mjs [app/src cần chấm ...]`: phát lại bản ghi, dùng làm **hàng rào**. Nó từng khen một bản làm ngắm đích nhỏ kém đi, nên đừng chọn chỉ theo nó.
  Nó lấy lòng bàn tay làm mốc, nên ngón cố ý đi mà lòng bàn tay yên thì bị tính là lắc, trôi, lệch. So bản này với bản theo tâm bàn tay thì các hàng đó luôn xấu đi.

- "Lắc" ở mức 95% vẫn cao vì trong nửa giây đó tay thật có xê dịch tới 0,05 lòng bàn tay, tức khoảng 70 px. Nhìn số giữa.
- "Bấm lệch" ở mức 95% là những cú bấm lúc con trỏ còn đang chạy, nên chỗ đang ngắm là chỗ nào cũng không rõ. Tay đã dừng rồi mới bấm thì 90% số cú lệch không quá 6 px.
- Bản ghi cho biết tay đi đâu chứ không cho biết người dùng nhìn thấy gì: họ đã chỉnh tay theo con trỏ của bản cũ. `aiming.mjs` bù một phần chỗ đó; chắc chắn thì vẫn phải nhờ họ dùng thử.
