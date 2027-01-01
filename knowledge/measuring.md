# Đo bằng gì, tin tới đâu

## Bộ chấm (`tooling/score.mjs`)

Chạy hai bản engine trên cùng dữ liệu rồi so. Không cần camera, không đụng desktop. Thước đo tính thẳng từ landmark chứ không mượn hàm của
engine, để sửa engine thì thước không xê dịch theo.

| Nguồn | Tốt để | Không nói được |
|---|---|---|
| tay ảo: 120 cảnh qua MediaPipe thật, 3 tốc độ, 30 và 17 fps | từng ngón chạm có ra đúng một việc không, nhận trễ bao lâu | bàn tay thật của người dùng |
| bản ghi tay thật, từ `2026-12-30T13-38` | việc lọt ra, con trỏ rung và lệch, từng cú khác mốc | cú nào là cố ý: chỉ 92 cú trong `score/labels.json` đã có người xem |

- Một hai cú đổi trên bản ghi là bình thường. Đọc cột mất và thêm, rồi `--show` để xem từng ca trước khi kết luận.
- Ca "thêm" chưa chắc là tốt: có thể là cú thật vừa bắt được, cũng có thể là nhầm. Nhìn đường khoảng cách ngón trong ảnh.
- Chữ V trong dữ liệu là để đóng ứng dụng, vì lúc ghi nó là như thế. `closingJobs` trong `score/replay.mjs` giữ nghĩa đó cho mọi bản engine. Các vòng có bài riêng: `tests/wheel.test.ts`, `tests/modes.test.ts` và `node tooling/research/cues/wheel.mjs`.
- Mili giây đổi theo việc khác đang chạy trên máy. Số lượng và khoảng cách thì chạy lại vẫn ra đúng như cũ.
- Các hàng "Con trỏ" lấy lòng bàn tay làm mốc, còn con trỏ nay theo đầu ngón. Ngón cố ý đi mà lòng bàn tay yên thì bị tính là lắc, trôi, tự đi. Sửa điểm dẫn thì đọc `research/feel/finger.mjs`, ở đó mốc là đầu ngón.
- **Mỏi tay không đo được.** Các số "thoải mái" chỉ là thứ thay thế. Đổi cách dùng tay thì nhờ người dùng thử vài phút rồi hỏi.

Hàng "đã soi từng khung hình" tách theo loại việc vì cộng lại thì đẹp hơn thật: 61 trong 92 nhãn là chụm ba hoặc không làm gì. Chưa có nhãn cho kéo, cuộn và đóng ứng dụng.

## Phá thử (`tooling/stress.mjs`)

Lấy từng cảnh tay ảo rồi bỏ lần lượt từng khung hình, bỏ hai khung liền, làm như không thấy tay, đọc nhầm tay trái phải, bỏ đều một trong năm, thêm rung. 104 nghìn biến thể, khoảng 25 giây.
Tay trái là ảnh lật của tay phải. Cột "nhầm", "kéo nhầm" và "kẹt nút" phải là 0; "sót" thì so với bản trước bằng `--base <app/src cũ>`.
Đây là 170 cảnh gốc nhân ra, không phải 104 nghìn người: nó nói lỗi có tồn tại không, không nói lỗi hay xảy ra tới đâu.

Đổi việc của cử chỉ thì sửa `EXPECTED` trong `score/acts.mjs` và nhãn trong `score/labels.json`, và chạy `node --test tooling/score/score.test.mjs` để chắc bộ chấm còn biết chê.

## Bản ghi (`tooling/recordings/`)

`./installs/run.sh` ghi mỗi lần chạy một file: toạ độ tay, phase, lệnh đã gửi, fps, độ sáng. Không có hình hay tiếng. Người dùng bấm "Vừa bị sai" thì có một
dòng `mark` ngay sau chuyện vừa xảy ra, nên hãy nhìn vài giây trước nó.

