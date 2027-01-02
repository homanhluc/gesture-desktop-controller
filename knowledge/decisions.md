# Đã chọn gì, vì sao

Mục mới ghi lên đầu: đổi gì, vì sao, số trước và sau, khi nào xem lại. Số lấy từ `node tooling/score.mjs`, trừ khi ghi khác.

## 02/01/2027: mặc định là tiếng Anh, thay cho tiếng Việt

Người dùng yêu cầu. Ai đã có file cài đặt thì giữ ngôn ngữ đang dùng, nên `CONFIG_VERSION` không đổi. Ai chưa đổi cài đặt nào thì chưa có file, cập nhật xong sẽ thấy tiếng Anh.
E2e tìm nút theo `en.json`. Bài thử giao diện vẫn mở bằng tiếng Việt (`tooling/ui/stub.ts`), và các ca chụp ảnh thì chạy cả hai tiếng.

**Xem lại khi** cần tự chọn theo ngôn ngữ của máy.

## 02/01/2027: nắm lỏng rồi bung cũng mở chọn ứng dụng, và mở được cả khi menu của GNOME đang mở

Người dùng đánh dấu sai hai lần trong bản ghi 07-44-53, cả hai đều là bung tay mà không ra gì, nhưng do hai nguyên nhân khác nhau.

| Mốc | chuyện đã xảy ra | sửa |
|---|---|---|
| 00:24 | nắm lỏng nửa giây (ngón duỗi nhất 0,78–0,84) rồi bung, hụt hai lần liền. Chưa dưới 0,78 thì không thành thế nghỉ, mà bung chỉ tính từ thế nghỉ | nhận cả nắm lỏng: mọi ngón dưới 0,86 ít nhất 80 ms, không chạm gì (`gripped`) |
| 03:01 | 6 lần bung được nhận mà không mở được gì, xen giữa một lần hụt vì nắm lỏng. Trước đó họ bấm vào góc có menu cài đặt nhanh. Trong GNOME 46 ảo, menu đó đang mở thì Super vô tác dụng | mở thẳng Activities qua D-Bus, không gõ Super nữa |

- Trên 742 phút ghi thật: chọn ứng dụng 127 → 136, không mất lần nào, mọi việc khác y nguyên. Đã soi cả 9 lần thêm: lần nào cũng là nắm rồi bung, có chỗ 4 lần liền vì hụt.
- Mức nghỉ (`FIST.on`) giữ nguyên, vì thế nghỉ bỏ mọi cú chạm: nới nó thì cú bấm bằng ngón cong có thể mất theo. Chữ V cũng không dùng `gripped`, để khỏi ra sớm hơn.
- **Không gửi Esc để đóng menu trước**: lúc không có menu nào thì Esc thoát toàn màn hình hoặc huỷ hộp thoại.
- Chọn cửa sổ trong Activities xong thì menu cũ tự đóng, không mất cú bấm nào.
- Menu lúc 03:01 là suy ra từ chỗ bấm, vì bản ghi không có hình. Lỗi GNOME thì tái hiện được lần nào cũng thế: ca `appsMenu` của e2e Wayland.

**Xem lại khi** Activities tự mở lúc chỉ duỗi tay (bớt `FIST.off` cho riêng `gripped`), hoặc người dùng phiên X11 gặp đúng lỗi menu này.

## 02/01/2027: năm lỗi Codex tìm ra ở bản 1.6.0

Báo cáo: `tooling/results/review-v1.6.0.md`. Cả năm đều tái hiện được trước khi sửa, bằng `review-v1.6.0.mjs` và ca `unshared` của e2e Wayland.

| Lỗi | trước | nay |
|---|---|---|
| Wayland, chọn màn chưa chia sẻ | cú bấm rơi ở màn cũ | coi như tạm dừng, không gửi cú bấm nào |
| đang giữ ô đóng ứng dụng mà mất dấu tay | vẫn đóng, chậm nhất 132 ms sau khi mất | chỉ lấy ô ở khung hình thấy tay. Hụt một khung rồi thấy lại thì vẫn tính tiếp |
| vừa sang ô trống đã bấm | ra việc của ô trước, do `SEEN_MS` | sang ô trống là quên ô trước |
| đưa 0,1 lòng bàn tay trong 1,3 giây rồi bấm | bấm cách chỗ ngắm 14 px | dưới 1 px, vì so theo pixel đã làm tròn |
| hiệu chỉnh kiểu ngả tay, cỡ tay đổi 15% rồi mở vòng | ô sáng mà bấm không ăn | bấm được, hạ tay vẫn thôi |

- **Còn chịu**: đang ở ô có việc mà cú chụm kéo ngón sang ô trống bên cạnh thì cú bấm đó mất. Chọn sót thay vì nhầm.
- Báo cáo còn nhắc 5 lần chữ V phải giữ mới mở vòng và số đo con trỏ sau bấm. Đó là chuyện cân nhắc, chưa đổi gì.

**Xem lại khi** người dùng bỏ trống nhiều ô và thấy bấm hay hụt (`seen` trong `action/wheel.ts`).

## 02/01/2027: nhớ tầm tay theo tư thế, nằm hay ngồi thì tự đổi

Người dùng lúc nằm lúc ngồi, và phải bấm Hiệu chỉnh tầm tay mỗi lần đổi. Nay mỗi tư thế chỉ đo một lần: app nhớ tầm tay kèm chỗ của đầu, đầu về chỗ nào thì lấy lại tầm tay của chỗ đó.

- **Nhìn đầu, không nhìn tay.** Trong một lượt ngồi, chỗ tay, hướng tay và cỡ tay đổi liên tục (phiên 31/12 23-34: tay cao 0,35 tới 0,66 khung hình), còn đầu chủ yếu xê dịch 0,1–0,15. Bản ghi có hai chỗ đầu rõ rệt, cách nhau 0,6.
- **Không tự suy ra tầm tay từ hình bàn tay.** Tám lần hiệu chỉnh thật ra ngang 0,97–3,09 và dọc 0,42–1,80 lòng bàn tay, không đi theo cỡ hay hướng của tay.
- **Không tự co giãn theo quãng tay đang đi.** Tầm tay hẹp lại thì tay đi ít hơn, app lại tưởng phải hẹp nữa. Chưa thử, bỏ từ lúc nghĩ.

Giả định hai tư thế rồi phát lại 171 phút đã ghi, đếm số lần tự đổi:

| Hai chỗ đầu cách nhau | số lần đổi |
|---|---|
| 0,60 | 8, đều là lúc đầu dời hẳn |
| 0,30 | 16 |
| 0,22 | 14 |

- **Còn chịu**: bản ghi không có nhãn nằm hay ngồi, nên chưa biết hai tư thế của người dùng cách nhau bao xa. Dưới `SAME` thì lần đo sau thay lần trước, tức là như cũ. Dời camera thì phải đo lại.

**Xem lại khi** đã đo cả hai tư thế mà Cài đặt không ghi "Nhớ 2 tư thế" (giảm `SAME`), hoặc ngồi yên mà tốc độ con trỏ tự đổi (tăng `CLEARER`).

## 01/01/2027: chọn ô trong vòng tròn bớt sáng nhầm, bớt lấy nhầm

Người dùng thấy chọn trong vòng tròn chưa tốt. Trong bản ghi của họ, vòng mở 151 lần thì 43 lần bỏ giữa chừng; lần nào lấy được thì cũng mất chừng 3,2 giây và ô sáng đổi 4 lần. Ba lỗi, đều là đầu ngón đi mà người dùng không chỉ gì:

| Người dùng thấy | Vì sao | Nay |
|---|---|---|
| nét đầu sáng sai ô, hoặc không sáng gì | gập ngón giữa thì cả bàn tay trôi theo, mỗi lần dài ngắn một khác. Bản cũ khoá đúng 0,26 giây nên có lần tính nhầm đoạn trôi, có lần nuốt luôn nét chỉ | giữa vòng là chỗ tay **chậm nhất** trong nửa giây sau cú gập (`FOLD`) |
| vừa thả lỏng tay thì ô đối diện sáng | ngón đi xa nhất chừng 0,9 lòng bàn tay, mà từ 0,45 thì giữa vòng đã bị kéo theo | phần đã kéo được nhớ, buông về thì trả lại trước (`LEASH.back`) |
| bấm thì ra ô bên dưới | trong 0,14 giây trước lúc chạm, cú chụm kéo đầu ngón xuống 0,34 và sang phải 0,16 lòng bàn tay | lúc chạm mà ô mới sáng chưa tới 0,25 giây thì lấy ô sáng trước đó (`SEEN_MS`) |

`node tooling/research/cues/ring.mjs <bản cũ> app/src`. Hàng đầu dùng cú gập thật, các hàng sau là người mô phỏng, chỉ để so hai bản:

| | trước | nay |
|---|---|---|
| gập thật rồi một nét về từng ô: đúng / sai / không sáng | 70 / 7 / 24% | **93 / 6 / 0%** |
| lệch hướng như trong bản ghi: lấy nhầm | 5,1% | **0,0%** |
| đã quen: nét đầu trúng; lấy nhầm | 71%; 2,8% | **80%; 0,1%** |
| thả lỏng rồi mới bấm: p90 thời gian; lấy nhầm | 3,7 giây; 14,6% | **2,7 giây; 0,1%** |
| bấm không cần nhìn: nét đầu trúng; lấy nhầm; không lấy được | 82%; 9,3%; 9% | 91%; 8,0%; 1% |
| sửa hướng xong bấm luôn, không nhìn lại: lấy nhầm | **10,3%** | 12,8% |

- 77 cú bấm thật: 69 cú vẫn lấy ô cũ. 7 cú từng đổi ô 68–206 ms trước lúc chạm nay lấy ô đã sáng trước đó; 6 trong 7 cú là đổi xuống ô dưới, đúng chiều cú chụm kéo. Cú còn lại thì bản cũ phát lại cũng ra khác.
- 69 lần mở gần nhất, `wheel.mjs`: ô sáng đổi 591 → 529 lần, nháy 106 → 86. `score.mjs` không mất hay thêm việc nào, `stress.mjs` nhầm 0, kéo nhầm 0.
- Lấy ô xong, con trỏ không trôi hơn trước: 49 lần lấy thật, một giây sau nó cách chỗ cũ p50 0 px ở cả hai bản, p90 355 → 294 px. Một lần chênh 263 px đã xem từng khung hình: tay đưa đi thật, bản mới theo ngay còn bản cũ chờ thêm một nhịp.
- **Cái giá**: đã đưa tay quá đà thì phải quay lại xa thêm tới 0,45 lòng bàn tay mới sang được ô đối diện, và hàng cuối của bảng.
- Người lệch hướng nhiều như trong bản ghi thì **không nhanh hơn**, vẫn 1,55 giây: thời gian nằm ở chỗ nhìn rồi sửa, luật nào cũng vậy.

Đã thử rồi bỏ:

- **Dây ngắn hơn** (0,22–0,35) hoặc không dây: không nhanh hơn, mà không nhớ phần đã kéo thì lấy nhầm tới 16%.
- **Đứng yên khi ngón đi ngược về giữa**: hợp với người mô phỏng, nhưng trên tay thật, mốc 30° chặn được 41/77 lần lỡ thì cũng chặn oan 40/83 lần cố ý đổi ô.
- **Chờ tay chậm hẳn mới tính**: nuốt những nét đưa nhanh. **Lấy lại giữa vòng ở mỗi vòng mở tiếp**: ô sáng đầu tiên đúng 29% còn 14–24%.
- **Xoay các hướng, nhân chiều dọc, lấy hướng ngón trong không gian** thay cho chỗ đầu ngón: nét đầu đúng 34% so với 42%.
- **`SEEN_MS` 0,2 giây** thì người thả lỏng còn nhầm 7,2%; **0,3 giây** thì người sửa xong bấm luôn nhầm 19%. **Lấy ô lúc khe ngón bắt đầu hẹp**: cách đo xê dịch một chút là số cú bị đổi ô đi từ 2 tới 12.

