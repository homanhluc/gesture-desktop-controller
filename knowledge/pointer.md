# pointer: chỗ bàn tay ra chỗ con trỏ

Mọi thông số tính theo "quãng chuẩn": quãng đầu ngón trỏ đi được khi tì khuỷu tay và chỉ xoay cổ tay. Đổi điểm dẫn hay hiệu chỉnh tầm tay
chỉ đổi phép quy về quãng chuẩn (`range.ts`), phần làm mượt và ngắm mịn giữ nguyên.

## Các số kéo nhau

`node tooling/score.mjs` in năm số của engine này: tầm tay, cổ tay phải đi, con trỏ tới nơi muộn bao lâu, lắc khi tay yên, bấm lệch.
Tăng độ nhạy thì tay đi ngắn hơn nhưng lắc và bấm lệch tăng theo. Tăng `smoothing` thì bớt lắc nhưng con trỏ tới nơi muộn. `PRECISION` cho con trỏ đi ít
hơn lúc nhích chậm: ngắm dễ hơn, đổi lại cổ tay phải đi nhiều hơn. Chấm xong mà chỉ một số tốt lên thì thường là số khác đang trả giá.

Quãng mặc định của từng điểm (`TRAVEL` trong `range.ts`) đo trên tay của một người. Người khác thấy phải với thì hiệu chỉnh tầm tay trước khi sửa code.

## Vì sao làm vậy

- **Mặc định dẫn bằng tâm bàn tay.** Ngón cái tham gia mọi cú chạm nên dẫn bằng nó thì bấm là kéo con trỏ đi. Số so sánh ở `decisions.md`.
- **Vẫn dẫn bằng ngón được**, nhờ khép ngón thì chỉ ghìm phần ngón chứ không ghìm cả bàn tay (`control.ts`). Ghìm cả bàn tay thì lần nào khép ngón
  con trỏ cũng khựng, và không kéo thả được. Riêng ngón cái còn bị ghìm suốt lúc bàn tay đứng yên (`FLEX`).
- **Chạm rồi thì lùi về chỗ trước lúc khép** (`settle.ts`). Bỏ bước lùi, dẫn bằng ngón cái: bấm lệch p50 4,6 lên 12,1 px, p95 44 lên 85 px.
- **Vùng điều khiển đi theo chỗ đặt tay** (`cursor.ts`, `origin`), không cố định trong khung hình. Nhờ vậy nằm, ngồi, hay để tay thấp đều dùng được.
- **Đầu ngón ra ngoài khung hình một chút thì con trỏ vẫn đi**, chỉ dừng khi lòng bàn tay ra ngoài. MediaPipe vẫn đoán đủ mượt phần khuất.
- **Tới mép thì phải chạm đúng pixel cuối**, vì góc nóng và thanh ẩn nằm ở đó.

## Bắt đầu ở đâu

| Triệu chứng | Chỗ |
|---|---|
| rung lúc ngắm | `PRECISION`, `DEAD_ZONE_PALMS`, `cutoffFor` trong `cursor.ts` |
| trễ, ì | `BETA` và `cutoffFor` trong `cursor.ts`; còn khựng theo nhịp camera thì là `engines/device/glide.ts` |
| bấm lệch, con trỏ trôi lúc chạm | `trackControl` trong `control.ts`, `MAX_REWIND` trong `settle.ts` |
| phải với tay, mỏi cổ tay | `range.ts`, `PRECISION` trong `cursor.ts`, `EASE` trong `calibration.ts` |
| khựng giữa chừng rồi đi tiếp | thường là engine `gesture` tưởng tay đã đổi thế: `POINTING` trong `gesture.ts` |

Chấm một điểm dẫn khác: `node tooling/score.mjs --point thumb`.