- App bị tắt đột ngột thì file cụt đuôi. Đọc bằng `Z_SYNC_FLUSH` như `score/replay.mjs`, `zcat` sẽ báo lỗi.
- `t` chạy lại từ 0 khi engine khởi động lại, nên so thời gian giữa hai đoạn phải dùng `at`.
- `config.version` dưới 3 là lúc con trỏ còn theo ngón trỏ: thế tay khác hẳn bây giờ. Bản 3 theo đầu ngón cái, từ bản 4 theo tâm bàn tay.
  Muốn chấm đúng thế tay bây giờ thì thêm `--since 2026-12-30T13-38`.
- Tất cả là tay của một người. Đừng suy ra cho mọi người.

## Bài mẫu: nhãn thật

Bật bằng `./installs/run.sh`, bấm **Ghi bài mẫu** rồi làm theo hình, khoảng một phút một lượt. Mỗi đề ghi thành một dòng `cue`, chuột nghỉ suốt lúc đó. Đây là nguồn duy nhất biết người dùng *định* làm gì, và có cả đề chống cằm, gãi đầu.
Các bộ chấm khác bỏ qua phần này.
Người dùng chạm 3–5 lần trong một đề và đổi tay sau đề khoảng 0,9 giây. Vì vậy chỉ chấm **đúng ngón hay không**, không chấm được một cú có bị đếm thành hai không.
Con số 0,9 giây là giả định, nên `cues.mjs` in cả điểm khi nó khác đi. Riêng chuột phải chạy từ 31% tới 69%, đừng coi đó là độ chính xác tuyệt đối. Dòng "đề nhầm" cho biết bao nhiêu đề đã ra đúng việc mà chỉ lẫn việc của đề sát cạnh.
Kéo phải có nhấn, đi từ 24 px và nhả. Lúc làm bài thì không thấy con trỏ, và người dùng hay vung tay liên tục, nên điểm kéo ở đây thấp hơn lúc dùng thật.

```bash
node tooling/cues.mjs                                    # engine hiện tại đúng, sót, nhầm bao nhiêu đề
node tooling/research/sequential/export.mjs              # rồi so luật chạm với hồi quy logistic trên chính các đề đó
python3 tooling/research/sequential/detect.py --cues
node tooling/research/cues/look.mjs                      # đề nào cũng sót: tay đã làm gì, có bị coi là đang bận không
```

## Desktop ảo (`npm --prefix tooling run e2e:x11`, `e2e:wayland`)

App thật, MediaPipe thật, video tay ảo thay webcam, và một ứng dụng GTK đứng ngoài ghi lại nó nhận được gì. Chạy vài ca: `-- basics apps`. Tên ca ở `e2e/cases.mjs`.
HOME, D-Bus và màn hình đều tách riêng, nên chạy được khi người dùng đang làm việc. Bỏ rig mà mở app thẳng là điều khiển chuột thật của họ.

- Wayland thoát mã 75 khi máy còn dưới 15 inotify instance: GNOME sẽ treo. Đợi hoặc nhờ người dùng đóng bớt IDE, đừng nâng giới hạn của hệ thống.
- Rig X11 không có GLX nên app ở đó chạy qua Vulkan, còn rig Wayland vẽ đúng đường của app thật. Mili giây ở đây gần với máy thật chứ không phải của máy thật.
- Kịch bản có tên trong `LEFT_HANDED` thì video là ảnh lật gương, nên MediaPipe thấy một bàn tay trái thật (`leftHand`).
- RAM, CPU, nhịp hình và độ trễ ở từng trạng thái: `tooling/rigs/wayland.sh node tooling/research/rust/app-cost.mjs`, khoảng hai phút, chạy một mình.
- Video được cất ở `tooling/.cache/videos`, tự quay lại khi kịch bản hoặc bàn tay ảo đổi.
- Bản build riêng ở `tooling/.cache/app`, nên không đè lên `app/out` mà người dùng đang chạy.
- Ca đo nhịp khung hình hỏng khi máy đang bận việc nặng. Chạy lại riêng ca đó lúc máy rảnh rồi mới coi là lỗi.
