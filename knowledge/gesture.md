# gesture: landmark ra cử chỉ

Khoảng cách và quãng đường đều tính bằng lòng bàn tay, nên tay gần hay xa camera không đổi ngưỡng. Chỉ xét hai ngón: 0 trỏ, 1 giữa.
`touch.ts` là luật chạm, `gesture.ts` là máy trạng thái, `landmarks.ts` là số đo từ 21 điểm. Lý do của từng ngưỡng nằm ngay cạnh hằng số.

## Đang biết là chưa tốt

- **Chụm ba đôi khi bị hiểu là đè chuột trái**, vì ngón giữa tới muộn hơn `HELD.ms`. Đã thử tách hai kiểu bằng khoảng cách ngón giữa, độ xoè và độ duỗi:
  cú chụm hỏng (0,19, 0,39, 0,80) nằm lẫn giữa những cú kéo thật (ví dụ 0,22, 0,45, 0,76), nên không có ngưỡng nào tách được.
- **Khoảng 5 trong 110 lần hạ tay xuống nghỉ lọt ra một việc.**
- Tất cả ngưỡng đo trên tay của một người.

## Thế tay

- **Dẫn con trỏ** (`POINTING`): ngón trỏ thẳng theo hướng bàn tay. Bàn tay mở cũng có ngón trỏ thẳng nên cũng dẫn.
- **Chìa ngón cái** (`THUMB`): ngón cái thẳng, tách khỏi nắm tay, bốn ngón kia gập. Tay tựa thì ngón nghiêng 50 tới 82 độ, nên đừng bắt nó đứng thẳng.
- **Bung tay** (`SPLAY`, `BURST`): từ co ngón tới xoè hết cỡ. Số đo ở `decisions.md`.
- **Chữ V** (`VICTORY`): trỏ và giữa thẳng, tách rõ, hai ngón kia gập. Hai ngón khép hờ là đang chỉ, nên ngưỡng tách mới là chỗ quyết định. Số đo ở `decisions.md`.
- **Nghỉ** (`FIST`): nắm lại hoặc buông thõng thì mọi cú chạm bị bỏ.

## Chạm mà bị bỏ

`isAccidental` là các ngón ở cạnh nhau vì tay đang nắm, buông, nằm ngang hay lật cổ tay. Bị bỏ một lần thì phải mở ngón ra mới được tính lại.
`node tooling/analyze.mjs` nói từng cú bị bỏ vì lý do nào.

## Thêm hoặc đổi một cử chỉ

Khai báo trong `app/src/shared/gestures.ts`, rồi typecheck dẫn tới các chỗ còn lại. Sau đó thêm cảnh cho tay ảo, xem `action.md`.
