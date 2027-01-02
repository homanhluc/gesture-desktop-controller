# device: ý định ra hệ điều hành, và webcam

`InputController` là cổng duy nhất nhấn nút và phím. Mỗi hệ điều hành là một adapter trong `adapters.ts`, `x11.ts`, `portal.ts`, `win32.ts`, `darwin.ts`.

## Đã kiểm tới đâu

| Nền tảng | Cách gửi | Người dùng phải làm gì | Đã kiểm |
|---|---|---|---|
| Ubuntu, X11 | XTEST | không gì cả | e2e trong Xorg ảo, 3 màn |
| Ubuntu, GNOME Wayland | portal RemoteDesktop | hộp thoại: chọn mọi màn, bật Allow Remote Interaction, Share. Lần sau dùng lại token; token cũ thiếu màn đang cần thì hỏi lại | e2e trong GNOME 46 ảo, 3 màn |
| KDE và Wayland khác | cũng portal đó, nếu desktop có | như trên | **Not tested** |
| Windows | SendInput | không gì cả. Cửa sổ chạy quyền admin thì Windows chặn | **Not tested** với tay thật. Kính lúp và nhìn màn hình: đạt trên máy GitHub |
| macOS | CGEvent | cho phép Camera và Accessibility; tự động focus cần thêm Ghi màn hình, kính lúp cần bật phím tắt thu phóng | **Not tested** với tay thật. Nhìn màn hình: đạt trên máy GitHub. Kính lúp: mới thấy nó từ chối đúng lúc |
| bộ cài `.deb` | | | bản giải nén chạy e2e X11: 15/17 ca, hai ca `apps` và `close` còn chờ cử chỉ cũ |
| bộ cài `.exe`, `.dmg`; scale khác 100% | | | **Not tested** |

Kết quả e2e gần nhất ở `tooling/results/e2e-<rig>.json` (riêng từng máy, không commit). Biên dịch được không có nghĩa là chạy được:
giữ nguyên chữ Not tested cho tới khi có người thử trên máy thật.

## Đường nhả nút và phím

Kẹt một nút là người dùng mất quyền dùng chuột của chính họ, nên có nhiều lớp. Sửa một lớp thì vẫn phải còn đủ các lớp kia:

| Chuyện xảy ra | Ai nhả |
|---|---|
| mất tay quá 150 ms | engine `gesture` báo `isLost`, `action` buông thứ đang giữ |
| camera hoặc cửa sổ engine đứng 250 ms | `main/controller.ts` phát khung hình trống |
| tạm dừng, dừng (kể cả bằng phím tắt), đổi màn, đổi tầm tay, hiệu chỉnh, rút màn hình | `InputController.releaseAll()` |
| lệnh nhả cũng bị từ chối (Windows chặn lúc đang ở cửa sổ quyền admin) | `InputController` vẫn nhớ nút đó: canh chừng còn biết, bật lại thì nhả |
| gửi lệnh bị lỗi, lỗi không bắt được | `InputController` nhả rồi báo lỗi |
| app bị giết | X11, Windows, macOS: tiến trình canh chừng `guard.ts`. Wayland: đóng D-Bus là compositor tự nhả |

Canh chừng được báo **trước** khi nhấn và **sau** khi nhả, để không có khoảng hở nào nút đang giữ mà không ai biết.

## Bẫy đã gặp

- **Portal xử lý mỗi lời gọi ở một luồng riêng**, hai lệnh gửi liền nhau có thể tới ngược thứ tự. Đo 150 lần: di chuột rồi bấm đúng chỗ 0 lần, Ctrl+C đúng
  73 lần. Xếp hàng chờ nhau (`notify` trong `portal.ts`): 150 và 149. Lệnh mới nào cũng phải đi qua hàng đó.
