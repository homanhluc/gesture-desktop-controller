# Thuật toán nào biến landmark thành thao tác tốt hơn luật hiện tại?

**Chưa thuật toán nào đáng thay luật ngay.** Ứng viên tốt nhất trên bản ghi thật là hồi quy logistic trên số đo hình học, cộng xác nhận hai khung hình liền: ở cùng mức nhầm rõ
nó bắt thêm 3,4 điểm % cú chạm (khoảng 95%: +0,5 tới +6,5), nhưng trễ giữa thêm khoảng một khung hình. Muốn đi tiếp thì cần nhãn từ đề bài, không phải thuật toán phức tạp hơn.

## 1. Nghẽn không nằm ở tốc độ tính
| Chặng | p50 |
|---|---|
| chờ camera ra hình, đủ sáng và thiếu sáng (`knowledge/vision.md`) | 32 và 60 ms |
| MediaPipe | 18–22 ms |
| ba engine `gesture`, `pointer`, `action` cộng lại (`node tooling/score.mjs`) | 0,004 ms |
| ngón chạm rồi luật mới nhận ra; ngón mở rồi luật mới nhận ra (mục 2) | 37 và 36 ms |

Cú bấm nhanh gửi lúc ngón mở ra, nên nhận chạm sớm hơn không làm bấm nhanh hơn. Đổi thuật toán không tăng fps; mỗi khung hình chờ thêm để chắc thì tốn 33 ms ở 30 fps.

## 2. Đo trên bản ghi tay thật
33 bản ghi, 75 phút có tay, 965 cú chạm chắc chắn, 1537 chỗ mập mờ. Chấm chéo 5 phần theo bản ghi: hệ số và ngưỡng chỉ chọn trên bản ghi khác. Khoảng 95% lấy mẫu lại theo bản ghi.

**Lúc chạm, ngưỡng chọn để số lần nhầm rõ không hơn luật:**

| | Bắt được | So với luật, điểm % | Nhầm rõ | Mập mờ | Trễ p50 / p90 |
|---|---|---|---|---|---|
| **Luật hiện tại** | 763 (79,1%) | | 33 | 580 | **37 / 107 ms** |
| Logistic, từng khung hình | 649 (67,3%) | −11,8 (−17,4 tới −6,7) | 28 | 303 | 36 / 136 ms |
| **Logistic, hai khung hình liền** | 796 (82,5%) | **+3,4 (+0,5 tới +6,5)** | 32 | 476 | 68 / 136 ms |
| HMM hai trạng thái | 786 (81,5%) | +2,4 (−1,1 tới +5,8) | 30 | 441 | 68 / 138 ms |
| CUSUM | 563 (58,3%) | −20,7 (−27,0 tới −15,0) | 70 | 392 | 168 / 304 ms |

**Lúc nhả, 781 cú, cùng tỉ lệ nhả sớm:** không cách nào nhanh hơn luật. Trễ p50 của luật, từng khung hình và CUSUM đều 36 ms, HMM 63 ms, hai khung hình liền 68 ms.

- CUSUM tối ưu khi các mẫu độc lập và biết trước phân bố. Khung hình liền nhau thì phụ thuộc nhau, nên một chỗ model đoán lệch bị cộng dồn thành chứng cứ giả.
- Model chỉ có 21 hệ số, nên 965 cú là đủ để học; bản MLP và GRU trước đây có 6.000–9.000 tham số trên 231 cú (`../local-ai/report.md`).

## 3. Bài báo nói gì
Đã đọc phần kết quả trong toàn văn, trừ chỗ có ghi.

