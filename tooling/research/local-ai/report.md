# Có nên thêm model AI local nhỏ không?

**Chưa nên, ở cả ba việc (nhận cú chạm, đoán trước, hiểu ý định).** Với dữ liệu đang có, model nhỏ chỉ ngang luật hiện tại mà nhầm nhiều hơn và báo muộn hơn. Thứ thiếu là dữ liệu có nhãn thật, không phải tốc độ máy: model chỉ tốn 0,01-0,07 ms mỗi khung hình.

Số ở mục 1-3 chạy lại tối 30/12/2026 với engine lúc đó, trừ chỗ có ghi "bản engine trước".

## 1. Nhận cú chạm (ngón trỏ)
17 bản ghi, 35 phút có tay, 231 cú chạm chắc chắn. Mỗi bản được test bằng model chưa thấy nó. Mọi dòng ở cùng tổng số lần báo ngoài nhãn (tối đa 103). Ngưỡng model chọn ngay trên dữ liệu test, tức là đã ưu ái model.

| | Tham số | Bắt được | Nhầm rõ / phút | Báo ở chỗ mập mờ | Trễ p50 / p90 |
|---|---|---|---|---|---|
| **Luật hiện tại** | - | **177/231 (77%)** | **0,06** | 101 | **60 / 124 ms** |
| MLP, 400 ms đặc trưng | 9.285 | 182 (79%) | 0,23 | 91 | 100 / 242 ms |
| GRU 32 | 6.021 | 180 (78%) | 0,23 | 89 | 119 / 272 ms |
| MLP trên 21 điểm thô | 41.717 | 168 (73%) | 0,17 | 96 | 68 / 236 ms |

- MLP so với luật: chênh -6,7 tới +8,5 điểm % (khoảng 95%, lấy mẫu lại theo bản ghi), tức là không phân biệt được.
- Ghép "luật HOẶC MLP rất chắc (0,99)": thêm 21 cú, kèm 2 lần nhầm rõ và 11 lần mập mờ. Đáng để ý nhất trong các cách, nhưng phải nhìn từng ca trước khi tin.
- **Đường cong học còn dốc:** train bằng 2 / 4 / 8 / 16 bản ghi thì bắt được 35 / 59 / 68 / 80%. Đây là lý do nên xem lại khi có thêm dữ liệu.
- **Nhãn chỉ tin được một phần.** Nhãn suy từ hình học, nhìn cả trước lẫn sau, không nhìn engine, nhưng dùng chung khoảng cách ngón với luật. Xem hình 50 cú mà bản engine trước bỏ sót: khoảng 15 cú gõ thật, 15 không rõ, 20 không phải gõ (tay rung hoặc cả bàn tay khép). Vậy luật bắt thật khoảng 84-91%, cao hơn con số 77%.
- Ngón giữa / áp út / út chỉ có 10 / 18 / 4 nhãn: **không kết luận được gì**.
- Luật bỏ sót vì đâu (56 cú): 30 cú vì ngón chưa tách đủ xa, đủ lâu trước khi khép hoặc ngón khác cùng gập, 7 cú nhấp nhẹ mà khép quá 300 ms, 7 cú ngón trỏ cong từ trước, 12 cú vì lý do khác. Hướng sửa bằng luật nằm ở đầu `knowledge/gesture.md`.

## 2. Đoán trước cú bấm
- **Ghìm con trỏ:** ở cùng tổng lượng ghìm (khoảng 5,3%), độ lệch mô phỏng lúc bấm p50 / p75 là 0,04 / 0,10 lòng bàn tay với `closingLevel`, 0,10 / 0,22 với GRU. Model có báo sớm hơn (sớm ≥60 ms ở 37% số cú, so với 22%), nhưng ghìm cả lúc ngón trỏ chỉ nằm sát ngón cái.
- **Bấm sớm để giảm trễ:** sớm được 23% số cú thì bấm oan 5,3 lần/phút; sớm 3% thì 1,1 lần/phút. Không dùng được.
- Con trỏ thật lúc bấm chỉ lệch 8 / 26 / 132 px ở bản engine trước (p50 / 75 / 90, 106 cú đã nhắm yên), và lùi thêm 50-200 ms không giảm được p50. Số bây giờ thì xem `node tooling/score.mjs`.

## 3. Phân biệt ý định
- **Sắp vuốt:** ở cùng mức dừng con trỏ 12% số khung khác, `isPointing` nhận ra 77% số khung ngay trước cú vuốt, model 80%. Con trỏ thật vốn gần như không trôi trước cú vuốt (bản engine trước: p50 0 px, 42/55 cú dưới 25 px), nên người dùng không thấy khác. Nhãn vuốt lấy từ engine nên không biết được cú nào engine bỏ sót.
- **Tay vô tình lọt khung:** 139 lượt tay hiện ra, 41 lượt dưới 1 giây. Chỉ 9/347 lệnh rơi vào 0,5 s sau khi tay hiện ra hoặc 0,3 s trước khi tay biến mất.
- **Đang nghỉ / làm việc khác:** không có nhãn, không trả lời được.