- **Cuộn (`scroll`) chỉ dọc, tính bằng nấc con lăn, số dương là xuống.** X11 (XTEST chỉ có nút 4/5 nguyên nấc), Windows (120 đơn vị một nấc)
  và macOS (40 điểm ảnh một nấc) cộng dồn phần lẻ; portal gửi thẳng số lẻ, 10 đơn vị một nấc. Camera chỉ cho 30 lệnh mỗi giây nên `flow.ts` chia nhỏ mỗi 8 ms cho trang trôi liền.
- **Mở chỗ chọn ứng dụng (`openApps`) là một cú nhấn rồi nhả ngay**, không giữ phím nào: Super trên Linux và Windows, Ctrl+mũi tên lên trên macOS.
  Riêng GNOME trên Wayland thì mở thẳng Activities qua D-Bus (`OverviewActive`, `toggleOverview` trong `portal.ts`): GNOME không nhận Super lúc một menu trên thanh trên cùng đang mở. Không có dịch vụ đó thì gõ Super như cũ. Phiên X11 vẫn gõ Super nên vẫn vướng.
- **Đóng ứng dụng (`closeApp`) là tổ hợp phím của hệ điều hành**: Alt+F4, trên macOS là Cmd+Q. Nhấn lần lượt, nhả ngược lại, nhấn hỏng giữa chừng vẫn nhả đủ. Ứng dụng có việc chưa lưu thì tự nó hỏi lại.
  Nhấn lỗi giữa chừng vẫn phải gửi cú nhả. Trên macOS phím mũi tên kèm thêm cờ Fn như phím thật (**Not tested** trên máy thật).
- **Phím tắt tự gán (`keys`)** cũng nhấn rồi nhả ngay cả tổ hợp. Có phím không tra được mã thì không gửi gì, để không bấm một nửa. Trên X11, phím nhạc và âm lượng chỉ ra nếu bàn phím đang dùng có gán keysym đó.
  macOS không nhận phím nhạc gửi kiểu này nên nhóm Nhạc không hiện ở đó. Mã phím Windows và macOS **Not tested** trên máy thật.
- **Wayland không cho app đăng ký phím tắt toàn hệ thống.** App thêm phím vào cài đặt bàn phím của GNOME khi người dùng bấm nút, không tự làm.
- **Trên Wayland cửa sổ app chạy qua XWayland** (`--ozone-platform=x11`), vì chỉ ở đó nó mới tự đặt vị trí và nằm trên cùng được. Chuột vẫn đi qua portal.
  XWayland giữ mỗi lần vẽ của cửa sổ bị che 1 giây, nên trên Linux cửa sổ được vẽ bằng CPU (`disable-gpu-compositing`), nếu không phần nhận tay đứng theo.
- **Màn chưa được chia sẻ thì portal bỏ lệnh di mà vẫn nhận lệnh bấm**, nên cú bấm rơi ở màn cũ. Chọn đúng màn đó thì phiên coi như tạm dừng (`isTargetMissing` trong `main/controller.ts`); dùng mọi màn thì con trỏ không sang đó (`reachable`).
- **Mã quyền cũ của portal cấp lại y nguyên lần trước, kể cả khi màn đó đã rút.** Rút hết các màn từng chọn thì GNOME trả về không màn nào mà không hỏi gì. Dùng tiếp mã đó là bật lại bao nhiêu lần cũng hỏng, nên `portal.ts` bỏ mã và hỏi lại.
- **Windows chặn camera bằng công tắc quyền riêng tư** ("Camera access", "Let desktop apps access your camera"), không có hộp thoại nào để xin. App mở trang đó khi người dùng bấm nút, và cứ thử lại mỗi giây nên cho phép xong là camera lên.
- **Con trỏ thật trôi trước đích một chút** (`glide.ts`), nên lao vào mép là lọt quá mép 19 px, sang màn bên cạnh hay vào vùng trống giữa hai màn. Vì vậy `controller.ts` đưa kèm màn chứa đích để nó dừng ở mép.
- **Wayland không cho đọc vị trí chuột.** App chỉ biết con trỏ ở đâu lúc nó đi qua cửa sổ của app, còn lại tự nhớ chỗ mình vừa đặt.
- **Thông số webcam nằm trong chính camera**, app khác cũng chịu, và nó còn nguyên sau khi app bị giết. App ghi camera đã đổi vào một file để lần mở
  sau vẫn trả lại được (`restoreFrameRate`).
