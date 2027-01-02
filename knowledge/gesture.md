# gesture: landmark ra cử chỉ

Khoảng cách và quãng đường đều tính bằng lòng bàn tay, nên tay gần hay xa camera không đổi ngưỡng. Chỉ xét hai ngón: 0 trỏ, 1 giữa.
`touch.ts` là luật chạm, `gesture.ts` là máy trạng thái, `landmarks.ts` là số đo từ 21 điểm. Lý do của từng ngưỡng nằm ngay cạnh hằng số.

## Đang biết là chưa tốt

- **Chụm ba đôi khi bị hiểu là đè chuột trái**, vì ngón giữa tới muộn hơn `HELD.ms`. Đã thử tách hai kiểu bằng khoảng cách ngón giữa, độ xoè và độ duỗi:
  cú chụm hỏng (0,19, 0,39, 0,80) nằm lẫn giữa những cú kéo thật (ví dụ 0,22, 0,45, 0,76), nên không có ngưỡng nào tách được.
- **11 trong 271 lần tay rời khung hình có một việc xảy ra ngay sát trước đó.** Một phần là người dùng bấm xong mới hạ tay, nên đây là số nghi ngờ.
- **Vừa bấm xong mà nắm tay ngay trong nửa giây thì thành bấm đúp**: cú thứ hai của bấm đúp phải nhấn ngay, chưa kịp biết là đang nắm.
- Tất cả ngưỡng đo trên tay của một người.

## Thế tay

- **Dẫn con trỏ** (`POINTING`): ngón trỏ thẳng theo hướng bàn tay. Ngón hơi chúc, tới 55°, thì góc khớp phải đứng yên một thoáng (`STEADY`) mới tính: góc còn đổi là ngón đang duỗi về hay gập lại. Đang dẫn thì được cong hơn lúc mới vào thế (`stay`), hoặc chúc hẳn xuống miễn là vẫn thẳng (`lowered`), để đưa con trỏ xuống bằng riêng ngón. Bàn tay mở cũng có ngón trỏ thẳng nên cũng dẫn.
- **Chìa ngón cái** (`THUMB`): ngón cái thẳng, tách khỏi nắm tay, bốn ngón kia gập. Tay tựa thì ngón nghiêng 50 tới 82 độ, nên đừng bắt nó đứng thẳng.
- **Bung ba ngón** (`SPLAY`, `BURST_MS`): từ nắm nghỉ, ngón cái, trỏ và giữa bật thẳng ra, hai ngón kia vẫn gập. Tính từ thế nghỉ hoặc nắm lỏng (`gripped`: mọi ngón dưới `FIST.off`, không chạm gì): nhiều lần người dùng chỉ nắm hờ rồi bung. Chụm rồi bung thì không tính, vì cú chụm đã là bấm trái. Tư thế này không bao giờ là chữ V.
- **Chữ V** (`VICTORY`): trỏ và giữa thẳng, tách rõ, hai ngón kia gập, ngón cái gập lên ngón áp út. Hai ngón khép hờ là đang chỉ, nên phải tách rõ; ngón cái để ngoài là sắp bấm chuột phải, nên phải gập. Bỏ điều kiện ngón cái là ngắm lâu một chút thì mất cửa sổ đang dùng. Ngón giữa vừa bật lên từ thế gập (`isSprung`) là cố ý; hai ngón đã giơ sẵn mà ngón cái mới khép vào thì có lúc chỉ là tình cờ, nên engine `action` bắt giữ thêm. Số đo ở `decisions.md`.
- **Bốn ngón** (`FOUR`): bốn ngón dài thẳng hết, ngón cái gập vào lòng bàn tay (`tuck`). Ngón cái để ngoài là bàn tay mở bình thường, nên điều kiện ngón cái là thứ duy nhất giữ cho nó không tự ra lúc dẫn con trỏ.
- **Nghỉ** (`FIST`): nắm lại hoặc buông thõng thì mọi cú chạm bị bỏ. Đang giữ một cú chạm mà bàn tay thành nắm nghỉ thì buông (`isFistHeld`): nắm ngay sau cú chạm thì buông sớm, chụm vững rồi mới co thì là đang kéo bằng ngón cong nên chờ lâu hơn.

## Chạm ngón giữa