## 4. Các lựa chọn khác
| | Hợp chạy mỗi khung? | License, cập nhật |
|---|---|---|
| [MediaPipe Model Maker](https://ai.google.dev/mediapipe/solutions/customization/gesture_recognizer) | Chạy được, nhưng train từ ảnh rời nên hợp thế tay tĩnh, không hợp cú gõ | Apache-2.0; [bản cuối 22/04/2024](https://pypi.org/project/mediapipe-model-maker/). Runtime vẫn sống ([1.5.0, 18/12/2026](https://pypi.org/project/mediapipe/)), app đã dùng ^1.5.0 |
| RTMPose tay qua [rtmlib](https://github.com/Tau-J/rtmlib) | Không tìm được số đo so với MediaPipe. Không cần: nhận diện mất 13 ms, camera mất 33-60 ms mỗi khung | Apache-2.0; 04/08/2026 |
| Model chuỗi nhỏ: [STMG](https://github.com/facebookresearch/stmg), [OMG-Bench](https://arxiv.org/abs/2512.16727) | Hợp. STMG đạt [95,1%](https://paper.nweon.com/15735) với 7 cử chỉ ngón cái, nhưng trên kính VR. OMG-Bench cần tới 13.948 mẫu cho 40 cử chỉ | STMG: MIT, 05/2024, không kèm model trong bài báo và không có pinch |
| Đoán điểm đến con trỏ | Không: [khoảng 21% trúng đích](https://cs.uwaterloo.ca/research/tr/2009/CS-2009-25.pdf) ở một kỹ thuật đời đầu | - |
| LLM/VLM local | Không: model 256M cần [0,42 s](https://huggingface.co/blog/openvino-vlm) trên CPU Intel mới ra token đầu, chậm hơn một khung hình 7-13 lần | - |

## 5. Nếu sau này dùng
- **Chỗ đặt:** trong engine gesture, thay phần ruột của `readTouch` (vẫn trả ngón nào, mức chạm). Chưa cần tạo interface trước.
- **Cách chạy:** TS thuần. MLP 36 KB, 10 µs mỗi khung (p99 16); GRU 24 KB, 72 µs (p99 187), chưa gồm dựng cửa sổ đặc trưng. Kết quả khớp torch. Không cần onnxruntime-node (MIT, 308 MB giải nén) hay LiteRT.js (Apache-2.0, 47 MB).
- **Dữ liệu cần thu:** app ra đề "chạm ngón X" rồi ghi, để nhãn đến từ đề bài chứ không từ hình học. Ước lượng của tôi: 4 ngón × 30 lần × 2 kiểu (mở rộng, nhấp nhẹ) × 2 mức sáng, khoảng 10-12 phút, cộng 10 phút tay làm việc khác. Dùng riêng thì một người là đủ, dùng chung thì cần 8-10 người.
- **Cá nhân hoá:** nên hiệu chỉnh vài ngưỡng cho từng người, không train model trên máy. Model ở đây vốn chỉ học từ một người mà vẫn chưa hơn luật.
- **Xem lại khi:** có khoảng 400 cú chạm nhãn thật, mỗi ngón ít nhất 100, và model hơn luật trên 5 điểm % ở cùng mức báo nhầm.

## Giới hạn
Một người dùng, một lần train cho mỗi model (một seed). Chưa chạy trong app, chưa đo pin. Hai bản ghi để riêng (7 cú): luật bắt 5, không nhầm rõ lần nào; MLP bắt 6, nhầm rõ 2 lần (ngưỡng 0,85), quá ít để kết luận. License và ngày lấy trực tiếp từ PyPI / npm / GitHub; số liệu trong các bài báo lấy từ tóm tắt tìm kiếm, chưa đọc toàn văn.

## Chạy lại
Trong thư mục này. Cần Python 3 và khoảng 1,2 GB cho PyTorch bản CPU. Mọi thứ sinh ra nằm ở `tooling/.cache/local-ai`, không theo git.

```bash
python3 -m venv ../../.cache/local-ai/venv && P=../../.cache/local-ai/venv/bin/python
$P -m pip install numpy pillow && $P -m pip install torch --index-url https://download.pytorch.org/whl/cpu
node dataset.mjs                                              # bản ghi ra đặc trưng, bằng engine hiện tại
for m in mlp gru raw; do for p in 0 1 2; do $P train.py $m $p 3 & done; wait; done      # 3-4 phút
$P equal.py                                                   # bảng ở mục 1: ở cùng mức báo nhầm thì ai bắt được nhiều hơn
```

Phần khác: `evaluate.py mlp gru raw`, `early.py`, `cost.py`, `intent.py`; `curve.py` sau khi train mlp thêm tham số .12, .25, .5; `export.py` rồi `node bench.mjs` (tốc độ);
`node missed.mjs` rồi `sheet.py` (vẽ những cú luật bỏ sót). Thử đổi ngưỡng của luật thì không cần gì ở đây, dùng `node tooling/score.mjs`.
`data/`, `*.pkl` và `missed*` chứa toạ độ tay của người dùng: chỉ để trên máy.