- **Ubuntu không báo khoá màn hình cho Electron**: khoá máy thì app không tự tắt camera, máy ngủ thì có. Chưa xử lý, hướng làm ở cuối `action.md`.
- **Đừng chạy AT-SPI (cây trợ năng) trên desktop thật.** 01/01/2027: một lệnh Python chỉ liệt kê ứng dụng và cửa sổ qua `Atspi.get_desktop(0)` làm GNOME Shell 46 segfault trong `libatk-bridge` sau 2 giây, cả phiên đăng nhập của người dùng sập theo.
  Cần thử thì chạy trong `tooling/rigs`. Chrome và IDE trên máy đó cũng chỉ trả về đúng một phần tử, không có nút nào để dò.
- **GNOME khởi động lại là đổi mã vào màn hình**, còn terminal mở từ trước vẫn giữ mã cũ: app chết ngay với "Invalid MIT-MAGIC-COOKIE-1". `installs/display.mjs` lấy mã của phiên đang chạy từ systemd.
- **Kính lúp (`lens.ts`) là kính lúp có sẵn của GNOME, bật bằng gsettings.** Một tiến trình `sh` tách riêng nhớ cài đặt cũ và trả lại khi app đóng stdin, nên app bị giết vẫn trả. Mất điện đúng lúc kính mở thì chưa trả được.
  Theo bàn phím và con trỏ chữ phải để `none`, vì hai thứ đó dùng AT-SPI.
- **Kính lúp của Windows và macOS (`magnifier.ts`) chạy trong tiến trình riêng `lensHost.ts`**, đường nối với app đứt là nó thu màn hình lại. Người dùng đang tự phóng to thì để nguyên.
  Windows: Magnification API, chỉ phóng đúng vùng được bảo nên phải tự dời theo con trỏ mỗi 10 ms. Cần app 64 bit.
  macOS: không có hàm nào để app phóng to, chỉ có phím tắt ⌥⌘8 và phải bật trước trong Trợ năng. Đây là chỗ duy nhất gửi phím ngoài `InputController`: nhấn rồi nhả ngay trong một lần gọi, không giữ gì.
  Máy từ chối thì `isLensRefused` trong `main/index.ts` coi như không có kính, để con trỏ không chậm lại vô ích.
- **Nhìn màn hình ở Windows, macOS và X11 (`main/shots.ts`) là chụp từng tấm bằng `desktopCapturer`**, 5 hình/giây, chỉ lúc tay đang ngắm. Ba màn trên X11: 48–62 ms một tấm. macOS chưa cho quyền thì chụp hỏng, 5 giây sau mới thử lại.
- **Thử hai thứ đó trên hệ điều hành thật: `tooling/native/run.mjs`**, CI chạy mỗi lần đẩy code. Nó phóng to màn hình thật, đừng chạy trên máy đang có người dùng.
- **`videorate` của GStreamer abort với luồng hình của GNOME** (assertion: hình không ghi dài bao lâu), thêm `do-timestamp` cũng vậy. `sight.ts` xin nhịp thẳng GNOME bằng `max-framerate`: 9,8 hình/giây, trễ chừng 70 ms, 4,5% một nhân khi màn hình đổi liên tục.
- **Hình màn hình có cả viền và dấu của chính app.** `marks` trong `windows.ts` là phần phải bỏ qua. Nó phủ tới sát mép vật thì vật bị thấy nhỏ đi 1 px mỗi vòng, viền co lại rồi nhảy.