| Họ thuật toán | Bằng chứng | Áp vào đây |
|---|---|---|
| Phát hiện điểm đổi: CUSUM, Shiryaev ([Veeravalli & Banerjee](https://arxiv.org/abs/1210.5552)) | Chứng minh toán học: trễ nhỏ nhất ở mức báo nhầm cho trước, khi mẫu độc lập | Đã thử, CUSUM thua |
| HMM có ngưỡng thích nghi ([Lee & Kim, TPAMI 1999](https://compbio.fmph.uniba.sk/vyuka/gm/old/2010-02/handouts/Lee1999.pdf)) | Độ tin cậy 93,14%, nhưng chỉ 60 mẫu của một người | Đã thử bản hai trạng thái, ngang luật |
| Khớp mẫu DTW: [Jackknife, CHI 2017](https://par.nsf.gov/servlets/purl/10026269) | 2 mẫu mỗi cử chỉ, luồng liên tục Leap Motion: F1 93,8% với ngưỡng tự chọn | Không hợp cú chạm: tác giả nói chưa xử lý thế tay tĩnh. Hợp nếu cho người dùng tự đặt cử chỉ có đường đi |
| Mạng chuỗi: [Gesture Spotter, TVCG 2022](https://shawnshenjx.github.io/files/Gesture_Spotter.pdf) | SHREC'21: bắt 90,3%, nhầm 5,3%. Trên Online DHG báo khi cử chỉ đã đi 94% | Báo muộn, cần dữ liệu nhiều người |
| Mạng chuỗi cho vi cử chỉ: [OMG-Bench, CVPR 2026](https://arxiv.org/abs/2512.16727) | Bản tốt nhất bắt 89,2%, nhầm 0,22 mỗi cử chỉ, với 13.948 mẫu; STMG chỉ 73,1% trên bộ này | Loại cử chỉ gần nhất với app. Mức nhầm quá cao để điều khiển chuột |
| Cuộc thi [SHREC'21](https://arxiv.org/abs/2106.10980) | Đội thắng nhầm 6,6%, nhờ chỉ xét khi năng lượng cử động tăng; các đội khác 26–93% | Cổng chặn quan trọng hơn mạng. App đã có `isAccidental`, `isRushing` |
| Con trỏ lệch lúc bấm: [Wolf, CHI 2020](https://www.uni-ulm.de/fileadmin/website_uni_ulm/iui.inst.100/institut/mitarbeiterbereiche/wolf/HeisenbergCHI20.pdf), [Qiu 2026, bản thảo](https://arxiv.org/abs/2602.01061) | Bấm gây 30,45% lỗi trỏ (tay cầm VR). Tay không: lùi về một mốc cố định giảm lỗi 32,9% xuống 25,0%, bỏ phiếu 0,4 giây gần nhất xuống 10,4% | App đã lùi con trỏ (`settle.ts`). Bỏ phiếu cần biết các nút trên màn hình, app không biết |

Số giữa các bài không so trực tiếp được với bảng ở mục 2: khác cảm biến, khác cử chỉ, khác cách đếm nhầm.

## 4. Nên làm gì, theo thứ tự
1. **Thu nhãn thật:** app ra đề "chạm ngón X", "kéo", "hạ tay nghỉ" rồi ghi, 10–12 phút, từ 400 cú. Bộ 92 cú đã soi thì luật đúng 90, nên không còn chỗ để thấy cách mới tốt hơn.
2. **Chấm lại bảng trên bằng nhãn đó.** Bản logistic hai khung hình phải bắt hơn luật từ 5 điểm % mà không nhầm nhiều hơn thì mới thay ruột `touching` trong `touch.ts`.
3. **Muốn nhanh hơn thì tăng nhịp camera:** ở 60 fps, chờ thêm một khung hình tốn 17 ms thay vì 33 ms. Webcam đang dùng chỉ có 30.

Không nên: mạng nơ-ron lớn, CUSUM, LLM hay VLM.

## Giới hạn
- Nhãn suy từ hình học và dùng chung khoảng cách ngón với cả luật lẫn model, nên có thể ưu ái cả hai. Lần soi trước cho thấy nhiều cú "bị sót" không phải gõ thật.
- Tay của một người. Đã thử bốn cách ra quyết định và sửa phép đo vài lần trên cùng dữ liệu, nên +3,4 điểm % có thể hơi lạc quan.
- Chưa chạy cách nào trong app thật.

## Chạy lại
Cần Python 3 và numpy. `node export.mjs` rồi `python3 detect.py`, khoảng 1 phút rưỡi. File trung gian nằm ở `tooling/.cache/sequential`, không theo git.
