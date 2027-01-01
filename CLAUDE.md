# Gesture Desktop Controller

App desktop (Electron) để điều khiển máy tính thật bằng bàn tay trước webcam. Mọi thứ xử lý ngay trên máy.

## Cốt lõi: thoải mái

Người dùng tựa lưng hoặc nằm, vừa thư giãn vừa thao tác máy nhẹ nhàng. Làm đúng mà gây mỏi thì vẫn là chưa đạt.

- Tay được tựa, kể cả khi nằm. Chỉ cổ tay và ngón cử động, biên độ nhỏ.
- Chạm khẽ là nhận. Không bắt giữ lâu, không bắt làm lại.
- Nghỉ lúc nào cũng được: nắm tay hay hạ tay xuống không sinh ra thao tác nào. Lúc một vòng đang mở cũng vậy: nắm hay hạ tay là thôi, chỉ cú bấm mới lấy ô đang sáng.
- Phải chọn giữa sót và nhầm thì chọn sót. Cú sót chỉ phải làm lại, cú nhầm có thể đóng mất thứ đang làm.

## Bản đồ

| Người dùng nói | Engine trong `app/src/engines/` | Đọc trước khi sửa |
|---|---|---|
| giật, fps thấp, tối là mất tay | `vision`: webcam ra landmark | `knowledge/vision.md` |
| chạm hụt, nhận nhầm, vuốt lạc, chống cằm mà bị bấm, cử chỉ riêng | `gesture`: landmark ra cử chỉ | `knowledge/gesture.md` |
| con trỏ rung, trễ, bấm lệch, phải với tay | `pointer`: chỗ bàn tay ra chỗ con trỏ | `knowledge/pointer.md` |
| cuộn gắt, kéo thả, double click, đổi app, thêm việc cho cử chỉ, vòng chọn nhanh, vòng chế độ | `action`: cử chỉ ra ý định, theo mapping | `knowledge/action.md` |
| phím kẹt, sai màn, xin quyền, Windows, macOS, Wayland | `device`: ý định ra hệ điều hành, và webcam | `knowledge/device.md` |
| giao diện, lời văn, màn hiệu chỉnh, dấu cạnh con trỏ, hình của các vòng | không phải engine: `app/src/renderer/` | `knowledge/ui.md` |

`engines/session.ts` ghép năm engine cho từng khung hình. `app/src/shared/` giữ kiểu dữ liệu, cấu hình, mapping mặc định, lời văn.
`app/src/main/` là cửa sổ, IPC, cài đặt, ghi dữ liệu. `app/src/renderer/` có `engine/` (cửa sổ ẩn chạy vision), `ui/`, `overlay/`.
`tooling/` là chỗ chấm điểm, desktop ảo, bàn tay ảo và bản ghi tay thật.

Trước khi đề xuất cách làm mới (thêm model AI, đổi thư viện, đổi thao tác): `knowledge/decisions.md` ghi thứ đã chọn và đã bỏ, kèm số đo.
Cách đo, số nào tin được tới đâu: `knowledge/measuring.md`.

## Sửa rồi chấm

```bash
node tooling/analyze.mjs                      # người dùng vừa chạy app và thấy sai: bản ghi mới nhất cho biết chuyện gì xảy ra
node tooling/score.mjs --save                 # lưu mốc TRƯỚC khi sửa dòng đầu tiên, sửa rồi thì không còn gì để so
node tooling/cues.mjs                         # người dùng vừa làm Ghi bài mẫu: engine đúng bao nhiêu đề, nhãn thật
node tooling/score.mjs                        # khoảng 15 giây: đúng, con trỏ, nhanh, so với mốc
node tooling/score.mjs --show right           # từng ca khác nhau, kèm ảnh; chưa sửa gì thì là mọi ca
node tooling/score.mjs --since 2026-12-30T13  # chỉ các lần dùng gần đây, theo đầu tên file trong recordings
node tooling/stress.mjs                       # khoảng 25 giây: hụt khung hình, rung, tay trái có làm ra việc nhầm không; "nhầm" và "kéo nhầm" phải là 0
npm --prefix app test -- tests/gesture.test.ts
npm --prefix app run typecheck && npm --prefix app test
npm --prefix tooling run e2e:x11              # app thật trong desktop ảo; có cả e2e:wayland
npm --prefix tooling run ui                   # mọi trạng thái giao diện, chụp ảnh lại
node tooling/check.mjs                        # tài liệu còn khớp code không: đổi mặc định, đổi tên file hay hằng số xong thì chạy
```

- Sửa `gesture`, `pointer`, `action`: score, stress và file test của phần đó, rồi typecheck và cả bộ test một lần ở cuối.
- Sửa `vision`, `device`, `main`: thêm e2e, vì unit test không thấy camera và hệ điều hành thật.
- Sửa giao diện: `ui`, rồi mở ảnh ra xem.
- Nâng Electron hay thư viện chạy trong app: cả hai e2e và `ui`. Unit test không mở Electron nên vẫn xanh dù app không lên được.
- Sửa đường nhả chuột và phím thì chạy các ca `loseHand emergency crash cameraLoss` tới khi chắc: hỏng chỗ này là chuột thật của người dùng bị kẹt.

Đổi ngưỡng, cách làm hay thư viện xong thì thêm một mục vào `knowledge/decisions.md`: đổi gì, vì sao, số trước và sau, khi nào xem lại.
Thiếu nó thì phiên sau sẽ thử lại đúng thứ đã thử.

## Giới hạn

- `node installs/run.mjs` (và `./installs/run.sh`, `./installs/run-prod.sh` gọi nó) điều khiển chuột thật của người đang ngồi máy, nên để họ tự chạy. Bạn kiểm bằng `tooling/rigs`.
- Làm ngay trong project này. Script thử, báo cáo, số đo cần giữ thì đặt ở `tooling/` hoặc `knowledge/`, không để ở thư mục tạm: người dùng đổi máy là mất, phải làm lại từ đầu.
- `tooling/recordings/` là toạ độ tay của người dùng. Chỉ đọc trên máy này, không gửi đi đâu, không commit.
- App không gọi mạng khi chạy: model và thư viện đóng kèm. Đây là lời hứa riêng tư với người dùng, và CSP trong `main/assets.ts` cũng chặn.
- Chỉ `InputController` được nhấn nút và phím, vì chỉ nó nhớ thứ đang giữ để nhả khi có sự cố.

## Chia việc cho agent

Mỗi engine một folder, ra ngoài chỉ qua `index.ts`, nên hai việc ở hai engine khác nhau giao cho hai agent được.
Việc phải đổi `shared/` hoặc `session.ts` thì làm xong phần đó rồi mới chia. Việc gọn trong một engine thì tự làm nhanh hơn.
Score và e2e đo thời gian thật, chạy cùng lúc thì số mili giây của cả hai đều hỏng.
