# Đã chọn gì, vì sao

Mục mới ghi lên đầu: đổi gì, vì sao, số trước và sau, khi nào xem lại. Số lấy từ `node tooling/score.mjs`, trừ khi ghi khác.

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

Bốn file test (gesture, interaction, landmarks, session) còn kiểm profile và thế tay đã bỏ nên đứng ngoài bước chặn phát hành, các test còn lại vẫn chặn.
`.exe` dựng chéo trên Linux: app đã đóng gói nạp và thoát sạch trong Wine 9, còn bước cài thì Wine dừng với mã 2, chưa rõ vì sao. Chờ máy Windows của CI trả lời.

Icon app cắt từ `app/build/logo.png` bằng `app/scripts/icons.cjs`. Icon khay giữ hình cũ: logo nhoè ở 32 px, và màu của icon khay báo trạng thái.

**Xem lại khi** bốn file test đã viết lại, hoặc có chứng chỉ ký app để bỏ cảnh báo của Windows và macOS.

## 31/12/2026: một script Node để cài và mở app trên cả ba hệ điều hành

`installs/run.mjs` thay phần việc của `run.sh`; `installs/update.mjs` là git pull rồi `run.mjs --install-only`. Lý do: Windows không có bash, và bash 3.2 của macOS báo lỗi khi `run-prod.sh`
dùng mảng rỗng cùng `set -u`. Ubuntu 23.10 trở lên chặn sandbox của Electron chạy từ `node_modules`: `run.mjs` cấp quyền cho `chrome-sandbox` bằng sudo, không dùng `--no-sandbox`.

Clone sạch trong rig X11: lần đầu 61 giây, lần sau 4 giây. Nhánh sandbox mới thử bằng sudo giả. Windows và macOS: **Not tested**, chờ `.github/workflows/ci.yml` chạy.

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

**Xem lại khi** người dùng nói con trỏ ì hay phải với tay (giảm `PRECISION.fullSpeed`), dính sau khi bấm (giảm `HOLD`), chạy vọt sau khi nghỉ (giảm `CATCH_UP.fastest`).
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