Sáu ô, hai tầng vẫn trong mức chọn bằng hướng mà ít sai: với bút và chuột, tới 8 hướng và 2 tầng thì sai dưới 10% ([Kurtenbach, Buxton](https://research.autodesk.com/app/uploads/2023/03/the-limits-of-expert.pdf_recyw5wL6ekPqcE4Q.pdf)). Chọn bằng tay không trong một vòng hiện trên màn mất chừng 2,1 giây ([Kulshreshth, LaViola](https://www.eecs.ucf.edu/~jjl/pubs/chi2014_Arun.pdf), CHI 2014).
Chỉ lấy hướng, bỏ qua đoạn tay trôi, là cách của [rAir Flow Menus](https://ivlab.cs.umn.edu/static/data/pubs/downloads/Rado-2009-rAir-Flow-Menus-Poster.pdf). Đọc phần liên quan của cả ba.

**Xem lại khi** quay lại mà ô không chịu đổi (giảm `LEASH.back`), hoặc đã sang ô mới mà bấm vẫn ra ô cũ (giảm `SEEN_MS`). Chưa ai dùng thử luật này bằng tay thật. Có bản ghi mới thì chạy lại `ring.mjs` với bản đã dùng lúc ghi đứng đầu.

## 01/01/2027: tự động focus nhận ra nút mà con trỏ đang đứng trên

Người dùng thấy focus không thông minh, và đã tắt nó. Bản cũ chỉ giúp khi con trỏ còn ở **ngoài** nút: vào trong là nó coi như đã trúng và tắt viền, nên ngắm đúng giữa nút thì chỉ 3–4% số lần có viền.
Nay `objects.ts` tách vùng quanh con trỏ thành từng vật (nút, hình nhỏ, cụm chữ cùng màu), rồi `magnet.ts` chọn vật đang đứng trên trước, không có mới tới vật gần nhất.

20 trang web thật, `tooling/research/magnet/aim.mjs`. Ngưỡng chọn trên 10 trang, 10 trang kia chỉ chấm một lần ở cuối:

| 10 trang chỉ để chấm | không focus | trước | nay |
|---|---|---|---|
| tay lệch 8 px: trúng / nhầm nút khác | 90,6 / 2,8% | 92,8 / 3,5% | **93,4** / 3,6% |
| lệch 14 px | 67,8 / 9,2% | 75,2 / 10,2% | **77,2** / 10,8% |
| lệch 20 px | 51,8 / 15,5% | 59,9 / 17,3% | **62,0** / 18,7% |
| đứng giữa nút thì có viền | – | 3,8% | **76,8%** |
| chỗ không bấm được mà có viền | – | **7,6%** | 15,6% |

10 trang dùng để chọn ngưỡng thì hơn rõ hơn: lệch 14 px là 58,5 → 68,2 → 73,2%.
Trên nhịp tay thật lúc bấm nhanh, với lưới nút giả (`timing.mjs`): vào nút rồi viền hiện sau 0,10 giây, p90 0,18; lúc bấm có viền 60%, trước là 18%. Một lần nhìn tốn 1,5–1,7 ms, trước là 1,2.

- `STEADY.switchMs` 90 ms, `AIMING` coi tay chậm dưới 0,7 lòng bàn tay mỗi giây là đang ngắm.
- Đã ở trong vật thì cú bấm giữ nguyên chỗ: đặt con trỏ giữa hai chữ cái vẫn được.
- **Cái giá**: viền hiện nhiều gấp đôi ở chữ không bấm được, và tay lệch nhiều thì nhầm thêm 1–2 điểm phần trăm. Vì vậy vẫn mặc định tắt.
- **Còn chịu**: link nằm trong câu, chữ xám sát nhau (Hacker News), nút rộng hơn `LARGEST.button`.

Đã thử rồi bỏ:

- **Học từ hình xem cái gì bấm được** (màu, cỡ, khung): đoán đúng cỡ tung đồng xu, AUC 0,41–0,48. Vì vậy cũng không cần đọc hình màu.
- **Loang màu từ chỗ con trỏ, tính xác suất theo cỡ nút, coi chiều ngang khác chiều dọc, bỏ qua vật to, với xa 32 px, nhìn rộng gấp đôi**: không hơn, hoặc nhầm nhiều hơn phần trúng thêm.

Ý chọn vật gần nhất là của [Bubble Cursor](https://www.dgp.toronto.edu/papers/tgrossman_CHI2005.pdf) (CHI 2005). [Dixon và cộng sự](https://faculty.washington.edu/wobbrock/pubs/chi-12.05.pdf) (CHI 2012) cũng tìm nút từ điểm ảnh cho mọi ứng dụng, và phải nhờ người dùng chỉ lại những chỗ nhận sai.

**Xem lại khi** viền bám chữ không bấm được làm rối mắt (siết `SOLID`, `TEXT` trong `objects.ts`), hoặc bấm rơi sang nút bên cạnh (tăng `CLEAR.times`). Người dùng chưa thử lại bản này.

## 01/01/2027: ô Hoàn tác của vòng chọn nhanh thành Esc

Người dùng yêu cầu. Hoàn tác vẫn nằm trong chế độ Soạn thảo. `CONFIG_VERSION` lên 9: ai còn vòng mặc định cũ thì được đổi theo, ai đã sửa dù một ô thì giữ nguyên.

## 01/01/2027: bật chữ V là vòng chọn nhanh mở ngay

Người dùng than mở vòng chọn nhanh lâu quá. Phiên 01-01 11-25-03 họ giơ chữ V ba lần mới mở được: giữ 0,4 giây rồi bỏ, 1,1 giây rồi bỏ, lần ba mới đủ 1,2 giây. Từ khi có vòng này đã có 6 lần cố ý mà hụt như vậy.

Chữ V tình cờ khác chữ V cố ý ở **cách nó hiện ra** chứ không ở chỗ giữ được bao lâu. Người dùng muốn giơ chữ V thì ngón giữa đang gập bật lên. Còn lần tình cờ thì hai ngón đã giơ sẵn từ lâu, chỉ có ngón cái trôi vào.

| 466 phút ghi thật, 74 chữ V | cố ý | tình cờ hoặc không rõ | tình cờ, yên lâu nhất |
|---|---|---|---|
| ngón giữa còn gập trong 0,5 giây trước đó | 52 | 0 | – |
| hai ngón đã giơ sẵn | phần còn lại | 5 | 0,54 giây, một lần không rõ 0,6 |

Nên `WHEEL_HOLD` nay là 0 khi vừa bật lên, 0,7 giây khi giơ sẵn. Trên 343 phút gần đây, `wheel.mjs`:

| | trước | nay |
|---|---|---|
| từ lúc đủ hình chữ V tới lúc vòng mở, giữa | 1,31 giây | **0,13 giây** |
| số lần mở được | 28 | 34, sáu lần thêm đều là cố ý |
| bốn ngón mở vòng chế độ | 63 | 63 |
| ô tự sáng trong 0,6 giây đầu | 3/28 | 4/34, vẫn phải bấm mới lấy |

- Hình của vòng cũng hiện xong sau 0,31 giây, trước là 0,66: `SWEEP_MS`, `fly`, `spin`.
- Chỉ áp dụng cho việc mở một vòng. Chữ V gán việc khác thì từ thế đang chỉ vẫn phải giữ 1 giây, vì việc ra ngay là không kịp thôi.
- Vừa bấm xong chưa đầy nửa giây mà bật chữ V thì vẫn tính là giơ sẵn: lúc đó ngón còn đang mở ra.
- Bản đầu xét dấu hiệu này ở mọi khung hình, nên vòng mở đúng lúc người dùng gập ngón giữa để **bỏ** chữ V (12-31 19-05-02, giây 48,8). Nay xét một lần, lúc chữ V vừa hiện ra.

**Xem lại khi** vòng bật lên lúc đang dẫn con trỏ hay lúc sắp bấm chuột phải: xem ngón giữa vừa bật lên vì sao, rồi đặt `WHEEL_HOLD.sprung` chừng 200. Đo lại: `node tooling/research/cues/victory.mjs` và `wheel.mjs`.

## 01/01/2027: hỏi góc khớp trong không gian để con trỏ bớt chờ

Người dùng nhắc rằng tay họ cử động trong không gian ba chiều và muốn thử toán ba chiều để di chuột tốt hơn. Làm tiếp từ [index-pointing-review.md](index-pointing-review.md), ở đó có phần giải thích và các bài nghiên cứu.

Đưa hay xoay cả bàn tay không làm đổi góc khớp và khoảng cách giữa hai đầu ngón đo trong không gian; chỉ ngón cử động mới đổi. Trên hình thì cả hai đều làm đổi, nên trước đây tay đang trỏ cũng bị tưởng là đang bấm hay đang duỗi.

| Đổi | Trước | Nay |
|---|---|---|
| `REACHING`, nghi bấm phải | khe cái–giữa trên hình đổi 0,13 lòng bàn tay là con trỏ đứng hẳn | phải đổi cả trên hình lẫn trong không gian (`middleGap`), và chỉ ghìm phần của ngón, phần của bàn tay vẫn đi |
| Nghỉ xong rồi trỏ lại | đứng trong vòng 0,2 lòng bàn tay, co dần về 0 sau 0,6 giây, và quãng đi trong lúc đó mất luôn | chỉ đứng trong lúc khớp còn mở (`EXTENDING`). Trong 0,7 giây sau một cú bấm (`AFTER_ACT_MS`) thì giữ luật cũ |
| `POINTING`, ngón chúc 45–55° | không coi là đang chỉ | coi là đang chỉ khi góc đứng yên 0,1 giây (`STEADY`), không đang chạm và đã nhả được nửa giây |
| Bấm mạnh, bàn tay bật ngược chiều ngón | con trỏ vọt theo bàn tay | phần của bàn tay chỉ hiện tới mức đầu ngón cũng đi về hướng đó |

Mọi phiên từ 30/12 18-55, `waits.mjs` và `finger.mjs`:

| | trước | nay |
|---|---|---|
| vừa nghỉ xong, ngón đã đi mà con trỏ chờ từ 0,1 giây | 228/668 lượt | **97/686** |
| vừa bấm xong, cũng vậy | 105/316 | 85/314 |
| ngón hơi chúc, tay đưa đi mà chuột không nhận | 185 lượt, 87 giây | **101 lượt, 33 giây** |
| đang trỏ, con trỏ nợ tay, trung bình / p95, px | 22,3 / 128 | 19,5 / 106 |
| đang trỏ mà khựng | 252 lần, 43 giây | **175 lần, 26 giây** |
| bước nhảy sau khi khựng, p50, px | 96 | 79 |
| bấm trái lệch chỗ ngắm, p90 / p95, px | 13 / 33 | 14 / 34 |
| bấm xong tay về thế cũ mà trôi, p90 / p95, px | 33 / 90 | 33 / 90 |
| con trỏ nhích trước khi bấm, p95, trái / phải, px | 91 / 43 | 96 / 50 |

`score.mjs`: mọi nhãn và mọi việc lúc dùng thật giữ nguyên, 0 cú mất, 0 cú thêm. `stress.mjs`: nhầm 0, kéo nhầm 0, sót vẫn 14. `compare.mjs`: nhanh hơn 0,6–1,6% ở bốn kiểu tay, mới một kiểu có khoảng tin không chạm 0. Ở 15 khung hình mỗi giây, lượt chờ sau khi nghỉ 175/750 → 126/789.

- **Cái giá**: nghỉ xong duỗi ngón ra rồi để yên thì con trỏ chạy p50 / p90 12 / 84 px, trước là 10 / 45 (29 lần trong cả bản ghi). Hàng “nghỉ xong chỉ tiếp, con trỏ tự chạy” của `finger.mjs` cũng tăng ở giữa, 45 → 76 px, nhưng nó gồm cả lúc ngón cố ý trỏ.
- **Bốn hàng của `score.mjs` báo TỆ HƠN**: trôi sau khi nhả p95 58 → 66 px, tự đi khi tay trở lại p50 8 → 15, tụt khi vừa di vừa bấm 2 → 6, bấm lệch p95 79 → 82. Hai hàng đầu lấy lòng bàn tay làm mốc nên đi theo ngón sớm hơn là bị trừ điểm; ngón để yên sau khi bấm thì con trỏ trôi như cũ, p50 / p90 là 13 / 47 px. Đây là lý do đọc thêm `finger.mjs` và `waits.mjs`.
- Ngón chúc 45–55° là trỏ thật chứ không phải co ngón nhấc tay về: đi ngược cả đoạn trước lẫn đoạn sau chỉ 11% số lượt, lúc trỏ thường là 18%. Nhận thêm nó cũng không bật con trỏ oan lúc tay làm việc khác: 87% nằm trong vòng 3 giây quanh một cú chạm, trỏ thường là 84%. Hai số này đo bằng script tạm.
- Sửa luôn bộ chấm: hàng “cách chỗ tay trong lúc đi” ra NaN khi con trỏ đứng im suốt một cú, làm số giữa thành số rác (59 thay vì 78 px). Số cũ của hàng đó trong tài liệu này không dùng được.

Đã thử rồi bỏ:

- **Nới thẳng góc vào thế lên 55°**, không đòi góc đứng yên: bấm xong trôi p90 / p95 33 / 90 → 62 / 172 px.
- **Thả sớm cả sau cú bấm** khi góc đứng yên 100–200 ms: ngón gần như để yên mà con trỏ vẫn trôi thêm, p90 9 → 15–20 px.
- **Chỉ xét khe trong không gian** cho `REACHING`: 6 trong 106 cú bấm phải rơi xa thêm quá 10 px.
- **Dẫn con trỏ bằng chiều sâu**: lúc tay yên nó rung gấp đôi hai chiều kia và chỉ báo 40–50% quãng đi thật. **Dẫn bằng tia** kéo dài từ ngón: không bớt nhiễu, và có nghiên cứu đo sai 22,5% so với 3,5%.
- **Trung bình có trọng số nhiều điểm của ngón** thay cho đầu ngón: bớt 1–11% nhiễu; bộ trọng số ít bị cú bấm kéo nhất thì nhiễu gấp 3,3 lần.
- **Kalman và trung bình trượt** thay One Euro: `filters.mjs`. Không bản nào vừa ít rung vừa ít trễ bằng.
- **Đường cong độ nhạy khác**, cùng hai đầu với đường đang dùng: smoothstep nhanh hơn 1–3,5% mà trước khi bấm nhích p95 91 → 116 px; đường thẳng, sigmoid, từng đoạn được ít hơn mà cũng nhích thêm 11–21 px; mũ 2 thì yên hơn nhưng chậm hơn 0,5–1,9%.
- **Luật nghi bấm học từ dữ liệu**, có cả số đo ba chiều: nợ bớt 2–9% trên nửa dữ liệu này nhưng không giữ được ở nửa kia. Mới có 35 cú bấm phải để học.

**Xem lại khi** con trỏ nhích lúc vừa giơ ngón lên (giảm `EXTENDING.bend`), con trỏ tự đi trong lúc tay để hờ mà ngón trỏ vẫn thẳng (giảm `STEADY.degrees` hoặc tăng `STEADY.ms`), hoặc khi có bản ghi 60 khung hình mỗi giây hay tay của người khác. Đo lại: `node tooling/research/feel/waits.mjs <mốc/app/src> app/src`.

Người dùng đã chạy bản này hai lần, 5 phút rưỡi (11-25-03 và 11-54-46), chưa báo lỗi gì về trỏ. Cùng hai lần đó, bản cũ và bản nay: vừa nghỉ xong mà phải chờ 13/33 → 5/20 lượt, con trỏ nợ tay trung bình 26 → 18 px. Ít quá để kết luận.

## 01/01/2027: kính lúp và tự động focus trên Windows, macOS, và focus trên X11

Người dùng muốn có ở đó dù chưa ai thử bằng tay. Vì vậy cả hai mặc định tắt và ghi beta; `lens` là null khi người dùng chưa chọn (`isLensOn`).

| | Windows | macOS | Đã kiểm thật |
|---|---|---|---|
| Kính lúp | Magnification API | phím tắt ⌥⌘8 | Windows của GitHub: mở 2,5 lần, đóng, mở lại, app bị giết thì về 1 |
| Nhìn màn hình | `desktopCapturer` | `desktopCapturer` | nút 24 px tìm trúng từng px trên Windows, macOS, X11; thêm e2e `focus` trên X11 |

Đã bỏ: `MagSetInputTransform` (cần quyền UIAccess, chỉ cho bút và cảm ứng); ctrl và cuộn giả trên macOS (không mở được thu phóng); `CGWindowListCreateImage` (Apple đã bỏ);
giữ luồng hình liên tục (chụp không nghỉ tốn 74% một nhân với ba màn).

Chưa biết: bấm lúc đang phóng trên Windows có đúng chỗ không, ⌥⌘8 gửi bằng CGEvent có được macOS nhận không, màn Retina và scale khác 100%. Xem lại khi có người dùng máy đó báo về.

## 01/01/2027: kính lúp và tự động focus trên GNOME

Người dùng yêu cầu cả hai, có chỗ bật tắt. Kính lúp mặc định bật, tự động focus mặc định tắt.

**Cử chỉ mở kính lúp** đổi ba lần trong ngày, đo trên 73 cú chuột phải thật, 76 phút thấy tay:

| Cách mở | Chuột phải bị mất | Vì sao bỏ |
|---|---|---|
| chụm ba đầu ngón 0,3 giây | 0 | tự mở 1,8 lần mỗi giờ; người dùng muốn dùng ngón giữa |
| giữ ngón giữa 0,3 giây | 11 | người dùng báo "chuột phải hay bị hiểu lầm là zoom" |
| **giữ ngón giữa quá `TAP_MS` (0,8 giây)** | **0** | đang dùng. Giữ lâu cỡ đó trước nay vốn không ra việc gì, và 24/27 lần mở của mốc 0,3 giây vẫn còn |

Giữ 0,5 hay 0,6 giây vẫn mất 5 cú. Chưa biết kính tự mở bao nhiêu lần ngoài ý muốn: bản ghi mới có lẫn lúc người dùng cố ý thử.

**Tự động focus**, năm trang mẫu, đo bằng script cũ (nay là `tooling/research/magnet/aim.mjs local`, và bản này đã được thay, xem mục ở trên):

| Tay lệch so với giữa nút | Trúng, trước → sau | Nhầm nút khác, trước → sau |
|---|---|---|
| 8 px | 69,5 → 85,8% | 3,7 → 3,7% |
| 14 px | 43,1 → 59,4% | 11,6 → 13,9% |
| 20 px | 28,8 → 42,7% | 18,6 → 24,4% |

Nhầm tăng khi tay lệch nhiều, nên mặc định tắt. Người dùng thấy viền "rung lắc": viền đổi theo từng khung hình, tự ăn mép vật, và luồng hình chết mỗi 5 giây.
Sau `stepAim`, ngón run 3 px thì viền đổi 0,24 lần mỗi giây, trước là 4,09.

Đã bỏ: AT-SPI (Chrome và IDE chỉ cho thấy một phần tử, Wayland giấu vị trí cửa sổ, và nó làm sập GNOME Shell); kiểu ống kính của GNOME (to bằng nửa desktop).

**Xem lại khi** người dùng thấy 0,8 giây là lâu, hoặc có bản ghi dùng thật vài giờ để đếm số lần kính tự mở.

## 01/01/2027: con trỏ ngắm chắc hơn, bớt khựng

Codex đo và đề xuất ba bước ([index-pointing.md](index-pointing.md)). Cả ba lỗi họ thấy đều có thật, đo lại ra cùng số. Đã lấy bước 1 và 3, đổi đường cong của bước 2, và thêm một luật cho thứ bản của họ còn để lại nhiều nhất là khựng.

| Đổi | Trước | Nay |
|---|---|---|
| `PRECISION`: đưa chậm thì con trỏ đi mấy phần | 0,12 + 0,88 × tốc độ | 0,08 + 0,92 × tốc độ^1,5. Codex dùng mũ 2 và chạm mức đủ sớm hơn |
| `PACE_SMOOTHING_S` | 0,12 giây cả hai chiều | 0,06 khi nhanh lên, 0,03 khi chậm lại: dừng tay là hết trôi |
| `LOWERING` | nghi bấm từ 0,05 lòng bàn tay | 0,07 khi ngón còn thẳng, còn xa ngón cái và khớp giữa đi theo |
| `hasSkipped` | bỏ một khung hình hỏng rồi đi bù ngay | chờ thêm một khung hình, hết cú văng 557 px |
| `TRAVELLING_SPEED`, không có trong bản của Codex | nghi bấm là đứng hẳn | bàn tay đang đi nhanh thì phần của bàn tay vẫn hiện, chỉ phần của ngón là chờ |

Hai phiên người dùng chê, phát lại từ sau lúc hiệu chỉnh:

| | trước | Codex | nay |
|---|---|---|---|
| ngắm yên mà con trỏ xê dịch, p50 / p95, px | 13,8 / 62 | 6,1 / 35 | 7,1 / 38 |
| vừa dừng tay mà còn trôi, p50 / p90, px | 51 / 246 | 27 / 287 | 30 / 229 |
| đang trỏ mà khựng | 19 lần, 2,4 giây | 16 lần, 2,1 giây | **8 lần, 1,1 giây** |
| bước nhảy sau khi khựng, p50, px | 162 | 184 | **87** |
| bấm trái lệch chỗ ngắm, p50 / p90 / p95, px | 1,4 / 43 / 109 | 0,6 / 24 / 77 | 0,7 / 26 / 74 |
| mô phỏng với tầm tay hiện tại, đích 24 / 40 / 80 px, giây | 3,18 / 2,23 / 1,54 | 2,56 / 2,03 / 1,58 | 2,55 / 1,94 / 1,54 |
| đích phải với tay | 43% | 53% | 46% |

`compare.mjs`, tầm tay cũ: đích 24 px nhanh hơn 3–5% ở cả bốn kiểu tay, khoảng tin không chạm 0. Tính mọi cỡ đích thì hơn 0,5–1,4%, chưa chắc.
`score.mjs` so với trước: mọi nhãn và mọi việc lúc dùng thật giữ nguyên, 0 cú mất, 0 cú thêm. `stress.mjs`: nhầm 0, kéo nhầm 0, sót vẫn 14.

- **Cái giá**: bấm lúc tay còn đang đi thì con trỏ tụt xa hơn một chút trước khi bấm, p95 295 → 332 px. Cú bấm vẫn rơi đúng chỗ ngắm. Đó là do `TRAVELLING_SPEED`; nâng lên 2 thì tụt còn 324 px nhưng khựng lại thành 12 lần, bỏ hẳn thì 288 px và 16 lần.
- Đưa tay chậm thì con trỏ đi ít hơn trước, nên lia rất chậm qua cả màn sẽ thấy ì hơn.
- Đã thử rồi bỏ: lia nhanh thì cho đi nhanh hơn tay 1,15–1,3 lần (không tới sớm hơn, thêm cú nhảy quá 300 px); chỉ giữ lại phần ngón đi về phía ngón cái (khựng còn 3 lần, nhưng con trỏ nhích 93–201 px trước khi bấm); đường cong mũ 2 (63–77% đích phải với tay).
- Bảng trên đếm khựng bằng script tạm của Codex. Bộ đếm để lại trong `finger.mjs` tính rộng hơn, cả ba phiên: 62 lần, 10,5 giây → 40 lần, 7,0 giây; bước nhảy sau đó 198 → 140 px.
- Một người, hai phiên. Số mô phỏng chỉ để so các bản.

**Xem lại khi** người dùng nói con trỏ ì (giảm `PRECISION.curve`), hay tụt lúc bấm vội (tăng `TRAVELLING_SPEED`). Đo lại: `node tooling/research/feel/finger.mjs <mốc/app/src> app/src --since 2026-12-31T23-34`.

## 01/01/2027: chỉ cú bấm mới lấy một ô, ngón trỏ thành cần gạt

Người dùng thấy chọn trong vòng bị rung nhiều, và khép tay hay hất ra ngoài để lấy thì khó đoán. Nay chỉ cú bấm mới lấy. Nắm tay là thôi, như mọi lúc khác: hết chỗ ngoại lệ duy nhất mà nắm tay sinh ra thao tác.

Rung là vì ô sáng tính từ một con trỏ ảo đi nhanh chậm theo tốc độ tay, nên cùng một chỗ của ngón lúc thì ra ô này, lúc thì ra ô khác. Nay hướng tính thẳng từ đầu ngón lệch khỏi giữa bao xa (`pointer/stick.ts`).
Phát lại các lần mở vòng thật từ 23-34-27 bằng `node tooling/research/cues/wheel.mjs 2026-12-31T23`:

| | trước | nay |
|---|---|---|
| số lần ô sáng đổi | 444 | 153 |
| trong đó nháy, đổi lại trong 200 ms | 169 | **8** |

- Chạm hờ trong vòng cũng tính (`EASY`): cứu 6 trong 29 cú chụm trước đó không ăn. Ngoài vòng thì không nới, vì ở đó bấm nhầm là bấm thật.
- Nắm tay phải 0,8 giây mới là thôi, vì từ bốn ngón gập về một ngón thì cả bàn tay co lại một thoáng, chừng 0,3 giây.
- Lấy xong thì con trỏ chờ ngón buông về giữa rồi mới theo (`HOMING`). Không có nó thì mỗi lần lấy một ô là con trỏ bị kéo đi 195–515 px trong bài thử, và tới 564 px trên tay thật; nay dưới 40 px. Ngón đi tiếp ra xa thì con trỏ theo ngay, không chờ.
- Bỏ hẳn: hất ra ngoài để lấy, khép tay để lấy, `LEASH`, `STICKY`, `RESTED`.

**Xem lại khi** chỉ một ô mà bấm ra ô khác, hoặc bấm trong vòng mà không ăn.

## 01/01/2027: giơ bốn ngón mở vòng chế độ

Người dùng muốn một vòng nữa để đổi chế độ, chọn xong thì hiện vòng việc của chế độ đó, rồi app về lại bình thường. Nay giơ bốn ngón là mở ngay.

- **Không phải giữ**, vì mở nhầm chỉ cần hạ tay. Trên bản ghi thật, từ khi con trỏ theo một ngón (30/12 18-55) nó chưa tự mở lần nào. Trước đó, lúc còn dẫn bằng hai ngón, nó sẽ mở nhầm bốn lần, có lần thế đó kéo tới 1,9 giây, nên bắt giữ một thoáng cũng không tránh được. Gán cho nó việc khác thì phải giữ 1 giây, để đóng ứng dụng thì 2 giây.
- Phân biệt với bàn tay mở bằng ngón cái: bàn tay mở thì ngón cái nằm ngoài (`tuck` p50 −0,51), gập vào thì từ 0,28. Lấy mốc 0,25 để vào và 0,12 để giữ.
- Sáu chế độ, mỗi chế độ sáu ô đổi được. Việc có chiều thì nằm đúng chiều: tới bên phải, lui bên trái, to lên ở trên, nhỏ đi ở dưới. Chế độ không còn ô nào dùng được thì không hiện, như tua nhạc trên macOS.
- Chưa làm: đổi tên chế độ, thêm chế độ.

**Xem lại khi** vòng tự bật lúc mở bàn tay: tăng `FOUR.start.tuck`. Các lần cố ý có `tuck` giữa chừng từ 0,30, đa số từ 0,46; bốn lần nhầm là 0,15–0,40.

## 01/01/2027: vòng và dấu cạnh con trỏ nhìn xuyên được

Người dùng sợ chúng che mất nội dung. Nền mực nay trong 0,7, đĩa giữa vòng 0,58, chữ và hình vẫn đặc và có quầng mực.

| Mực | tên việc so với nền | chữ của trang bên dưới |
|---|---|---|
| đặc | – | không thấy |
| 0,78 | – | 2,0:1 |
| **0,7** | 5,9:1 | 2,65:1 |
| 0,6 | 4,2:1 | – |

Đo trên trang trắng. Tên việc phải đọc được từ xa nên không xuống 0,6.

## 01/01/2027: nắm tay nghỉ thì thôi giữ chuột, một khung hình lệch không làm mất cú bấm

Codex xem lại ba bản ghi và chỉ ra bốn lỗi. Sửa trong `gesture/touch.ts`:

| Lỗi | Nay |
|---|---|
| bấm xong nắm tay lại, chuột trái bị giữ 7,4 giây trong nắm tay, con trỏ đi 1.806 px | nắm trong 0,7 giây sau cú chạm thì buông sau 0,15 giây; chụm vững rồi mới co thì 1,2 giây (`FIST_HELD`). Cả 10 lần kẹt đã biết trong 981 lần giữ đều hết, không cắt cú kéo thật nào: cú kéo ngón cong lâu nhất là 0,92 giây |
| cú bấm mất vì đúng một khung hình thấy bàn tay hơi nằm | đang chạm thì phải nằm hẳn mới bỏ (`LYING.stay` 1,2) |
| co tay lại mà ra chuột phải | hai ngón cùng cuộn vào lòng thì không phải nhấc ngón (`CURLING`) |
| bung ba ngón ngay sau cú bấm thì hụt | **không đổi**: luật nào bắt được 8 trong 11 lần đó cũng làm chậm 82 trong 1.230 cú bấm thường |

Điểm của nhãn và tay ảo giữ nguyên.

**Xem lại khi** kéo mà bị buông giữa chừng lúc ngón cong (tăng `FIST_HELD.lateMs`).

## 01/01/2027: app tốn bao nhiêu máy, so với v1.2.0

Codex chê là chưa đo CPU, RAM. Đo bằng `tooling/rigs/wayland.sh node tooling/research/rust/app-cost.mjs all`, máy 12 luồng, CPU tính theo phần trăm của một nhân:

| Trạng thái | RAM (MB) | CPU % | hình/giây | trễ p50 / p95 (ms) |
|---|---|---|---|---|
| nghỉ, chưa bật camera | 239 → 241 | 0 → 0 | – | – |
| đang nhận tay | 861 → 886 | 44 → 43 | 29,9 → 29,9 | 19/23 → 20/23 |
| cửa sổ app mở to | 1090 → 1143 | 74 → 84 | 30 → 29,9 | 20/24 → 19/23 |
| thu nhỏ | 1041 → 1088 | 37 → 39 | 30 → 30,1 | 20/24 → 20/23 |
| tạm dừng | 1046 → 1092 | 31 → 30 | 29,9 → 30 | 20/24 → 21/25 |
| vắng tay | 635 → 659 | 18 → 18 | 12,2 | 19/21 |

- Phần thêm là cửa sổ của vòng chọn nhanh: 28 MB, 0% CPU lúc ẩn. Giữ sẵn chứ không tạo lúc cần, để giơ chữ V là hiện ngay.
- Chỉ so được theo cột, không so RAM giữa các hàng: phần nhìn tay lên từ 500 tới 690 MB trong 45 giây đầu, ở cả hai bản. Chạy năm phút liền thì nó đứng yên ở 715 MB từ phút thứ ba, cả app khoảng 1,14 GB.
- Tạm dừng vẫn dò tay đủ nhịp, nên vẫn tốn 30%. Hạ được, vì lúc đó chỉ cần chờ người dùng bật lại, nhưng chưa làm.

**Xem lại khi** thêm một cửa sổ, một model, hoặc có người than nóng máy.

## 01/01/2027: chuột phải nhận được cả khi ngón trỏ nằm ngay cạnh

Codex chê chuột phải yếu nhất. Bản ghi 04-27-16, giây 396–400: người dùng bấm phải sáu lần trong bốn giây mà không lần nào ăn. Có ba lý do, mỗi lý do một luật trong `touch.ts`:

| Vì sao sót | Nay |
|---|---|
| ngón trỏ cách ngón cái có 0,22–0,33 nên bị coi là chụm cả ba, mà chụm cả ba thì không làm gì | ngón trỏ còn chĩa, cong trung bình dưới 60°, thì là chuột phải (`AIMED`). Chụm cả ba thật thì nó cong từ 67° (39 cú đã soi), còn chuột phải mà ngón trỏ ở gần thì đa số 46–61° |
| ngón giữa dừng ở khe 0,23–0,27, chưa tới `ON.gap` | chạm khẽ như ngón trỏ: khép rõ rồi khựng lại (`SOFT[1]`) |
| ngón trỏ thẳng hẳn che mất ngón giữa, model tưởng ngón giữa đang co | lúc đó chịu cho ngón giữa co tới 0,75 (`HIDDEN_MIDDLE`) |

| | trước | nay |
|---|---|---|
| cú sót trong `stress.mjs`, 104 nghìn biến thể | 1.039 | **14** |
| ra nhầm việc, kéo nhầm trong `stress.mjs` | 0 | 0 |
| chuột phải lúc dùng thật | 155 | 168, không mất cú nào |
| đề ngón giữa | 18 / 29 | 20 / 29 |
| đề ngón trỏ | 39 / 49 | 38 / 49 |
| chụm ba đã soi | 39 / 40 | 39 / 40 |

- 13 cú thêm lúc dùng thật thì 12 cú nằm trong một chuỗi bấm phải liền nhau, tức là đúng cú đang bị sót. Còn một cú đứng lẻ (30/12 19-47-32, giây 153) chưa chắc là cố ý.
- Đề ngón trỏ mất một vì cú bấm phải phải làm lại, do engine cũ không ăn, rơi sang khoảng của đề sau. `cues.mjs` nay nói rõ đề nào lẫn như vậy: 6 trong 12 đề nhầm.
- Còn sót: 3 đề ngón giữa. Một đề ngón cái dừng ở lưng chừng, hai đề giữ quá lâu hoặc ngón trỏ cong xuống như chụm ba.
- Đã thử rồi bỏ: khe ngón giữa 0,28 thì mất một cú thật, vì cú chạm bắt đầu lúc tay còn đang đi. Cong tới 63° thì một cú chụm ba đã soi thành chuột phải.

**Xem lại khi** menu chuột phải tự hiện lúc đổi thế tay: hạ `AIMED.bend` xuống 56, hoặc bỏ `HIDDEN_MIDDLE`. Đo lại: `node tooling/research/cues/gap.mjs middle`, `bend`, `reach`.

## 01/01/2027: giơ chữ V mở vòng chọn nhanh

Người dùng muốn giữ chữ V 1,2 giây thì hiện một vòng sáu việc, như vòng đổi súng của GTA. Nay đó là việc ban đầu của chữ V (`quickWheel`), còn đóng ứng dụng là một ô trong vòng. Ai đã tự đổi việc hay thế tay của chữ V thì giữ nguyên.
Cách lấy một ô đã đổi ba lần trong một ngày: chụm để lấy và nắm để thôi, rồi khép tay để lấy, nay chỉ bấm (mục ở trên).

- `WHEEL_HOLD.still` 0,25 lòng bàn tay: 0,12 như lúc đóng ứng dụng thì có lần phải chờ 2,2 giây. Trong 585 phút từ khi con trỏ theo một ngón, không chữ V tình cờ nào giữ được tới 1,2 giây.
- `CLOSE_GRIP_MS` 1 giây, chọn bằng suy luận: đủ lâu để chạm nhầm không đóng mất cửa sổ.
- Ô hay dùng nằm ở hướng dễ với. Tựa tay mà chỉ nhích ngón thì sang ngang và xuống cần 6–12 độ, lên cần 12–16, nên Quay lại, Enter, Sao chép, Dán ở ngang và dưới, còn Hoàn tác (nay là Esc) và Đóng ứng dụng ở trên. Không ô nào nằm thẳng bên dưới, vì đó là hướng hạ tay.
- Bản đầu ra tay người dùng với sáu ô không có chữ: CSP của app chặn thuộc tính `style` đặt bằng `setAttribute`, còn chỗ dựng thử thì không có CSP. Nay đặt qua `styled` trong `overlay/draw.ts`, và ca `wheel` của `ui` hỏng nếu trang báo lỗi CSP.
- Bộ chấm vẫn hiểu chữ V là đóng ứng dụng (`closingJobs` trong `score/replay.mjs`), vì lúc ghi nó là như thế.

Quãng giữ 1,2 giây nay đã bỏ, xem mục “bật chữ V là vòng chọn nhanh mở ngay” ở trên.

## 01/01/2027: đổi được việc và thế tay của ba thao tác

Người dùng muốn đổi shortcut của từng thao tác, ví dụ phím Win. Nay chạm ngón giữa, bung ba ngón và chữ V đều có nút Đổi: gán việc khác, hoặc giữ việc đó và giơ thế tay mới ba lần. Không ai phải nhớ gì thêm: chưa đổi thì y như cũ.

- Chuột trái, di chuyển, cuộn, nghỉ không đổi được. Mất chuột trái thì tay không bấm được cả nút để đổi lại.
- Chữ V gán việc khác thì bật ra từ nắm tay là làm ngay, giơ lên từ thế khác thì chờ 1 giây. Trong 579 phút ghi thật, chữ V bật ra từ nắm tay chưa lần nào là tình cờ.
- Thế tay tự đặt mà để đóng ứng dụng thì cũng phải giữ 2 giây. Thế có ngón cái tựa lên ngón trỏ hay ngón giữa thì app không nhận làm mẫu, vì lúc dùng nó thành chuột trái đang đè.
- Đang giơ thế tay tự đặt thì con trỏ đứng yên. Trước đây nó trôi 40–90 px, có lần 184, đúng lúc ra việc.

## 01/01/2027: chữ V phải gập ngón cái, để ngắm chuột phải lâu không bị đóng cửa sổ

Bản ghi 16-30-11, giây 98,7: người dùng duỗi ngón trỏ và giữa, chờ ngón cái chạm ngón giữa để bấm chuột phải. Trông y như chữ V, đủ 2 giây là app gửi lệnh đóng, 0,2 giây sau mới tới cú chuột phải.
Lúc đó ngón cái cách ngón áp út 0,35–0,44 lòng bàn tay, còn các lần cố ý giơ chữ V là 0,03–0,19. Nay ngón cái phải gập lên ngón áp út mới tính là chữ V.

Số lần thế chờ đó bị coi là chữ V, theo quãng giơ yên:

| Luật | từ 0,3 giây | 0,6 | 1 | 1,2 | 2 |
|---|---|---|---|---|---|
| trước | 32 | 15 | 5 | 2 | 1 |
| ngón cái phải xa ngón giữa | 29 | 14 | 2 | 1 | 0 |
| ngón cái gần ngón áp út, 0,20 rồi 0,26 | 7 | 4 | 0 | 0 | 0 |
| **0,24 rồi 0,30** | 8 | 4 | 1 | 0 | 0 |
| 0,28 rồi 0,34 | 10 | 6 | 1 | 0 | 0 |

Lấy 0,24 chứ không lấy 0,20 vì lần cố ý xa nhất đã là 0,19. Cảnh tay ảo `poised` đúng 0 → 93%.

**Xem lại khi** giơ chữ V mà app không nhận: `node tooling/research/cues/victory.mjs` in ngón cái cách ngón áp út bao xa từng lần.

## 01/01/2027: dấu cạnh con trỏ to gấp đôi, có hình của việc đang làm

Người dùng chê dấu cũ xấu và khó nhìn từ xa: ba chấm trong một thanh cao 28 px, chữ 16 px. Nay lúc đưa tay chỉ có một giọt son 18 px, có việc thì nó nở thành con dấu 56 px mang hình của việc đó, chữ 29 px. Đó là trên màn cao 1080, màn lớn hơn thì to theo.

- Ba dạng nhỏ khác nhau ở hình chứ không chỉ ở màu: vòng rỗng là chưa thấy tay, vạch ngang là thấy tay mà con trỏ đứng yên, giọt son là đang dẫn.
- Mỗi cú bấm một vòng loang, bấm đúp hai vòng. Con dấu nán lại 0,42 giây, để cú bấm nhanh vẫn kịp thấy.
- Luôn có viền trắng quanh mực, nên nằm trên nền tối hay sáng đều rõ. Đây là chỗ duy nhất được có viền như vậy: lớp phủ không chọn được nền của mình.

## 01/01/2027: hụt khung hình thì chụm ba vẫn là chụm ba, không thành kéo chuột trái

Codex tìm ra: chụm ba ngón ở 17 hình mỗi giây mà mất đúng khung hình lúc ngón khép vào thì app đè và kéo chuột trái 921 px. Mất khung đó thì engine không thấy ngón giữa khép nhanh, nên tưởng chỉ có ngón trỏ chạm.

Nay `touchOf` nhớ rằng từ lúc ngón trỏ còn tách đã có lúc cả ba cùng khép vào (`hasGathered`), và quãng hụt không tính vào thời gian khép (`HOLE`). `node tooling/stress.mjs --base <bản cũ>`, 170 cảnh, 104 nghìn biến thể:

| Kiểu phá | ra nhầm việc | kéo nhầm từ 24 px | bị sót |
|---|---|---|---|
| mất 1 khung hình | 3 → **0** | 3 → **0** | 251 → 243 |
| mất 2 khung hình liền | 9 → **0** | 5 → **0** | 365 → 257 |
| không thấy tay 1 khung hình | 3 → **0** | 3 → **0** | 251 → 243 |
| mất đều 1 trong 5 | 6 → **0** | 6 → **0** | 50 → 34 |

Trên tay thật chỉ 7 cú đổi: bớt 4 cú trái (2 cú là giữ nhầm trên 1 giây ngay sau khi cuộn), thêm 3 cú bấm khẽ rơi đúng lúc hụt 235–272 ms.

Đã thử rồi bỏ:

| Thử | Vì sao bỏ |
|---|---|
| ngón đang chờ xác nhận thì khỏi phải chứng minh lại là đã khép | mất 2 khung thì chụm ba nhầm 56 cảnh |
| nhớ "ngón này vừa khép" qua mọi khung hình | 55 cú đổi trên tay thật, có ngón chỉ trôi chậm mà thành bấm |
| lúc nào cũng xét bằng chứng đã nhớ | nuốt mất cú bấm nhanh thật (30/12 17-53-03, giây 197,9). Nay chỉ xét khi vừa hụt hình hoặc đã giữ 200 ms |

**Xem lại khi** bấm nhanh bằng ngón trỏ mà không ăn lúc trời tối: nới `HOLE.frameMs`.

## 01/01/2027: đổi tay điều khiển hay đổi việc giữa chừng thì nhả ngay

Codex tìm ra: đổi tay trong Cài đặt lúc đang kéo thì tay cũ vẫn kéo tiếp, và chữ V đang đếm vẫn gửi Alt+F4. `configChanged` chỉ lo tầm tay và camera, còn `chooseHand` bám tay cũ tới khi nó rời khung hình.
Nay đổi `hand`, `range`, `gestures` hay `signs` đều nhả nút đang giữ; đổi `hand` thì quên luôn bàn tay đang bám.

## 01/01/2027: tổ hợp tự gõ mà đóng ứng dụng thì cũng phải giữ hai giây

Codex tìm ra: chọn "Đóng ứng dụng" cho chạm ngón giữa thì bị chặn, nhưng tự gõ Alt+F4 thì được, và cửa sổ đóng sau 0,2 giây. Nay `isCloseApp` nhận cả Alt+F4, Ctrl+Q, Ctrl+Shift+Q, Cmd+Q, Cmd+Shift+Q, gõ phím bổ trợ theo thứ tự nào cũng vậy.
Thế tay ra việc ngay (chạm ngón giữa, bung ba ngón) không gõ được các tổ hợp này. File cài đặt đã lỡ có thì app không chạy việc đó và trang Cách dùng nói rõ vì sao (`isTooQuick`).

Ctrl+W không tính: nó đóng một tab, bấm Ctrl+Shift+T là lấy lại được.

## 01/01/2027: kéo ở gần mép dưới không bị đứng nữa, chạm rồi kéo vụt đi cũng nhận

Tìm ra lúc soi các đề kéo bị trượt. `node tooling/research/feel/drag.mjs`, mọi bản ghi tay thật:

| | trước | nay |
|---|---|---|
| lần kéo bị nuốt mất đoạn đầu | 15 / 270 | **0** / 272 |
| tay kéo xa hơn 0,4 lòng bàn tay mà con trỏ gần như đứng yên | 6 | **0** |
| lúc đó con trỏ đi được bao nhiêu, p10 / p50 | 232 / 588 px | 265 / 677 px |

- Bắt đầu kéo thì điểm dẫn nhảy từ đầu ngón xuống chỗ hai ngón chụm, thấp hơn nửa lòng bàn tay. Ở gần mép dưới, `aim` tưởng tay vừa đặt sang chỗ mới nên cho con trỏ đứng chờ tới 500 ms. Đang kéo thì không xét chuyện đó nữa.
- Chạm lúc tay yên rồi kéo vụt đi thì trước đây bị bỏ, vì trông như hạ tay nghỉ. Nay đợi tay chậm lại mà ngón vẫn chụm thì mới nhấn, nhấn ở chỗ đang ngắm, rồi con trỏ đi bù quãng đã chờ (`missed`). Đề kéo trong bài mẫu: 6 → 8 trên 13, sau các mục ở trên là 9.

Đã thử rồi bỏ:

| Thử | Vì sao bỏ |
|---|---|
| nhấn ngay sau 250 ms dù tay còn lao | thêm một cú kéo nhầm 953 px lúc hạ tay chéo |
| đi xuống cũng đợi rồi nhấn | cũng dính đúng cú kéo nhầm đó |
| đi xuống thì cấm nhấn trước 250 ms | bỏ được 4 cú nhầm lúc hạ tay nhưng mất 5 cú kéo thật, có cú dài 4 giây |
| nhận cả cú chụm bắt đầu khi tay đã đang đi | dùng thật chỉ khoảng 14 lần trên 1.379 cú trái, không đáng để thêm cú nhầm lúc hạ tay |

**Xem lại khi** hạ tay nghỉ mà có thứ bị kéo đi: xem `LOWERED_PALMS`.

## 01/01/2027: con trỏ không dính mép và không nhảy lúc đi bù

Codex tìm ra: con trỏ cộng dồn quãng phải chờ rồi trả một lần, có lúc 550 px trong 32 ms. Đo trên 1 giờ đang kéo con trỏ:

| | trước | nay |
|---|---|---|
| tay đã quay vào mà con trỏ còn dính mép | 185 lần | **0** |
| đi bù nhanh hơn 9.000 px/giây | 404 khung hình, nhanh nhất 22.140 | nhanh nhất 9.000 |
| bước từ 300 px trong lúc đi bù | 409 | 251 |

Trả nợ là đúng: 2.724 lần chờ trên 150 px thì chỉ khoảng 9% là ngón bật về chỗ cũ. Sai ở chỗ phần nợ vượt quá mép màn vẫn được giữ, và `MAX_SPEED` chỉ tính phần tay vừa đi. Nay `payable` bỏ phần quá mép, và giới hạn tính cả phần đi bù.
Giá phải trả: bấm lệch p95 105 → 107 px, cách chỗ tay p95 214 → 221 px.

## 01/01/2027: nắm tay lại không còn dính chuột trái, bung ba ngón ngay sau đó được nhận

Nắm tay lại thì ngón cái quẹt qua ngón trỏ, trông y như chạm giữ. Engine cần 302–373 ms mới biết là nắm, mà giữ 250 ms đã thành đè. Cú đè đó còn làm cú bung ngay sau bị bỏ qua, nên muốn mở chỗ chọn ứng dụng phải làm lại.
Nay bàn tay đã gần thành nắm (`FOLDING`, ngón duỗi dưới 0,8) thì chưa nhấn vội. Lúc nhấn, ngón trỏ của cú nắm tay chỉ duỗi 0,75–0,78, còn 99% cú giữ thật từ 0,8.

Trên mọi bản ghi: bớt 6 cú trái (5 cú là nắm tay hoặc hạ tay, 1 cú bấm thật bị sót), thêm 3 lần bung. Còn lại hai kiểu chưa tách được: vừa bấm xong nắm tay ngay trong nửa giây thì thành bấm đúp, và chụm giữ thật rồi mới nắm.

## 01/01/2027: chấm chặt hơn, và nói rõ số nào tin được

Codex chỉ ra bộ chấm khen quá lời. Đã sửa:

| Trước | Nay |
|---|---|
| đề kéo đúng khi có lệnh chuột trái: 9/13 | phải nhấn, đi từ 24 px, rồi nhả: 5/13 với engine cũ, 9/13 với engine này |
| đề đưa con trỏ đúng khi không có lệnh nào: 9/11 | con trỏ phải đi thật: 8/11 |
| "ngón bắt đầu khép rồi bao lâu mới bấm" 213 ms | số đó tính từ lúc ngón đã khép xong. Từ lúc bắt đầu khép là 343 ms, p95 367 |
| 91/92 cú đúng, gộp chung | tách theo loại: 40 cú chụm ba và 21 lúc không làm gì che mất 14 cú phải, 11 cú trái, 6 cú đúp |
| 19 việc lọt ra lúc hạ tay | bỏ lúc tạm dừng và lúc bản ghi hết sớm quá: 11 |

`cues.mjs` in thêm điểm khi giả định tay phản ứng nhanh chậm khác đi, vì con số 60% của chuột phải đổi từ 27% tới 60% theo giả định đó.
Chưa có nhãn nào cho kéo, cuộn và đóng ứng dụng trong `labels.json`.

## 31/12/2026: hiệu chỉnh bằng ngón và cổ tay, không bằng cả cánh tay

Con trỏ đã theo đầu ngón (mục dưới) mà vẫn có thể phải xê dịch cả tay, vì tầm tay được đo bằng cả cánh tay. Lời nhắc cũ là "Đưa nhẹ tay sang trái", nên mọi lần hiệu chỉnh thật đều ra 1,65 tới 2,4 lòng bàn tay,
trong khi lúc bàn tay yên thì đầu ngón chỉ quét ngang 0,5 (p90).

Nay lời nhắc bảo đưa ngón trỏ, cánh tay tựa yên, nghiêng cổ tay theo. Ngón đã thẳng lên từ lúc nghỉ thì không lên thêm được: ở yên `AT_TOP_MS` thì chỗ nghỉ là chỗ cao nhất. Trước đây bước đó bắt nâng cả tay, không nâng thì kẹt.

Người mô phỏng chỉ dùng ngón, 960 đích (đổi `RANGE` trong `aiming.mjs`):

| Tầm tay, ngang × dọc | phải đưa cả bàn tay | trung bình | đích 24 px | bỏ cuộc |
|---|---|---|---|---|
| đo bằng cả cánh tay, 1,65 × 0,80 | 75% số đích | 1,89 giây | 2,27 giây | 1 |
| **ngón và cổ tay, 1,28 × 0,51** | 44% | 1,95 | 2,62 | 7 |
| chỉ ngón, 0,71 × 0,51 | 35% | 1,97 | 2,72 | 12 |

Bàn tay ảo đứng yên, ngón lắc ±25 độ: tầm cũ phủ 52% ngang và 67% dọc, đo lại bằng chính ngón đó thì phủ cả màn (có trong `session.test.ts`).

- Không tự xoá tầm tay người dùng đã đo. Cài đặt nhắc đo lại nếu còn phải đưa cả cánh tay.
- Đã thử rồi bỏ: gia tốc kiểu chuột, đưa nhanh thì con trỏ đi xa gấp 1,5–3 lần. Số đích phải đưa cả bàn tay chỉ bớt 1–8 điểm phần trăm, vì con trỏ lệch dần khỏi ngón, mà ngắm lại chậm hơn tới 4%.

**Xem lại khi** đo lại rồi mà ngắm nút nhỏ quá khó (nâng mức tối thiểu trong `isUsableRange`), hoặc bước lên tự qua trước khi người dùng kịp làm (tăng `AT_TOP_MS`).

## 31/12/2026: con trỏ theo thẳng đầu ngón trỏ, tay tựa yên mà nhích ngón là đủ

Người dùng quay lại lúc dùng thật: nhận tay tốt, nhưng muốn đưa con trỏ thì phải xê dịch cả cánh tay. Bản ghi xác nhận: con trỏ theo tâm bàn tay cộng đoạn `lead`, mà chỉ nhích ngón thì tâm bàn tay không đi,
nên con trỏ gần như đứng yên. Nay điểm dẫn là đầu ngón lúc chỉ và chỗ hai ngón chụm lúc kéo. Lần trước dẫn thẳng bằng đầu ngón đã bị bỏ vì cú bấm cũng kéo đầu ngón; lần này có bốn lớp chặn riêng cho cú bấm, xem `pointer.md`.

Số từ `finger.mjs`. Quãng đi là phần so với quãng đáng lẽ phải đi, p50; số pixel là p50 và p95.

| Được gì | trước | nay |
|---|---|---|
| chỉ nhích ngón, đi xuống / hướng khác | 0,02 / 0,02 | 0,71 / 0,84 |
| chỉ xoay cổ tay | 0,27 | 0,88 |
| đưa cả tay | 0,61 | 0,86 |
| kéo | 0,46 | 0,76 |
| người mô phỏng chỉ dùng ngón, 960 đích | 4,2 giây, bỏ cuộc 224 | 1,9 giây, bỏ cuộc 1 |

| Mất gì | trước | nay |
|---|---|---|
| bấm trái lệch chỗ đang ngắm | 1 và 43 px | 1 và 50 |
| nhúc nhích trước khi bấm trái | 11 và 62 | 9 và 101 |
| trôi sau khi nhả | 2 và 69 | 4 và 81 |
| bấm phải: lệch / nhúc nhích trước đó | 0 và 6 / 1 và 14 | 0 và 8 / 0 và 48 |
| co ngón nghỉ kéo con trỏ đi | 16 và 91 | 4 và 175 |
| lắc khi cả tay lẫn ngón đều yên | 14 và 40 | 24 và 94 |
| người mô phỏng đưa cả tay (đã quen / đi thẳng) | 1,51 / 1,78 giây | 1,58 / 1,84 |

So từng cặp bằng `compare.mjs`, khoảng tin 95%: chỉ dùng ngón nhanh hơn 48% [44, 52]; đưa cả tay chậm hơn 3,6% [0,8, 7,0] nếu đã quen và 3,2% [0,5, 6,1] nếu đi thẳng, riêng nút 24 px chậm hơn 5–9%.

Đi kèm:

- **Kéo** nhận cả khi chỉ chỗ chụm đi (`grip`). Giữ yên thì chỗ chụm nhúc nhích p95 0,13 lòng bàn tay. Phải bỏ qua lúc khe ngón đang rộng ra (`LETTING_GO_PALMS`): thiếu nó thì 15 trong 86 lần giữ thành kéo ngay lúc nhả và mất double click.
- **`CATCH_UP` chung một hệ số cho hai trục.** Mỗi trục một hệ số thì con trỏ bị bẻ hướng, người mô phỏng chậm hơn 1–2%.
- **Con trỏ thật dừng ở mép** (`glide.ts`): trước đây lao vào mép là lọt quá 19 px. Lỗi có từ trước, lộ ra vì nay con trỏ đi nhanh hơn.
- **Vừa đặt lại chỗ con trỏ thì quên các chỗ trước đó** (`session.ts`): nhả kéo rồi bấm lại ngay từng bấm lệch 499 px.

Đã thử rồi bỏ:

| Thử | Vì sao bỏ |
|---|---|
| đang đi nhanh thì không nghi là bấm | nhúc nhích trước khi bấm p90 80 thành 127 px |
| `TAPPING.palms` 0,04 | ngón đi mà con trỏ chờ nhiều hơn, p10 0,25 còn 0,17 |
| hiện trễ một khung hình mọi cử động của ngón, hoặc của cả tay | ngắm chậm hơn 7% và 10% |
| trễ theo hướng thôi, không xét tốc độ | lắc p95 94 thành 105 |
| chờ khi ngón nhanh quá 2,5 lòng bàn tay/giây | đưa ngang p10 0,44 còn dưới 0 |
| bỏ hẳn `CATCH_UP` | nhanh hơn chừng 2%, nhưng đưa tay hết tầm không còn tới mép |

**Xem lại khi** đưa ngón xuống mà con trỏ khựng (tăng `TAPPING.palms`), con trỏ nhích trước khi bấm (giảm `DOUBTFUL_SPEED`), hoặc ngắm nút nhỏ bị rung (`PRECISION`). Đo lại: `finger.mjs`, `compare.mjs` trong `tooling/research/feel/`.

## 31/12/2026: nắm nghỉ rồi bung ba ngón để chọn ứng dụng, không bung cả bàn tay nữa

Người dùng yêu cầu và làm mẫu trong bản ghi 11-27. Ngón cái, trỏ, giữa bật thẳng ra, áp út và út vẫn gập; kiểu cũ đòi cả năm ngón nên không ra lần nào.

- Chỉ tính khi trong 500 ms trước đó tay còn nắm nghỉ (`BURST_MS`; mẫu là 64–204 ms). Đoạn đánh dấu ở giây 388: bắt 6 trong 7 lần. Lần sót đã rời thế nghỉ 1,3 giây.
- Các bản ghi khác không lần nào ra nhầm. Kiểu cũ ra 145 lần trên cùng dữ liệu, không rõ bao nhiêu là cố ý.
- Đã thử bung từ thế chụm rồi bỏ: cú chụm trông y như chạm trỏ, 11 trong 13 lần dính bấm trái trước khi bung. Hoãn cú bấm để chờ thì vẫn dính 2.
- Tư thế này giống chữ V, giữ 2 giây là đóng mất ứng dụng. Tách bằng ngón cái: bung thì thẳng 0,99 và cách ngón út 0,92 lòng bàn tay, chữ V là 0,87 và 0,47.

**Xem lại khi** bung mà không ra (tăng `BURST_MS`), hoặc chữ V với ngón cái chìa ra không đóng được. Đo lại: `burst-poses.mjs`, `burst-v.mjs` trong `tooling/research/cues/`.

## 31/12/2026: rút màn hình thì xin quyền lại, Windows chặn camera thì có nút mở cài đặt

**Rút màn (Wayland).** Từ ba màn về một, app báo "Chưa có màn hình nào được chọn" và bấm Bật mãi không hết: mã quyền cũ trả về danh sách rỗng, app ném lỗi trước khi kịp tới chỗ hỏi lại.
Nay danh sách rỗng cũng là thiếu màn, hỏi lại đúng một lần. Màn đang chọn trong cài đặt mà đã rút thì xét các màn còn cắm.

**Camera trên Windows.** Người dùng báo không mở được vì quyền. App chỉ nói chung chung rồi ngừng thử. Nay có nút mở `ms-settings:privacy-webcam`, lời nhắc nêu đúng công tắc, và app tự thử lại.
Chưa thử trên Windows thật, nên nguyên nhân mới là suy ra từ mã lỗi.

**Xem lại khi** người dùng đã bật đủ công tắc mà camera vẫn bị chặn: đọc dòng `camera: denied (...)` trong log. "Permission denied by system" là Windows chặn, còn "Permission denied" là do `restrictPermissions` của app.

## 31/12/2026: nắm tay lại là nhả chuột, chạm khẽ cũng nhận

Người dùng bấm "Vừa bị sai" ba lần trong bản ghi 04-27.

**Kẹt chuột 9,2 giây.** Chạm đúp xong họ nắm tay lại nghỉ. `isOpen` chỉ biết ngón mở ra, còn ngón co vào lòng thì coi là model đoán hụt (`OPENING.curl`), nên nút trái bị đè tới khi tay ra khỏi hình.
Nay cả hai ngón co (`FOLDED.reach`) mà ngón trỏ rời ngón cái từ `APART_GAP` suốt 200 ms thì là nhả. Trên mọi bản ghi, 5 trong 9 lần giữ mà tay nắm lại nay tự nhả; 4 lần còn lại ngón vẫn dính ngón cái nên có thể là kéo thật, để nguyên.

**Chạm khẽ không nhận.** Bốn cú liền ở góc màn, ngón dừng cách ngón cái 0,22–0,30. Nới `ON.gap` lên 0,24 thì thêm 17 cú nhưng mất 6: cú chạm sâu bắt đầu sớm hơn, lúc tay còn đang đi, nên bị luật lao tay bỏ. Vì vậy giữ `ON.gap` và thêm `SOFT`: chỉ khi ngón đã dừng.

| `SOFT.closed` (ngón phải khép ít nhất) | cú đã soi đúng, trên 92 | bấm trái thêm / mất, bản ghi từ 13-38 | trong 4 cú bị sót |
|---|---|---|---|
| không có chạm khẽ | 91 | – | 0 |
| 0,10 | 90 | 64 / 6 | 3 |
| **0,15** | 91 | 52 / 4 | 3 |
| 0,20 | 91 | 35 / 0 | 1 |

Các cú thêm chưa có nhãn; soi 9 cú thì cú nào cũng có dáng khép vào rồi mở ra. Đã thử rồi bỏ: nới `POINTING` lên 50 và 62 độ để con trỏ bớt khựng, chỉ bớt 1% thời gian đứng mà trôi sau khi nhả tăng.

**Xem lại khi** bấm nhầm lúc tay để hờ (tăng `SOFT.closed` lên 0,2), hoặc đang kéo mà bị nhả vì ngón co (tăng `FOLDED.ms`). Đo lại: `node tooling/research/cues/stuck.mjs` và `gap.mjs`.

## 31/12/2026: chống khuỷu tay, ngả cẳng tay tới lui để đưa con trỏ lên xuống

Người dùng chống khuỷu lên thành ghế nên không nâng tay được, chỉ ngả cẳng tay: tới trước là xuống, ra sau là lên. Trong hình bàn tay gần như đứng yên, còn cỡ tay đổi 1,3 tới 2,4 lần.
Nay `pointer/lean.ts` cộng cỡ tay (logarit) vào chỗ lên xuống. Không có công tắc: ở bước "lên" của hiệu chỉnh, cỡ tay đổi lấn át chỗ tay thì lưu `range.lean`. Tầm tay cũ không có số đó nên chạy y như trước.

| Phát lại | đúng chiều, trước | đúng chiều, nay | con trỏ xê dịch lúc tay yên | số cú bấm |
|---|---|---|---|---|
| mẫu 11-27, giây 23–48 | 52/62 | 44/48 | 9 còn 2 px | như cũ |
| mẫu 04-27, giây 842–860 | 6/13 | 14/16 | 3 và 3 px | như cũ |

- Khép ngón làm cỡ nhảy, nên lúc chạm thì khoá (`LEAN_SLACK.tapping`). Ngả ra sau cũng làm khe trỏ–cái hẹp lại, nên chỉ khoá khi ngón trỏ cong thật (`CURLED_REACH` trong `session.ts`). Chỉ xem khe thì con trỏ trôi một chiều: đúng 7/14.
- Phải nhân với cỡ tay lúc đặt tay. Nhân với cỡ từng khung hình thì 12 lần kéo thành 38.
- Hiệu chỉnh: cỡ tay rung cả lúc tay yên. Tính chung với chỗ tay thì ba lần hiệu chỉnh thật từng xong lại kẹt ở bước đầu, nên có ngưỡng riêng `STILL_SIZE`.

**Xem lại khi** đang bấm mà thành kéo (tăng `LEAN_SLACK.pressed`), hoặc nâng tay mà bị nhận là ngả (`leanAt`). Đo lại: `replay.mjs`, `calibrations.mjs`, `fingers.mjs` trong `tooling/research/depth/`.

## 31/12/2026: con trỏ lại đi qua mọi màn hình

Người dùng báo mất tính năng. Bản cài đặt 1 tới 5 có chế độ nhiều màn (`unified`, `switching`), bản 6 gom về một cách điều khiển nên bỏ mất, chỉ còn chọn một màn.
Nay `displayId: null` nghĩa là **mọi màn** (trước là màn chính) và là mặc định. Chọn hẳn một màn thì vẫn như cũ.

- Tầm tay vẫn phủ một màn, là màn đang có con trỏ. Trải tầm tay ra cả ba màn thì con trỏ nhạy lên chừng hai lần, không ngắm được nút nhỏ.
- Đẩy quá mép `CROSS_PALMS` (0,1 lòng bàn tay, chừng 100 px) mới sang, để nút sát mép vẫn dễ bấm. Số này **chọn bằng suy luận, chưa đo được**: trên bản ghi cũ con trỏ bị giữ trong một màn nên tay
  cứ đẩy vào mép, `tooling/research/cross.mjs` ra 7,9 lần sang mỗi phút ở 0,1 và 4,9 ở 0,3, là mức nhiều nhất chứ không phải số lần nhầm.
- Đang kéo thì mang sang được, không nhả giữa chừng.
- Bộ chấm chỉ chấm trên màn chính (`mainOf`), để so được với các mốc cũ.

**Kèm một lỗi Wayland:** lần trước chỉ cho phép một màn thì mã khôi phục cấp lại đúng màn đó mà không hiện hộp thoại, nên lời "bật lại và chọn mọi màn" không làm được. Nay quyền cũ thiếu màn đang cần thì hỏi lại ngay.

**Xem lại khi** người dùng lỡ sang màn khác lúc bấm nút sát mép (tăng `CROSS_PALMS`), hoặc thấy phải đẩy mạnh mới sang (giảm).

## 31/12/2026: vuốt bằng ngón cái bắt sớm hơn

Người dùng xin giảm thời gian chờ. `node tooling/research/scroll/arm.mjs`, "nhầm" đếm trên các bản ghi trước khi có kiểu vuốt này:

| `armMs`, `settleMs` | 200, 120 | 150, 100 | 120, 80 | **100, 60** | 0, 60 |
|---|---|---|---|---|---|
| từ lúc chìa ngón tới lúc bắt được, giữa và p90 (ms) | 410, 1280 | 375, 1015 | 375, 1015 | **265, 715** | 269, 715 |
| cuộn nhầm | 2 lần, 22 nấc | 2 lần, 22 nấc | 2 lần, 23 nấc | **3 lần, 23 nấc** | 4 lần, 23 nấc |

Phần chờ còn lại là chờ ngón dừng (`settleMs`), nên bỏ hẳn `armMs` không nhanh thêm. Cột 200, 120 và 100, 60 đo trên bản ghi nhiều hơn ba cột kia một chút.

**Xem lại khi** trang tự cuộn lúc không định vuốt: nâng `settleMs` trước.

## 31/12/2026: con trỏ đi y như tay, không tự bẻ hướng để trả lệch

Người dùng thấy điều khiển chuột không tự nhiên. Đo trên tầm tay của họ thì có hai chỗ con trỏ không đi như tay:

- **Dọc nhạy gần gấp đôi ngang** (1602 và 900 px mỗi lòng bàn tay), vì cổ tay đưa ngang xa hơn đưa dọc. Đưa chéo thì con trỏ bị bẻ 19°, có hướng tới 31°.
- **Trả lệch** nhân mỗi trục một hệ số từ 0,3 tới 2 lần, đổi theo chỗ con trỏ đứng: cùng một động tác mà lúc nhanh lúc chậm.

Nay `evened` trong `range.ts` bù nửa phần chênh giữa hai trục (chỉ rút ngắn trục kém nhạy, nên không phải với xa hơn), còn `CATCH_UP` chỉ chạy khi con trỏ còn xa mép hơn tay quá 1,5 lần, và không bao giờ làm chậm.
So theo cặp trên cùng đoạn tay, cùng đích (`node tooling/research/feel/compare.mjs`, 32 lượt, khoảng tin 95%), thời gian tới đích:

| | người đã quen độ méo | người đưa tay thẳng về đích | người hay hạ tay nghỉ | tay xa chỗ tựa, p95 |
|---|---|---|---|---|
| chỉ cân hai trục | +1,3% | −7,4% | −8,5% | 0,95 |
| bỏ hẳn trả lệch | −7,0% | −13,6% | chưa đo | 1,25, ngồi lâu thì trôi tới 6,7 |
| trả tối đa 10% quãng tay | −3,0% | −11,3% | −13,8% | 1,14 |
| **chỉ trả khi lệch quá 1,5 lần** | **−1,3% (−3,5 tới +0,9)** | **−10,9% (−13,3 tới −8,6)** | **−10,5% (−12,8 tới −8,0)** | **0,97** (trước 1,14) |

Hai bản giữa nhanh hơn một chút nhưng bỏ vì phá lời hứa về sự thoải mái: con trỏ ở mép này, đưa tay hết tầm chỉ tới 60% quãng sang mép kia.

Cái giá, trên bản ghi: lắc khi tay yên 8,8 thành 9,8 px (p95 28,7 thành 33,7), bấm lệch p95 53 thành 62 px, vì trục ngang nhạy lên. Chéo vẫn bị bẻ 16° (nhiều nhất 22°). Trễ sau tay không đổi, 111 ms.

Đã thử mà bỏ, đều so với bản bỏ hẳn trả lệch: đổi hệ số lúc chậm (0,08 và 0,18), `fullSpeed` 0,8 và 1,3, lọc nhiều hay ít hơn, làm mượt tốc độ 0,2: không khác quá sai số hoặc kém đi.
Lò xo 20 ms thay 28 nhanh hơn 2–4% nhưng con trỏ gợn hơn (lúc chậm 80 thành 101% tốc độ), nên để nguyên.

Nghiên cứu liên quan, mới đọc phần tóm tắt: [Adaptive Pointing](https://link.springer.com/chapter/10.1007/978-3-642-03655-2_73) (24 người: hệ số đổi theo tốc độ, trả lệch dần thì nhanh hơn 19%, lỗi ít hơn 63% so với trỏ tuyệt đối),
[Mid-air Pointing on Ultra-Walls](https://hal.archives-ouvertes.fr/hal-01184544), [AutoGain](https://arxiv.org/abs/1611.08154), [Next-Point Prediction](https://hal.archives-ouvertes.fr/hal-01893310), [1€ filter](https://cristal.univ-lille.fr/~casiez/1euro).
Không thấy bài nào đo người ta nhận ra con trỏ lệch hướng tay từ bao nhiêu độ.

Bộ mô phỏng `aiming.mjs` trước đây tính cả 2 trong 40 đoạn tay mà engine không coi là đang chỉ, làm lệch số trung bình. Nay bỏ chúng, nên số ở các mục cũ hơn không so thẳng được với bảng này.

**Xem lại khi** người dùng vẫn thấy con trỏ đi chệch tay (tăng `EVENNESS`), rung lúc ngắm (giảm nó), hoặc phải với tay (giảm `CATCH_UP.slack`).

## 31/12/2026: giơ chữ V để đóng ứng dụng, không chụm ba ngón nữa

Người dùng yêu cầu. Chữ V là ngón trỏ và giữa thẳng, hai ngón kia gập, hai đầu ngón cách nhau từ 0,55 lòng bàn tay (`VICTORY`), giữ yên 2 giây. Chụm ba ngón từ nay không làm gì.

Ngưỡng tách ngón lấy từ 36 bản ghi, chạy qua engine thật. Lúc chỉ dẫn con trỏ bằng hai ngón, người dùng từng đứng yên 8 giây ở 0,43–0,50; lúc cố ý giơ chữ V thì khoảng 0,8:

| vào / ra | đóng nhầm trên bản ghi cũ | vạch chờ hiện |
|---|---|---|
| 0,45 / 0,40 | 1, lúc đang chỉ | 52 lần |
| **0,55 / 0,47** | 0 | 38 lần |
| 0,60 / 0,50 | 0 | 28 lần |

Không lấy 0,60 vì bàn tay ảo giơ chữ V vừa phải chỉ tách 0,59–0,65. Không tính cú ở bản 14-19-00: đó là hai ngón giơ rõ thành chữ V của kiểu cuộn cũ.
Tay ảo: đóng đúng 60/60, tay cứ đi thì không đóng 60/60, bấm, cuộn và con trỏ không đổi so với mốc. Người dùng thử trên app thật (20-53-23): giữ đủ 2 giây thì đóng.

**Xem lại khi** đóng nhầm lúc đang chỉ (tăng `VICTORY.start.spread`), hoặc giơ chữ V mà không nhận (xem `spread` trong bản ghi rồi mới giảm).

## 31/12/2026: vắng tay quá 5 giây thì chỉ dò 10 lần mỗi giây

Người dùng muốn nhẹ máy mà không giảm chất lượng. 39% thời gian app bật là không có tay, 31% là vắng quá 5 giây, mà model vẫn chạy đủ 30 lần mỗi giây. CPU, phần trăm của một nhân, hai lượt xen kẽ:

| | trước | sau |
|---|---|---|
| vắng tay, cửa sổ nhỏ | 33, 29 | 17, 17 |
| vắng tay, cửa sổ mở to | 55, 55 | 32, 31 |

Có tay thì đường chạy y như cũ. Tay trở lại được thấy muộn thêm tối đa 100 ms; trên bản ghi, 95% số lần phải gần 1 giây sau khi tay trở lại mới có thao tác đầu tiên.

Đã thử và bỏ:

- **HandLandmarker thay GestureRecognizer:** landmark giống hệt 240/240, cùng 15 ms, không nhẹ hơn (`tooling/virtual-hand/cost.mjs`).
- **Vẽ hình camera nhẹ hơn** (cỡ nhỏ, bỏ bo góc, bỏ lật gương, vẽ theo nhịp video): không giảm. Mở cửa sổ to tốn thêm 20–30% một nhân, đóng cửa sổ là hết. 15 hình mỗi giây thì có giảm nhưng giật.
- **Hạ ngưỡng tin của model để ít mất tay hơn:** không thử. 78 lần mất ngắn trong 72 phút, 41 lần do tay ở mép khung hình, còn hạ ngưỡng thì dễ nhận nhầm.

**Xem lại khi** người dùng thấy giơ tay lên mà con trỏ chậm đi theo (giảm `LOOK_MS`).

## 31/12/2026: tay chống cằm thì không điều khiển gì

Người dùng báo: chống cằm hay gãi đầu thì bị nhận nhầm là ra lệnh. Nhìn riêng bàn tay thì không phân biệt được, nên thêm model dò mặt của MediaPipe (BlazeFace, 230 KB, cùng thư viện đang dùng, chạy bằng CPU, p50 9 ms trên ảnh 320 px, tối đa 4 lần mỗi giây).
Từ 3 đầu ngón nằm trong vùng đầu **và** lòng bàn tay không quá 0,45 bề rộng khuôn mặt thì coi như tay đang bận. Rời đầu rồi tay phải yên 0,4 giây mới điều khiển tiếp. Đang kéo thì không cắt ngang.

Bản đầu để ngưỡng 0,7 theo ảnh người khác, và hỏng ngay lần dùng thật đầu tiên: người dùng điều khiển với tay ngay trước mặt, cỡ tay 0,46–0,66, nên bị chặn gần hết. Đo lại trên bài mẫu đầu tiên của họ, tính theo khung hình thấy tay:

| Ngưỡng | Chặn nhầm lúc điều khiển | Nhận ra lúc chống cằm | Lúc gãi đầu |
|---|---|---|---|
| 0,70 | 78% | 100% | 97% |
| 0,50 | 10% | 100% | 91% |
| **0,45** | 2% | 98% | 47% |
| 0,42 | 2% | 94% | 29% |

Chọn 0,45: mất quyền điều khiển tệ hơn sót một lần gãi đầu. Chống cằm và gãi đầu mỗi thứ mới có một lần (62 và 34 khung hình), và ngưỡng chọn trên chính bản ghi đó, nên số thật có thể kém hơn.
Trong bản ghi này tắt hẳn phần chặn thì chống cằm và gãi đầu cũng không ra việc nào.

**Sửa lại sau lượt bài mẫu thứ hai (03-39).** Lượt này tay người dùng nằm ngay trước mặt, cỡ tay 0,35–0,51, nên ngưỡng 0,45 khoá 2/3 thời gian của các đề chạm. Không ngưỡng cỡ tay nào tách được, vì chống cằm cũng tới 0,40.
Chỗ khác nhau là đầu ngón: trong khoảng 0,35–0,45, đầu ngón đứng giữa hàng cao từ 0,27 khung mặt trở lên lúc điều khiển, còn chống cằm thì từ 0,42 trở xuống (0 là lông mày, 1 là cằm). Nay ngón ở má và cằm thì ngưỡng là 0,45, cao hơn thì 0,35.

| Ngưỡng ở má, ở trán | Đề chạm đúng/sót/nhầm, lượt 1 | lượt 2 | Khoá nhầm lúc chạm | Nhận ra chống cằm | Gãi đầu |
|---|---|---|---|---|---|
| 0,45 cả hai (cũ) | 22/3/4 | 9/19/0 | 33% | 87% | 53% |
| 0,35 cả hai | 23/2/4 | 17/10/1 | 2% | 38% | 23% |
| **0,45 và 0,35** | 22/3/4 | 17/10/1 | 3% | 80% | 37% |
| không khoá | 23/2/4 | 18/9/1 | 0% | 0% | 0% |

`CHEEK` từ 0,3 tới 0,5 cho kết quả như nhau. Đã thử rồi bỏ: ngưỡng vào khác ngưỡng giữ, và chờ lâu hơn mới khoá; cả hai đều kém hơn. Cả hai lượt, dù không khoá, chống cằm và gãi đầu vẫn chưa ra việc nào, nên lợi ích của phần khoá chưa đo được, chỉ đo được cái giá.
Đo lại: `node tooling/research/cues/lock.mjs` (từng ngưỡng), `signals.mjs` (đầu ngón ở đâu), `blocked.mjs` (khoá lúc dùng thật), `misses.mjs` (đề nào còn sót, vì luật nào).

Còn sót 10 đề ở lượt 2: 6 đề là khép ngón rồi kéo đi ngay, nên bị bỏ vì tay đang đi nhanh; 2 đề bấm giữa bị hiểu thành chụm ba ngón. Đó là luật cố ý, xem mục "kéo lâu ngón lỏng dần".

**Xem lại khi** đang điều khiển mà app báo "Tay sát mặt", hoặc chống cằm, gãi đầu vẫn ra việc: `node tooling/research/cues/away.mjs <bản ghi>` cho biết cỡ tay và khung mặt từng lúc.

## 31/12/2026: cử chỉ riêng so với mẫu đã giơ, và so với các thế thường ngày

Người dùng muốn tự đặt thế tay cho phím tắt. Mẫu là 20 khớp tính trong khung lòng bàn tay, ba lần giơ, nhận khi lệch dưới 0,26 lòng bàn tay và xoay dưới 55°, giữ yên nửa giây. Không huấn luyện model nào.
Chỗ quyết định là 14 thế thường ngày (`everyday.json`): gần chúng hơn gần mẫu thì không nhận, và lúc ghi mà quá gần thì app từ chối. `node tooling/research/signs/measure.mjs` trên 163 phút tay thật:

| Thế | Lúc ghi | Nhầm trong 163 phút |
|---|---|---|
| cái, trỏ, út; sừng; gọi điện; chỉ ngón út | nhận | 0 |
| ba ngón | nhận | 1 |
| bốn ngón | nhận | 6 |
| OK, ngón áp út, chữ V, chỉ, xoè, nắm, chạm áp út hay út | từ chối | 1–137 nếu cứ nhận |

Bắt được, ước từ các lần giữ chữ V của người dùng: khoảng 92–96% trong cùng buổi, 62–76% ở buổi khác. Vì thế có nút Ghi lại.

**Xem lại khi** người dùng phải giơ lại nhiều lần: ghi thêm mẫu ở buổi khác trước khi nới `MATCH.gap`.

## 31/12/2026: thêm 60 hình mỗi giây ở 720p, không đặt làm mặc định

Lựa chọn "Mượt" xin camera 1280×720 ở 60. Trên tay ảo, các việc ra ở 60 giống ở 30, trừ `swordMiddle` 23 thay vì 25 trên 30 cảnh.
Webcam của người dùng chỉ có 30, nên trên máy đó nó không đổi gì. Máy khác cũng khó tới 60: nhận diện mất 18–22 ms mà mỗi khung hình chỉ có 16,7 ms, ước chừng 45–50. Chưa đo trên camera 60 thật.

**Xem lại khi** có người dùng camera 60: đọc fps trong bản ghi.

## 31/12/2026: giao diện lấy từ logo, mực đen trên giấy, một màu son

Người dùng thấy bản xanh ngọc và vàng "trông AI quá". Logo vốn là nét mực, nên nay cả giao diện theo nó: nền giấy, chữ và hình màu mực, son chỉ cho việc chính và ngón đang làm việc, vòng bút lông khi camera tắt, chữ Alegreya Sans.
Hình camera chuyển đen trắng để ngón màu son nổi lên. Đã nghĩ tới kiểu biển chỉ dẫn (xanh lá, chữ Barlow) và bỏ vì không liên quan gì tới logo.

## 31/12/2026: chưa thay luật chạm bằng CUSUM, HMM hay hồi quy logistic

Câu hỏi: có thuật toán nào biến landmark thành thao tác nhanh và đúng hơn không. Đo trên 33 bản ghi, 965 cú chạm, chấm chéo theo bản ghi, ở cùng số lần nhầm rõ:

| | bắt được | trễ p50 |
|---|---|---|
| **luật hiện tại** | 79,1% | 37 ms |
| logistic, hai khung hình liền | 82,5%, hơn 3,4 điểm % (0,5 tới 6,5) | 68 ms |
| HMM hai trạng thái | 81,5%, chưa phân biệt được với luật | 68 ms |
| CUSUM | 58,3% | 168 ms |

Lúc nhả thì không cách nào nhanh hơn luật. Ba engine chỉ tốn 0,004 ms mỗi khung hình, nên đổi thuật toán không làm app nhẹ hơn. Bài báo và cách chạy lại: `tooling/research/sequential/report.md`.

Bài mẫu đầu tiên (31/12/2026, 122 cú khép ngón trong 29 đề chạm): luật bắt 84,4%, 0 nhầm; hồi quy logistic hai khung hình bắt 74,6%, 3 nhầm. Kém 9,8 điểm, khoảng 95% từ −15,6 tới −4,1, tính như các cú độc lập dù cùng một buổi. Vậy **giữ luật**, chỗ hơn trên nhãn hình học không lặp lại trên nhãn thật.

**Xem lại khi** bài mẫu ở những buổi khác cho kết quả ngược lại: chạy hai lệnh cuối `measuring.md`, chỉ đổi khi bản logistic hơn luật từ 5 điểm % mà không nhầm nhiều hơn.

## 31/12/2026: vừa di vừa bấm thì ngón co xuống không kéo con trỏ nữa

Người dùng báo: đang di chuột mà bấm luôn thì con trỏ hay tụt xuống. Điểm dẫn trượt về đầu ngón trỏ trong lúc tay đi, nên ngón co xuống để bấm là kéo con trỏ theo, tay đi càng nhanh càng tụt nhiều.
Giờ ngón trỏ lại gần ngón cái quá `CLOSING_PALMS` so với chỗ xa nhất trong `TRAIL_MS` thì điểm dẫn đứng yên, con trỏ chỉ đi theo bàn tay. Thước "tụt xuống khi vừa di vừa bấm" thêm cùng đợt, vì "bấm lệch" chỉ tính lúc tay yên.

| p50 và p95 | trước | nay |
|---|---|---|
| tụt xuống khi vừa di vừa bấm, 92 cú | 21 và 309 px | 6 và 155 px |
| bấm lệch chỗ đang ngắm | 1,2 và 64 px | 1,2 và 53 px |
| trôi sau khi nhả | 0 và 24 px | 0 và 16 px |
| `aiming.mjs`, hai lần đổi mẫu, trung bình | 2158 và 2105 ms | 2151 và 2075 ms |

Các cú bấm, cuộn, chọn ứng dụng trên bản ghi giữ nguyên, không mất không thêm. Phần tụt còn lại có cả lúc bàn tay thật sự đi xuống. Ngưỡng 0,03 tới 0,08 cho độ tụt như nhau.

**Xem lại khi** vẫn thấy tụt (đo xem do ngón hay do cả bàn tay), hoặc con trỏ đi ngắn hơn khi xoay cổ tay mà ngón cái để gần ngón trỏ (tăng `CLOSING_PALMS`).

## 31/12/2026: trạng thái nằm cạnh con trỏ, không đổi con trỏ của máy

Người dùng muốn thấy thao tác ngay ở con trỏ thay vì trên đầu màn hình. Không đổi hẳn hình con trỏ của máy: GNOME chỉ cho đổi cả bộ và mỗi ứng dụng tự chọn hình; Windows đổi được nhưng app bị giết
là con trỏ lạ ở lại; macOS không có cách chính thức. Nên dùng một cửa sổ nhỏ trong suốt, chuột bấm xuyên qua, đi theo con trỏ mỗi 16 ms.
Đo bằng ca `badge` của e2e, từ con trỏ tới cạnh gần nhất của dấu: X11 giữa 28, p90 29, xa nhất 51 px; Wayland 28, 28, 44 px (đứng yên là 28).

Wayland không cho đọc con trỏ thật: ở đó dấu theo chỗ app vừa đưa con trỏ tới (`lastSent`), nên lúc dùng chuột thường nó đứng yên.

**Xem lại khi** dấu bị thấy là chạy sau con trỏ, hay làm máy nặng thêm: tăng `FOLLOW_MS` thì nhẹ hơn nhưng trễ hơn.

## 31/12/2026: cuộn bằng ngón cái, không chụm ba ngón nữa

Người dùng yêu cầu, sau khi thử cả hai kiểu chụm ba ngón: cần gạt (vuốt 0,17 lòng bàn tay chỉ ra 0,1 nấc) và trang đi theo tay (9 trong 16 lần vuốt bị bỏ, vì cú chụm hay bị ngờ là vô tình).
Nay nắm tay, chìa ngón cái, khựng một nhịp rồi lắc cổ tay. Chụm ba ngón chỉ còn đóng ứng dụng.

Bốn thứ sai ở bản đầu, tìm ra từ bản ghi người dùng thử ngay sau đó (19-34 tới 19-43):

| | bản đầu | nay |
|---|---|---|
| ngón nghiêng tối đa mà vẫn nhận | 50°, nhiều quãng 10 giây không nhận lần nào | 90°: tay thật nghiêng 50–82° |
| một cú vuốt nửa lòng bàn tay | 50–115 nấc | 5–20 nấc |
| đo quãng vuốt ở | khớp nắm tay (hợp với tay ảo) | đầu ngón cái: tay thật khớp chỉ đi 0,06–0,2 còn đầu ngón đi 0,5–1,2 |
| vuốt cú tiếp theo | chờ lại 1 giây | cùng chiều thì ngay, đổi chiều thì dừng 0,45 giây |

`SWIPE.turnMs` là 450 vì trong bản ghi 19-43, đưa ngón về bắt đầu 70–475 ms sau cú vuốt, còn trước một cú vuốt mới tay thường nghỉ từ 470 ms trở lên. Chưa có bản ghi nào cố ý đổi chiều liên tục. Thử giữ chiều cũ tới khi đưa ngón về xong thì ba cú vuốt lên
liền nhau bị hiểu thành vuốt xuống. 

Nhịp chờ đầu tiên ban đầu là 1 giây theo ý người dùng, thử xong thì họ xin còn 0,2 giây. Đo trên 490 bản ghi cũ (không bản nào cố ý chìa ngón cái) và các bản có vuốt:

| `armMs`, `settleMs` | 1000, 200 | 200, 200 | **200, 120** | 200, 60 |
|---|---|---|---|---|
| từ lúc chìa ngón tới lúc bắt được, giữa và p90 (ms) | 1482, 2933 | 673, 2871 | **440, 1046** | 340, 670 |
| cuộn nhầm trên bản ghi cũ | 1 lần, 3,7 nấc | 1 lần, 20 nấc | **2 lần, 22 nấc** | 3 lần, 23 nấc |

Chụm ba ngón mà đã kéo đi thì giữ bao lâu cũng không đóng ứng dụng, vì tay còn quen kiểu cuộn cũ.

**Bung tay chọn ứng dụng xong thì bỏ các cú chạm trong 0,35 giây kể từ lúc tay thôi xoè.** Người dùng xin 0,2 giây; tính từ lúc mở chỗ chọn thì không chặn được cú nào (sớm nhất 404 ms),
tính từ lúc thôi xoè thì 0,2 chặn 2 và 0,35 chặn cả 6 cú dính trong 51 lần bung, chưa đụng cú có chủ ý nào (từ 435 ms).

**Xem lại khi** có người khác dùng (mọi ngưỡng đo trên một bàn tay), hoặc trang tự cuộn lúc không định vuốt: khi đó nâng `settleMs` trước.

## 31/12/2026: kéo lâu ngón lỏng dần thì không coi là thả

Trong 122 lần kéo, gần như lần nào cũng kết thúc lúc tay đứng yên và ngón bật hẳn ra, tức là thả có chủ ý. Có 3 lần rơi giữa chừng vì khoảng cách trôi từ 0,30 lên 0,36 rất chậm;
2 lần trong đó người dùng chạm lại sau 0,2 và 0,3 giây. Nay đang giữ mà ngón không bật ra (`rise` trong 400 ms) thì phải xa tới `OPENING.drifted` mới là thả: cả 3 lần liền mạch, 119 lần kia y nguyên.
Bản đầu chỉ nâng ngưỡng `wide` lên 0,42 thì có một lần thả thật bị kẹt thêm 3,5 giây.

**Đã thử rồi bỏ: tay đang yên mà chạm rồi đưa đi ngay thì thành kéo.** Tưởng là lỗi hay gặp nhất (55 cú bị bỏ vì tay đi nhanh), nhưng soi từng cú thì phần lớn là tay đã lao đi từ trước khi chạm.
Cho qua thì thêm 5 lần kéo: chừng 3 lần đúng ý, 1 lần kéo nhầm 398 px lúc hạ tay.

## 31/12/2026: trên Linux vẽ cửa sổ bằng CPU, vì vẽ qua GPU làm phần nhận tay đứng hình

Người dùng bấm "Vừa bị sai" lúc app đứng. Bản ghi 17-53 và 18-26: mỗi khung hình mất chừng 1.020 ms, kéo dài khoảng 4 phút mỗi lần. XWayland giữ mỗi lần vẽ của cửa sổ bị che
1 giây, mà phần nhận tay dùng chung tiến trình GPU. Cờ `disable-gpu-vsync` đã có sẵn trong cả hai lần đó mà vẫn đứng, nên thay bằng `disable-gpu-compositing`.

| Rig Wayland, khung hình mỗi giây | không cờ | `disable-gpu-vsync` | `disable-gpu-compositing` |
|---|---|---|---|
| bị ứng dụng khác che kín | 0,7 | 30 | 30 |
| ở không gian làm việc khác | 0,5 | 30 | 30 |
| ứng dụng toàn màn đè lên | 0,3 | 30 | 30 |
| nhận diện lúc cửa sổ đang hiện, p50 | 17 ms | 18 ms | 19 ms |
| CPU, phần trăm cả máy | | 4 | 5 |

Rig chưa tái hiện được lần đứng còn sót khi đã có `disable-gpu-vsync`, nên bằng chứng cuối cùng là bản ghi của người dùng. Ca e2e canh lỗi này là `covered`.

**Xem lại khi** `analyze.mjs` vẫn báo "đứng hình" ở những khung hình khoảng 1.020 ms.

## 31/12/2026: thử cho cú chụm bị ngờ được tính lại, rồi bỏ

Cú chụm ba lúc cổ tay đang lật thì bị bỏ cho tới khi mở ngón ra. Đã thử chờ tay yên rồi tính lại: cần ba luật mới, mà mọi bản ghi từ 13-38 cho ra y hệt (chọn ứng dụng 9,
đóng 6, cuộn 51). Thiếu một trong ba luật thì lại thêm cuộn nhầm. Không đáng.

Cùng đợt: bốn file test cũ, `score.mjs`, `analyze.mjs` và `check.mjs` viết lại theo cử chỉ hiện tại. Bộ chấm có 92 cú tay thật đã soi từng khung hình (`score/labels.json`), engine đúng 91.

## 31/12/2026: không tự phóng to bàn tay

MediaPipe đã tự cắt vùng tay rồi đưa về 224 px, nên phóng to ảnh trước khi đưa vào không thêm chi tiết nào. Trên 88.729 khung hình thật, vùng cắt rộng 390 px ở giữa.
Xin camera hình nét hơn thì có ích, nhất là khi tay ở xa: 1920×1080 thấy tay 78% so với 44% ở 1280×720, đầu ngón rung ít hơn chừng một phần ba. Vì vậy có cài đặt Độ nét, số đo ở `vision.md`.
Kết luận trước đây "hình gốc vốn đã nét hơn mức model dùng nên nét thêm cũng vậy" là sai.

**Xem lại khi** đã bật Độ nét Vừa mà tay ở xa vẫn rung.

## 31/12/2026: bung cả bàn tay để chọn ứng dụng, chụm giữ để đóng ứng dụng

Người dùng yêu cầu. Trước đó chụm ba ngón giữ 2 giây là chọn ứng dụng. Giờ giữ 2 giây là Alt+F4 (Cmd+Q trên macOS), còn bung tay là phím Win.

Bung là đi từ ngón co (`BURST.closed`) tới xoè hết cỡ (`SPLAY`) trong 700 ms. Người dùng bung ngay từ thế chụm ba, nên không bắt nắm tay trước. Cú chạm vừa làm xong việc
(bấm, kéo, cuộn, đóng ứng dụng) thì nửa giây sau khi nhả không tính là bung: `LETTING_GO_MS` trong `interaction.ts`.

| | Số đo |
|---|---|
| 5 lần bung thật liên tiếp, bản ghi 17-53-03 giây 219–227 | bắt 4. Cú sót: chụm bị hiểu là đè chuột trái, nên lúc mở tay chỉ nhả chuột |
| các bản ghi từ 13-38 tới 17-37, chưa có cử chỉ này | 4 lần tự ra, trong đó 13-38 giây 72,7 là model đoán loạn |
| đầu ngón cái tới đầu ngón út, theo lòng bàn tay | tay thả lỏng 0,7–1,0; bung thật 1,33–1,50; ngưỡng 1,3. Ngưỡng 1,2 thêm một ca nhầm, không thêm ca đúng |
| chụm giữ đủ 2 giây trong mọi bản ghi | 6 lần, hồi đó là để chọn ứng dụng |

**Xem lại khi** người dùng nói tự nhiên hiện chỗ chọn ứng dụng (tăng `SPLAY.thumb`), bung mà không ra (giảm nó), hoặc đóng nhầm ứng dụng vì dừng lâu trước khi cuộn (tăng `CLOSE_HOLD_MS`).

## 31/12/2026: chỉ cần ngón trỏ thẳng là dẫn con trỏ, và con trỏ đi theo đầu ngón

Thế dẫn: ngón trỏ lệch hướng bàn tay không quá `bend` độ, và từ gốc tới đầu ngón đủ dài so với tổng ba đốt (`POINTING` trong `gesture.ts`). Tổng ba đốt học lúc ngón thẳng rồi giữ
cố định, nên ngón co mà đầu ngón vẫn thẳng hàng thì không dẫn. Ngón giữa ra sao cũng được. Thay cho thế khép sát hai ngón, vốn chỉ sống vài giờ.

| Chiều dài ngón, bản ghi 17-37 | dẫn khi tay đi | đứt quãng mỗi phút | khung hình ngón co mà vẫn dẫn |
|---|---|---|---|
| đo lại từng khung, 0,90 và 0,84 | 91% | 2,4 | 29 |
| cố định, 0,90 và 0,84 | 86% | 1,6 | 11 |
| **cố định, 0,88 và 0,82** | 87% | 1,6 | 14 |
| cố định, 0,86 và 0,80 | 89% | 1,6 | 21 |

Con trỏ dẫn bằng tâm bàn tay cộng một đoạn (`lead`) trượt dần ra đầu ngón, chỉ trượt trong lúc tay đi (`LEAD_PALMS`). Tay yên thì ngón run hay co lại để bấm không kéo con trỏ.
Số từ `pointer.mjs`, p50 và p95, mọi bản ghi từ 13-38. Hàng đầu dùng luật thế tay cũ, nên chỉ so gần đúng với các hàng sau:

| | bấm lệch | trôi sau khi nhả | lắc khi tay yên |
|---|---|---|---|
| mốc cũ, theo tâm bàn tay | 0,9 và 58 px | 18 và 137 px | 15 và 70 px |
| `LEAD_PALMS` 0,2 | 0 và 78 | 0 và 20 | 8,4 và 32 |
| **0,3** | 0 và 75 | 0 và 17 | 8,2 và 33 |
| 0,4 | 0 và 75 | 0 và 15 | 8,1 và 29 |
| không dùng đầu ngón | 0 và 78 | 0 và 6 | 7,4 và 29 |

Đã bỏ: dẫn thẳng bằng đầu ngón (lắc 31 và 158 px), trộn cố định 30% hay 50% (12 và 17 px), mũi kiếm ảo dựng từ trục bàn tay (lắc khi kéo thêm 30–100%).

Đổi điểm dẫn thì tầm tay đã hiệu chỉnh trước đó hết khớp: người dùng phải hiệu chỉnh lại. Hiệu chỉnh nay đo đúng điểm mà con trỏ đi theo.

**Xem lại khi** con trỏ đi lúc không muốn vì bàn tay mở cũng có ngón trỏ thẳng (giảm `bend`), hoặc hay đứt lúc đang dẫn (nới `POINTING.stay`).

## 31/12/2026: người dùng thường tải bộ cài, không clone

README dẫn thẳng tới `releases/latest/download/<file>`, nên tên file bộ cài không có số phiên bản. Số phiên bản lấy từ tag lúc dựng. `release.yml` cài và mở thử đúng bản vừa dựng
trên từng hệ điều hành trước khi đưa lên bản nháp. Không làm tự cập nhật: app đã hứa không gọi mạng, cập nhật là tải file mới cài đè.

`.exe` dựng chéo trên Linux: app đã đóng gói nạp và thoát sạch trong Wine 9, còn bước cài thì Wine dừng với mã 2. Trên máy Windows của GitHub thì cài và mở được, nên đó là chuyện của Wine.

Icon app cắt từ `app/build/logo.png` bằng `app/scripts/icons.cjs`. Icon khay giữ hình cũ: logo nhoè ở 32 px, và màu của icon khay báo trạng thái.

**Xem lại khi** có chứng chỉ ký app để bỏ cảnh báo của Windows và macOS.

## 31/12/2026: một script Node để cài và mở app trên cả ba hệ điều hành

`installs/run.mjs` thay phần việc của `run.sh`; `installs/update.mjs` là git pull rồi `run.mjs --install-only`. Lý do: Windows không có bash, và bash 3.2 của macOS báo lỗi khi `run-prod.sh`
dùng mảng rỗng cùng `set -u`. Ubuntu 23.10 trở lên chặn sandbox của Electron chạy từ `node_modules`: `run.mjs` cấp quyền cho `chrome-sandbox` bằng sudo, không dùng `--no-sandbox`.

Clone sạch trong rig X11: lần đầu 61 giây, lần sau 4 giây. Nhánh sandbox mới thử bằng sudo giả. Windows và macOS: cài và mở được trên máy của GitHub (`.github/workflows/ci.yml`), chưa ai điều khiển bằng tay thật.

**Xem lại khi** CI đỏ ở một hệ điều hành, hoặc Electron tự lo được sandbox trên Ubuntu.

## 30/12/2026: con trỏ ở yên chỗ nó đứng, và chỉ đi khi tay đi

Trước đó giơ tay lên là con trỏ nhảy về chỗ nghỉ, và phần lệch được trả theo thời gian nên tay đã dừng con trỏ vẫn bò tiếp. Giờ phần lệch chỉ được trả trong lúc tay đi.
Cùng đợt: giữ con trỏ sau khi nhả (`HOLD`), lùi về sớm hơn khi khép chậm (`NOISE`), lọc ít hơn lúc tay nhanh (`FILTER`), vẽ đi trước một khung hình (`lookAhead`).

Bản đầu bị người dùng chê "không mượt và không chính xác", và đúng thế: phần lệch được trả cả lúc tay chậm nên con trỏ đi chệch hướng tay, và lúc chậm vẫn quá nhạy. Bản hai:
trả lệch chỉ khi tay nhanh, hệ số lúc chậm (`PRECISION.slowest`) 0,4 xuống 0,12, vùng chết 0,01 xuống 0,006, glide đổi từ chạy đều sang lò xo.

| | Trước | Bản đầu | Bản hai |
|---|---|---|---|
| `aiming.mjs`, bốn lần đổi mẫu: tới đích, trung bình | 2168 ms | 2246 ms | 1566 ms |
| riêng đích 24 px | 3124 ms | 3343 ms | 1976 ms |
| lắc khi tay yên, p50 và p95 | 17 và 67 px | 10 và 53 px | 7 và 30 px |
| bấm lệch chỗ đang ngắm, p95 | 97 px | 38 px | 29 px |
| trôi trong nửa giây sau khi nhả, p95 | 168 px | 54 px | 36 px |
| con trỏ đi sau tay, p50 và p95 | 105 và 158 ms | 68 và 124 ms | 69 và 116 ms |
| đứng khựng giữa đường, phần thời gian, p50 | 9% | 14% | 7% |
| tay đi hết màn, ngang và dọc | 1,44 và 0,56 lòng bàn tay | 1,39 và 0,51 | **1,49 và 0,56** |

Các dòng của cột "Trước" lấy từ lần đo sớm hơn cùng ngày, ít bản ghi hơn một chút, trừ hai dòng `aiming.mjs` và dòng khựng.

Đã thử mà bỏ:

| Thử | Vì sao bỏ |
|---|---|
| đoán trước ngay trong bộ lọc, theo vận tốc | trễ còn 57 ms nhưng rung bị phóng to, con trỏ hay đi ngược hướng tay |
| đi trước 1,5 tới 2 khung hình | tay dừng thì lố tới 38 px |
| bỏ hẳn đi trước | trễ p50 88 ms, tới đích chậm hơn 5% |
| dẫn bằng đầu ngón trỏ, hoặc cả ngón trỏ | nhiễu trên quãng đi được còn cao hơn, và lúc chụm nó bị kéo đi gấp 4 tới 7 lần: bấm lệch p95 358 tới 589 px |
| dẫn bằng gốc và đốt giữa ngón trỏ, ngón giữa | nhiễu ngang tâm bàn tay nhưng chụm kéo đi nhiều hơn: đích 24 px 2521 ms so với 1935 ms |
| lọc nhiều hơn hay ít hơn (`beta` 4 và 9) | không khác quá sai số |
| đổi `DEFAULT_RANGE` | lệch tầm tay đo được của người dùng dưới 8% |

**Xem lại khi** người dùng nói con trỏ ì hay phải với tay (giảm `PRECISION.fullSpeed`), dính sau khi bấm (giảm `HOLD`), chạy vọt sau khi nghỉ (giảm `CATCH_UP.fastest`). Phần trả lệch đã đổi ngày 31/12.
Dẫn bằng cổ tay, gốc ngón cái, gốc trỏ, gốc giữa thì `aiming.mjs` nhanh hơn 2–5%, sát sai số, nên chưa đổi.

## 30/12/2026: chưa chuyển sang Rust

Câu hỏi: viết lại app bằng Rust có mượt hơn, nhanh hơn không. Kết luận: không. Phần viết bằng TypeScript gần như không tốn thời gian,
còn phần tốn thời gian (camera, model) thì không phải TypeScript.

| Đo | Kết quả |
|---|---|
| model nhận diện, 108 nghìn khung hình thật, p50 và p95 | 19,8 và 30,8 ms |
| `gesture` + `pointer` + `action` chạy lại trên cùng bản ghi, p50 và p95 | 0,018 và 0,049 ms |
| cùng ba engine đó trong app thật ở desktop ảo, p50 | 0,16 ms, trên tổng trễ xử lý 15 ms |
| app thật khi nghỉ | 198 MB, CPU 0% |
| app thật khi nhận tay | 598 MB (cửa sổ vision 286 MB), CPU 41% một nhân |

Thứ Rust có thể bớt là RAM và dung lượng cài (riêng Electron 273 MB), với giá là phải thay cả đường camera và model. Bớt được bao nhiêu thì chưa đo.
`rust-anything worth-it` báo trần 2,02 lần, nhưng đó là trần của script đo (giải nén, đọc bản ghi), không phải của app.

**Xem lại khi** RAM hay dung lượng cài thành vấn đề thật, hoặc ba engine vượt 2 ms mỗi khung hình. Lúc đó thử riêng `vision` chạy native trước,
so mili giây và độ chính xác, rồi mới tính tới phần còn lại. Đo lại: `tooling/research/rust/engine-cost.mjs` và `app-cost.mjs`.

## 30/12/2026: mặc định là nắm hờ và búng ngón, thay cho chạm ngón cái

Người dùng đề xuất. Nắm hờ là lúc rê chuột, búng một ngón ra là việc của ngón đó, để ngón duỗi là đè, co lại là nhả. Kiểu chạm vẫn chọn lại được ở “Kiểu tay”.
Ngón áp út khó búng riêng nên giữ việc ít dùng (quay lại), ngón út đổi ứng dụng.

Luật nằm ở `engines/gesture/flick.ts`: so với chính bàn tay ngay trước cú búng, không dùng ngưỡng “đã nắm” tuyệt đối, vì ngưỡng đó bỏ sót áp út, giữa và mọi góc nằm.

| Đo trên | Kết quả |
|---|---|
| Tay ảo, tay dựng | 36/36 đúng cho từng ngón |
| Tay ảo, nằm 45° và 60° | 3/3 đúng cho từng ngón, và 0/3: không nhận gì, cũng không lần nào ra ngón khác |
| Trễ từ lúc ngón bắt đầu duỗi, p50 | trỏ 98 ms, ngón khác 124 ms |
| Trễ từ lúc co ngón tới lúc nhả | 99 ms |

Nhãn `Closed_Fist` không được dùng để ngừng con trỏ ở kiểu này: trong bản ghi 14-11-36 bản cũ ngừng con trỏ 17 lần trong 30 giây vì coi nắm hờ là nắm đấm.
`PRECISION` cũng về lại 0,4/0,15/0,9/0,2/0,5: bản chậm hơn ghi ở mục dưới làm tầm tay nhỏ không tới được góc màn, hụt 121–124 px.

Lần dùng thật đầu tiên (bản ghi 14-16-23, 85 giây): bấm trái 16, double click 2, chuột phải 1, đổi ứng dụng 1, con trỏ ngừng vì nắm tay 1 lần.
Chưa đối chiếu với ý định của người dùng nên chưa biết sót hay nhầm bao nhiêu. **Xem lại khi** họ báo ngón nào hay trượt: chỉnh `SHARE` và `FLICK.rise` theo bản ghi.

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