Ngón trỏ hay nằm sát đó, nên chuột phải và chụm cả ba rất giống nhau. Phân biệt bằng ngón trỏ: còn chĩa là chuột phải (`AIMED`), cong xuống theo là chụm cả ba, và chụm cả ba thì không làm gì.
Nhầm ở đây chỉ mở một menu, còn sót thì người ta phải bấm đi bấm lại, nên luật ngón giữa được nới hơn ngón trỏ. Ngón trỏ thì không: nhầm là kéo mất đồ.

## Tay đang làm việc khác

`presence.ts` chạy trước mọi thứ: tay chống cằm, gãi đầu thì `session.ts` đưa cho engine một khung hình không có tay, nên thứ đang giữ được nhả như lúc mất tay. Nó cần khung mặt (`head`) từ engine `vision`.

- Mặt mới thấy mà nằm đúng chỗ bàn tay thì không tin, vì model hay tưởng nắm tay gần camera là một khuôn mặt. Hệ quả: bật app lúc **đang** chống cằm thì chưa nhận ra, tới khi tay rời mặt một lần.
- Nằm nghiêng hay quay ngang thì có thể không thấy mặt: khi đó app cư xử như chưa có phần này.
- Người dùng điều khiển với tay ngay **trước** mặt, nên trong hình hai thứ chồng lên nhau. Phân biệt bằng cỡ bàn tay so với mặt (chống cằm 0,19–0,40, điều khiển từ 0,35), và khi hai cỡ chồng nhau thì bằng đầu ngón: ngang trán trở lên là đang điều khiển, ở má hay cằm là đang chống (`CHEEK`). Nới `NEAR_CAMERA` là chặn mất cú bấm; gãi đầu thì hai vùng lẫn nhau nên chỉ nhận ra khoảng một nửa.

## Cử chỉ riêng của người dùng

`shape.ts` đổi bàn tay thành dãy số không phụ thuộc chỗ đứng và cỡ tay, `signs.ts` so nó với mẫu và lo phần ghi mẫu. Việc của chuột luôn được ưu tiên: đang chạm, giơ chữ V hay bốn ngón, chìa ngón cái hay bung tay thì không xét.
Thao tác có sẵn mà người dùng đổi thế tay cũng chạy ở đây, xem `action.md`.
Lúc ghi mẫu app từ chối ba loại thế: tay vẫn làm hằng ngày (`everyday`), trùng một thao tác có sẵn (`builtin`), và thế có ngón cái tựa lên ngón trỏ hay ngón giữa (`isOnFinger`), vì lúc dùng nó thành chuột trái đang đè.
Thêm hay đổi một cử chỉ có sẵn thì thêm thế đó vào `POSES` trong `tooling/virtual-hand/everyday.mjs` rồi chạy lại nó, không thì người dùng ghi được một mẫu trùng với cử chỉ mới.
Đổi ngưỡng thì chạy `node tooling/research/signs/measure.mjs`.

## Chạm mà bị bỏ

`isAccidental` là các ngón ở cạnh nhau vì tay đang nắm, buông, nằm ngang hay lật cổ tay. Bị bỏ một lần thì phải mở ngón ra mới được tính lại. Đang chạm rồi thì bàn tay phải nằm hẳn mới bị bỏ (`LYING.stay`), vì số đo hay chập chờn một hai khung hình.
`isFolding` nhẹ hơn: hai ngón cùng cuộn vào lòng (`isCurling`) thì chưa nhấn vội, chờ xem nó có nắm hẳn không, và khe rộng ra lúc đó không tính là nhấc ngón. `isRushing` là cả bàn tay đang lao: hạ xuống thì bỏ, đi ngang hay lên thì chờ tay chậm lại rồi mới tính là kéo.

Webcam và model hay hụt khung hình, nên luật chạm nào cũng phải chịu được: đổi `touch.ts` xong thì chạy `node tooling/stress.mjs`, cột "nhầm" và "kéo nhầm" phải là 0.
`node tooling/analyze.mjs` nói từng cú bị bỏ vì lý do nào.

## Thêm hoặc đổi một cử chỉ

Khai báo trong `app/src/shared/gestures.ts`, rồi typecheck dẫn tới các chỗ còn lại. Sau đó thêm cảnh cho tay ảo, xem `action.md`.
