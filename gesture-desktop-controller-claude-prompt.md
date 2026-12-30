# PROJECT PROMPT — GESTURE DESKTOP CONTROLLER

## Vai trò của bạn

Bạn là một senior desktop engineer kiêm software architect. Nhiệm vụ là phân tích, thiết kế và trực tiếp triển khai một ứng dụng desktop đa nền tảng cho phép điều khiển máy tính bằng cử chỉ tay thông qua webcam.

Hãy làm việc trên repository hiện có nếu được cung cấp. Không tự ý phá bỏ cấu trúc hoặc thay đổi stack đang hoạt động khi chưa có lý do kỹ thuật rõ ràng. Nếu chưa có repository, hãy khởi tạo một project có kiến trúc phù hợp.

Đây là yêu cầu xây dựng **sản phẩm có thể cài đặt và điều khiển desktop thật**, không phải bản demo nhận diện tay trong trình duyệt, mockup giao diện hay prototype chỉ chạy bên trong cửa sổ ứng dụng.

---

# 1. Tầm nhìn sản phẩm

Xây dựng ứng dụng **Gesture Desktop Controller**: sử dụng camera tích hợp hoặc webcam ngoài để nhận diện bàn tay theo thời gian thực, sau đó chuyển cử chỉ và chuyển động tay thành thao tác chuột, bàn phím và điều khiển media trên toàn hệ điều hành.

Ứng dụng phải hướng đến trải nghiệm tự nhiên: người dùng ngồi trước máy tính, đặt tay trong vùng camera quan sát và có thể điều khiển con trỏ, click, kéo thả, cuộn trang, chuyển slide hoặc điều khiển media mà không cần cầm chuột.

## Nền tảng bắt buộc

- Windows 10/11.
- macOS: hỗ trợ các phiên bản và kiến trúc CPU được xác định rõ trong kế hoạch phát hành.
- Ubuntu Linux: phải đánh giá và phân biệt khả năng trên X11 và Wayland.
- Hỗ trợ máy tính có 1, 2, 3 hoặc nhiều màn hình. Mục tiêu nghiệm thu tối thiểu là cấu hình 3 màn hình hoạt động thực tế.

Ứng dụng phải hoạt động local-first và có thể sử dụng sau khi cài đặt mà không cần kết nối internet, ngoại trừ việc tải/cập nhật ứng dụng hoặc model khi người dùng chủ động thực hiện.

---

# 2. Nguyên tắc sản phẩm

1. **Điều khiển desktop thật:** thao tác chuột và bàn phím phải có hiệu lực bên ngoài cửa sổ ứng dụng, trong phạm vi quyền hệ điều hành cho phép.
2. **Multi-monitor là tính năng lõi:** không được thiết kế hệ thống dựa trên giả định chỉ có một màn hình.
3. **Local processing:** hình ảnh camera và dữ liệu landmark được xử lý trên máy người dùng.
4. **Safety first:** ưu tiên tránh click, drag hoặc phím bấm ngoài ý muốn hơn việc nhận diện thật nhiều cử chỉ.
5. **Tách biệt nền tảng:** logic nhận diện và logic cử chỉ dùng chung; thao tác native với chuột, bàn phím, màn hình và quyền hệ thống được triển khai qua adapter riêng cho từng hệ điều hành.
6. **Có thể mở rộng:** bổ sung gesture, mapping, profile và chế độ điều khiển mới mà không phải viết lại lõi.
7. **Không giả vờ hỗ trợ:** nếu một tính năng bị hệ điều hành hoặc compositor giới hạn, phải phát hiện, thông báo và ghi rõ trong ma trận hỗ trợ.
8. **Có kiểm chứng:** chỉ đánh dấu hoàn thành khi tính năng đã được kiểm thử theo tiêu chí cụ thể. Build thành công không đồng nghĩa tính năng đã hoạt động.

---

# 3. Công nghệ nhận diện

Sử dụng **Google MediaPipe Gesture Recognizer** làm nền tảng nhận diện bàn tay chính.

Tận dụng dữ liệu do MediaPipe cung cấp:

- Gesture classification và confidence score.
- Hand landmarks, bao gồm 21 điểm trên mỗi bàn tay.
- Handedness: tay trái/tay phải.
- Kết quả tracking theo từng frame.
- Timestamp và trạng thái tracking.

Không phụ thuộc hoàn toàn vào các gesture label dựng sẵn. Cần kết hợp kết quả phân loại với phân tích hình học landmark và chuyển động theo thời gian để tạo ra những tương tác cần thiết.

## Các tín hiệu cần phân tích

- **Pinch:** khoảng cách tương đối giữa đầu ngón cái và đầu ngón trỏ.
- **Finger pose:** trạng thái co/duỗi của từng ngón.
- **Hand position:** vị trí lòng bàn tay hoặc điểm điều khiển đại diện trong ảnh camera.
- **Hand movement:** vận tốc, hướng và quãng đường di chuyển.
- **Swipe:** chuyển động ngang đủ nhanh, có ngưỡng quãng đường và thời gian.
- **Hold:** duy trì một pose hoặc trạng thái trong khoảng thời gian cấu hình.
- **Release:** kết thúc một pose hoặc thao tác đang giữ.
- **Tracking lost/recovered:** mất và phục hồi theo dõi bàn tay.

Các đại lượng hình học cần được chuẩn hóa theo kích thước bàn tay hoặc khoảng cách giữa những landmark tham chiếu. Không dùng một ngưỡng pixel cố định khiến kết quả thay đổi mạnh khi người dùng đưa tay gần hoặc xa camera.

## Gesture Engine

Xây dựng Gesture Engine độc lập với giao diện và lớp điều khiển hệ điều hành. Engine cần có:

- Gesture classifier adapter.
- Landmark feature extractor.
- Temporal gesture detector.
- Gesture state machine.
- Confidence threshold theo từng gesture.
- Hysteresis threshold để tránh trạng thái bật/tắt liên tục.
- Debounce và cooldown.
- Hold duration và release detection.
- Tracking loss recovery.
- Cấu hình theo profile.

Không phát lệnh điều khiển trực tiếp từ một frame đơn lẻ. Các thao tác phải được xác nhận bởi trạng thái ổn định theo thời gian.

---

# 4. Các chế độ điều khiển

## 4.1. Air Mouse — ưu tiên triển khai đầu tiên

Mục tiêu là thay thế chuột máy tính trong các tác vụ desktop thông thường.

Các thao tác:

- Di chuyển con trỏ.
- Click trái.
- Click phải.
- Double click.
- Click-and-hold.
- Drag and drop.
- Scroll dọc và ngang.
- Điều chỉnh tốc độ, độ nhạy và độ mượt con trỏ.
- Chọn tay trái hoặc tay phải làm tay điều khiển.
- Hỗ trợ toàn bộ vùng desktop có nhiều màn hình.

Mapping mặc định để bắt đầu thử nghiệm:

- Đầu ngón trỏ điều khiển vị trí con trỏ.
- Pinch ngón cái và ngón trỏ: nhấn chuột trái; thả pinch: nhả chuột. Pinch giữ và di chuyển tạo thao tác drag.
- Một gesture riêng, ví dụ Victory, dùng cho click phải.
- Một pose riêng, ví dụ Open Palm được giữ ổn định, dùng để vào chế độ scroll; chuyển động dọc của tay điều khiển tốc độ và hướng cuộn.
- Swipe ngang được dùng cho hành động điều hướng trong profile phù hợp, không được xung đột với thao tác di chuyển con trỏ thông thường.
- Gesture tạm dừng phải có thời gian giữ đủ dài và có chỉ báo rõ ràng để tránh kích hoạt nhầm.

Đây là mapping mặc định, không phải giới hạn cứng. Người dùng có thể thay đổi mapping trong giao diện.

### Hai phương thức điều khiển con trỏ

Cần đánh giá và hỗ trợ hai phương thức:

1. **Absolute mode:** vị trí tay trong vùng camera được ánh xạ đến vị trí tương ứng trên màn hình hoặc desktop ảo. Phù hợp khi cần định vị chính xác.
2. **Relative mode:** chuyển động tay tạo ra chuyển động tương đối của con trỏ. Phù hợp khi muốn di chuyển tự nhiên mà không cần đưa tay đến toàn bộ góc camera.

Cho phép người dùng chọn phương thức, độ nhạy, tăng tốc, vùng chết (dead zone), smoothing và giới hạn vận tốc.

## 4.2. Presentation Mode

- Next slide.
- Previous slide.
- Start presentation.
- Exit presentation.
- Tạm dừng/tiếp tục theo khả năng của ứng dụng trình chiếu.

Không giả định mọi ứng dụng trình chiếu đều có cùng hành vi. Ưu tiên phát các phím tắt hệ thống phổ biến và cho phép người dùng tùy chỉnh.

## 4.3. Media Mode

- Play/Pause.
- Next/Previous.
- Volume up/down.
- Mute.

Dùng media key hoặc cơ chế native phù hợp với từng hệ điều hành.

## 4.4. Custom Mode

Cho phép người dùng ánh xạ gesture hoặc gesture sequence sang:

- Mouse actions.
- Keyboard shortcuts.
- Media actions.
- Các hành động hệ thống được hỗ trợ.

Cấu hình phải có validation để không cho phép hai mapping xung đột trong cùng một profile nếu chưa có quy tắc ưu tiên rõ ràng.

---

# 5. Multi-Monitor Support — yêu cầu kiến trúc bắt buộc

Đây là một trong những tính năng quan trọng nhất của sản phẩm. Ứng dụng phải được thiết kế để người dùng ngồi trước camera và điều khiển được toàn bộ desktop khi đang sử dụng 2 hoặc 3 màn hình cùng lúc.

Không được coi multi-monitor là phần mở rộng làm sau cho một kiến trúc single-monitor.

## 5.1. Phát hiện và quản lý màn hình

Tạo **MultiMonitorService** độc lập, chịu trách nhiệm phát hiện và cung cấp thông tin màn hình cho Cursor Mapping Engine.

Mỗi display cần có tối thiểu:

- Display ID ổn định trong phạm vi hệ điều hành cung cấp.
- Tên hoặc mô tả thiết bị nếu có.
- Bounds theo tọa độ logic của desktop.
- Bounds theo tọa độ vật lý nếu hệ điều hành cung cấp.
- Độ phân giải.
- DPI/scale factor.
- Vị trí tương đối trong desktop.
- Hướng Landscape/Portrait.
- Primary display.
- Trạng thái kết nối.
- Thông tin mirror/duplicate nếu có thể phát hiện.

Phải phân biệt tọa độ vật lý với tọa độ logic. Không được giả định 1 đơn vị tọa độ logic luôn bằng 1 pixel vật lý.

Hiển thị sơ đồ bố trí màn hình trong Settings, phản ánh đúng vị trí tương đối mà người dùng đã sắp xếp trong cài đặt hệ điều hành.

## 5.2. Ba chế độ ánh xạ màn hình

### A. Unified Desktop Mode — mặc định

Xem toàn bộ các màn hình đang ở chế độ extended như một không gian desktop thống nhất.

Ví dụ cấu hình:

- Màn hình 1: 1920x1080.
- Màn hình 2: 2560x1440.
- Màn hình 3: 1920x1080.

Người dùng có thể di chuyển con trỏ liên tục từ màn hình 1 sang màn hình 2 rồi sang màn hình 3 bằng chuyển động tay.

Yêu cầu:

- Tính toán virtual desktop bounds dựa trên vị trí và kích thước logic thực tế của từng màn hình.
- Hỗ trợ tọa độ âm khi màn hình nằm bên trái hoặc phía trên primary display.
- Hỗ trợ màn hình có độ phân giải và scale factor khác nhau.
- Hỗ trợ màn hình bố trí lệch chiều cao, màn hình dọc và các cấu hình không tạo thành một hình chữ nhật hoàn chỉnh.
- Tính đến vùng trống trong virtual desktop bounds khi các màn hình được bố trí lệch nhau.
- Không gửi con trỏ đến tọa độ nằm ngoài mọi display đang hoạt động.
- Khi điểm ánh xạ rơi vào vùng trống giữa các màn hình, áp dụng chính sách có thể cấu hình: chiếu về điểm hợp lệ gần nhất trên display phù hợp hoặc giữ vị trí con trỏ hợp lệ gần nhất. Tránh hiện tượng con trỏ nhảy bất thường.
- Hỗ trợ chuyển màn hình liên tục mà không phải chuyển profile thủ công.

Không được chỉ lấy bounding rectangle rồi ánh xạ tuyến tính một cách máy móc. Phải xét layout thực tế, vùng không hợp lệ và trải nghiệm di chuyển qua cạnh màn hình.

### B. Single Monitor Mode

Người dùng chọn một display cụ thể để điều khiển.

- Vùng hoạt động của tay được ánh xạ vào display mục tiêu.
- Không làm thay đổi độ chính xác do các màn hình khác có độ phân giải hoặc scale khác nhau.
- Cho phép chọn primary display hoặc bất kỳ display nào khác.
- Có thể đổi display mục tiêu từ giao diện hoặc bằng một gesture được cấu hình.

### C. Monitor Switching Mode

Cho phép chuyển display mục tiêu bằng gesture riêng.

Ví dụ:

- Swipe trái/phải để chuyển sang display kế tiếp theo vị trí bố trí thực tế.
- Hoặc dùng gesture riêng để chuyển tuần tự giữa các display.

Không được giả định thứ tự màn hình theo Display ID chính là thứ tự trái/phải. Phải suy ra quan hệ lân cận dựa trên vị trí display.

Gesture chuyển màn hình phải có feedback trực quan: tên/số màn hình mục tiêu, sơ đồ được highlight và trạng thái chuyển đổi. Phải có cooldown và chống kích hoạt lặp.

## 5.3. Calibration cho nhiều màn hình

Cung cấp các tùy chọn:

- Calibration cho toàn bộ virtual desktop.
- Calibration riêng cho từng display.
- Calibration vùng camera hoạt động.
- Calibration theo absolute hoặc relative mode.
- Điều chỉnh sensitivity riêng cho từng display.
- Điều chỉnh vùng hoạt động (active area) và dead zone.

Hướng dẫn người dùng thực hiện hiệu chỉnh bằng các điểm mục tiêu trực quan. Có thể sử dụng phép biến đổi phù hợp như affine transform hoặc phương pháp khác nếu cần để hiệu chỉnh góc nhìn và vị trí camera.

Không yêu cầu người dùng hiệu chỉnh lại toàn bộ nếu chỉ thay đổi một setting không ảnh hưởng đến mapping. Lưu calibration theo cấu hình camera và display phù hợp; phải nhận biết khi cấu hình cũ không còn hợp lệ.

## 5.4. Tự cập nhật khi cấu hình màn hình thay đổi

Phát hiện và xử lý khi người dùng:

- Cắm hoặc rút màn hình.
- Thay đổi primary display.
- Thay đổi độ phân giải.
- Thay đổi DPI scaling.
- Thay đổi vị trí sắp xếp màn hình.
- Xoay màn hình.
- Chuyển giữa extended và duplicated/mirror display.
- Đóng/mở laptop hoặc thay đổi docking station.

Khi cấu hình thay đổi:

1. Nhận event hoặc polling theo cơ chế phù hợp của hệ điều hành.
2. Lấy lại display topology.
3. Cập nhật coordinate transform và vùng hợp lệ.
4. Kiểm tra calibration có còn phù hợp không.
5. Nếu cần calibration lại, thông báo rõ cho người dùng.
6. Không tiếp tục gửi input theo tọa độ cũ.

Nếu display đang được điều khiển bị ngắt kết nối, phải chuyển về display hợp lệ theo chính sách đã chọn và không tạo ra thao tác chuột ngoài ý muốn.

## 5.5. Kiểm thử multi-monitor bắt buộc

Kiểm thử tối thiểu các cấu hình:

1. Hai màn hình cùng độ phân giải.
2. Hai màn hình khác độ phân giải.
3. Ba màn hình cùng lúc.
4. Ba màn hình có độ phân giải khác nhau.
5. Màn hình ngang kết hợp màn hình dọc.
6. Các màn hình có DPI scaling khác nhau.
7. Màn hình được bố trí lệch chiều cao hoặc lệch theo cả hai trục.
8. Có display nằm bên trái hoặc phía trên primary display, tạo tọa độ âm.
9. Cắm/rút màn hình trong lúc ứng dụng đang chạy.
10. Thay đổi display arrangement trong lúc ứng dụng đang chạy.
11. Chế độ mirror/duplicate.
12. Kéo thả cửa sổ hoặc thao tác chuột khi con trỏ đi qua ranh giới giữa các màn hình.

Trên mỗi cấu hình có thể kiểm thử, phải xác minh thao tác thực tế:

- Di chuyển con trỏ đến các vùng góc và cạnh.
- Đi qua lại giữa các màn hình.
- Click trái/phải.
- Drag and drop qua ranh giới màn hình.
- Scroll trên từng màn hình.
- Không nhảy tọa độ bất thường ở vùng giao nhau hoặc vùng trống.

Không được đánh dấu Multi-Monitor Support hoàn thành chỉ vì ứng dụng đọc được danh sách display. Phải chứng minh cursor mapping và input injection hoạt động trên desktop thực tế.

---

# 6. Lớp điều khiển hệ điều hành

Tạo abstraction riêng, ví dụ **InputController**, cùng các adapter native theo nền tảng.

Các năng lực cần có:

- Đọc hoặc kiểm tra trạng thái quyền cần thiết.
- Di chuyển con trỏ.
- Mouse down/up.
- Click trái/phải và double click.
- Scroll dọc/ngang.
- Gửi keyboard shortcut.
- Gửi media key nếu được hỗ trợ.
- Lấy hoặc kiểm tra thông tin display.
- Theo dõi thay đổi display topology.
- Release toàn bộ nút chuột/phím đang giữ khi có lỗi hoặc tracking bị mất.

## Windows

- Hỗ trợ Windows 10/11.
- Dùng native API phù hợp để gửi input hệ thống, ví dụ SendInput nếu đáp ứng được yêu cầu.
- Xử lý DPI awareness và virtual desktop coordinates chính xác.
- Đánh giá các giới hạn liên quan đến UIPI, ứng dụng chạy elevated và màn hình bảo mật.
- Không tuyên bố điều khiển được các cửa sổ/quy trình bị hệ điều hành chặn nếu chưa kiểm chứng.

## macOS

- Dùng API native phù hợp để gửi mouse/keyboard event và truy vấn display.
- Hướng dẫn cấp Accessibility permission và các quyền liên quan.
- Phát hiện trạng thái quyền; nếu thiếu quyền, hiển thị hướng dẫn mở đúng trang System Settings.
- Xử lý Retina scaling, tọa độ display và nhiều màn hình.
- Kiểm thử trên Apple Silicon; xác định rõ khả năng hỗ trợ Intel nếu có phát hành binary tương ứng.

## Ubuntu Linux

Phải phân biệt X11 và Wayland. Không được giả định hai môi trường có cùng quyền và API.

- **X11:** đánh giá XTest hoặc cơ chế native tương đương để gửi input; lấy display layout qua API phù hợp, có thể gồm XRandR.
- **Wayland:** ưu tiên cơ chế được compositor và desktop portal hỗ trợ, ví dụ RemoteDesktop portal nếu phù hợp với môi trường mục tiêu. Kiểm chứng khả năng thực tế theo compositor.
- Không dùng giải pháp hack, yêu cầu root mặc định hoặc yêu cầu người dùng tắt cơ chế bảo mật của hệ thống.
- Nếu một compositor không cho phép global input injection, phải báo rõ, giải thích giới hạn và chỉ đưa ra workaround có căn cứ.
- Xây dựng bảng khả năng theo desktop/compositor và phiên bản Ubuntu đã kiểm thử.

### Ma trận khả năng nền tảng

Tạo bảng riêng cho từng hệ điều hành và môi trường, đánh dấu:

- Supported and tested.
- Supported with permission/user consent.
- Partially supported.
- Unsupported by platform limitation.
- Not yet tested.

Không gộp tất cả Linux thành một trạng thái hỗ trợ duy nhất.

---

# 7. Chống thao tác nhầm và an toàn

Đây là yêu cầu chất lượng quan trọng nhất sau khả năng điều khiển đa màn hình.

Triển khai các cơ chế:

- Confidence threshold.
- Temporal smoothing.
- Hysteresis.
- Debounce.
- Cooldown.
- Dead zone.
- Gesture hold duration.
- Gesture transition detection.
- Pinch press/release threshold riêng biệt.
- Tracking loss detection.
- Chống lặp click khi giữ một gesture.
- Chống swipe giả do rung tay hoặc do con trỏ di chuyển.

## Quy tắc an toàn bắt buộc

- Không thực hiện lệnh chỉ dựa trên một frame đơn lẻ.
- Khi mất tracking, dừng phát lệnh mới.
- Nếu đang giữ chuột hoặc phím, phải tự động release.
- Khi camera ngắt kết nối, release toàn bộ input đang giữ.
- Khi ứng dụng thoát bất thường, có cơ chế cleanup tốt nhất có thể để tránh trạng thái mouse/key bị giữ.
- Không tự động resume các thao tác đang giữ sau khi tracking phục hồi.
- Có nút bật/tắt điều khiển dễ thấy.
- Có global keyboard shortcut để pause/resume.
- Có trạng thái hiển thị rõ ràng: Ready, Active, Paused, No Hand, Camera Disconnected, Permission Required, Error.
- Có emergency stop độc lập với gesture recognition.

Thiết kế state machine rõ ràng cho các trạng thái Idle, Tracking, Hover/Move, Pressed, Dragging, Scrolling, Paused và Recovery. Không để hai mode xung đột cùng phát lệnh.

---

# 8. Giao diện ứng dụng

Thiết kế giao diện desktop hiện đại, tối giản, trực quan và dễ sử dụng. Không chỉ làm đẹp; mọi thành phần điều khiển phải kết nối với chức năng thật.

## Dashboard

- Trạng thái ứng dụng và trạng thái điều khiển.
- Trạng thái camera.
- Bàn tay đang được nhận diện, tay trái/phải.
- Gesture hiện tại và confidence.
- FPS nhận diện.
- Chế độ đang sử dụng.
- Display mục tiêu hoặc trạng thái Unified Desktop.
- Nút bật/tắt điều khiển.
- Nút emergency stop.

## Camera Setup

- Chọn webcam.
- Live preview có thể bật/tắt.
- Hiển thị skeleton 21 landmarks.
- Hiển thị gesture và confidence.
- Hiển thị trạng thái tracking.
- Điều chỉnh camera resolution và frame rate trong giới hạn thiết bị.
- Kiểm tra điều kiện ánh sáng và vị trí đặt camera bằng hướng dẫn trực quan.

## Calibration

- Hướng dẫn đặt tay trong vùng camera.
- Hiệu chỉnh vùng hoạt động.
- Chọn absolute/relative mode.
- Chọn toàn bộ desktop hoặc từng màn hình.
- Sơ đồ nhiều màn hình.
- Điều chỉnh sensitivity, smoothing, acceleration và dead zone.
- Có vùng thử nghiệm để người dùng kiểm tra trước khi bật điều khiển thật.

## Gesture Mapping

- Danh sách gesture và trạng thái hỗ trợ.
- Hành động được ánh xạ.
- Chỉnh sửa mapping.
- Bật/tắt từng gesture.
- Cấu hình confidence, hold duration và cooldown trong giới hạn an toàn.
- Cảnh báo mapping bị trùng hoặc xung đột.

## Profiles

Có profile mặc định:

- Air Mouse.
- Presentation.
- Media.
- Custom.

Người dùng có thể tạo, đổi tên, sao chép, chỉnh sửa và xóa profile. Mỗi profile có mapping, sensitivity và tùy chọn display riêng.

## Multi-Monitor Settings

- Sơ đồ bố trí display thực tế.
- Primary display.
- Unified Desktop / Single Monitor / Monitor Switching.
- Chọn display mục tiêu.
- Trạng thái calibration từng display.
- Nút refresh display topology.
- Cảnh báo khi display thay đổi hoặc calibration không còn hợp lệ.

## General Settings

- Ngôn ngữ.
- Startup behavior.
- System tray.
- Global shortcut.
- Camera preference.
- Performance.
- Privacy.
- Quyền hệ điều hành.
- Log/diagnostics có kiểm soát.

Ứng dụng cần hỗ trợ thu nhỏ xuống system tray/menu bar, nhưng không được làm người dùng mất khả năng nhận biết camera hoặc điều khiển đang hoạt động.

---

# 9. Hiệu năng và độ ổn định

Mục tiêu là hoạt động realtime, liên tục và không gây ảnh hưởng đáng kể đến trải nghiệm sử dụng máy tính.

Mục tiêu ban đầu để đo kiểm, không phải cam kết tuyệt đối trên mọi phần cứng:

- Hỗ trợ webcam 720p trở lên; cho phép hạ resolution khi cần.
- Hướng tới 20–30 inference/update mỗi giây trên phần cứng phù hợp.
- Mục tiêu độ trễ từ cử chỉ ổn định đến input dưới 150 ms trong cấu hình tham chiếu phù hợp.
- Không để inference block UI thread.
- Không tích lũy frame queue làm tăng độ trễ; ưu tiên xử lý frame mới nhất khi quá tải.
- Có cấu hình chất lượng/performance phù hợp với máy yếu.
- Không rò rỉ memory khi chạy nhiều giờ.
- Tự phục hồi khi webcam bị rút/cắm lại.
- Có thống kê FPS, inference time, input latency và resource usage để benchmark.

Phải ghi rõ cấu hình máy dùng để đo kiểm. Không tuyên bố đạt mục tiêu hiệu năng nếu chưa benchmark.

---

# 10. Quyền riêng tư và bảo mật

- Video camera được xử lý local.
- Không truyền video hoặc landmark lên server.
- Không ghi hình, không lưu video.
- Không yêu cầu tài khoản.
- Không bắt buộc internet sau khi đã cài đặt và có model local.
- Model được lưu local và có quy trình xác minh nguồn/tính toàn vẹn phù hợp.
- Chỉ bật camera khi người dùng chủ động kích hoạt chức năng cần camera.
- Hiển thị chỉ báo rõ khi camera đang được sử dụng.
- Không thu thập telemetry mặc định.
- Nếu có log, không ghi nội dung hình ảnh hoặc dữ liệu nhạy cảm; cho phép người dùng xóa log.
- Không yêu cầu quyền root/admin rộng hơn mức cần thiết.

---

# 11. Kiến trúc phần mềm cần đánh giá và triển khai

Có thể cân nhắc **Tauri 2 + React + TypeScript + Rust** làm phương án ưu tiên vì cần giao diện desktop nhẹ và native integration. Tuy nhiên, không được chọn công nghệ chỉ vì xu hướng. Hãy so sánh với Electron hoặc giải pháp khác dựa trên camera capture, MediaPipe runtime, độ trễ, native input injection, multi-monitor API, đóng gói và khả năng bảo trì.

Nếu repository đã có stack phù hợp, ưu tiên tận dụng thay vì viết lại.

## Phân tách module logic

Thiết kế các service có trách nhiệm rõ ràng; tên thực tế có thể thay đổi nhưng không được trộn toàn bộ vào một module:

1. **CameraService:** enumerate camera, mở/đóng camera, cấu hình stream, xử lý reconnect.
2. **VisionInferenceService:** chạy MediaPipe/model local và trả kết quả có timestamp.
3. **LandmarkProcessor:** trích xuất feature hình học và chuyển động.
4. **GestureEngine:** phân loại gesture, ổn định theo thời gian và quản lý state.
5. **InteractionEngine:** chuyển gesture thành intent như move, click, drag, scroll hoặc switch display.
6. **CursorMappingEngine:** ánh xạ vị trí tay sang tọa độ desktop theo mode và calibration.
7. **MultiMonitorService:** enumerate display, topology, bounds, scale, primary và display-change events.
8. **InputController:** abstraction điều khiển chuột/bàn phím.
9. **PlatformAdapter:** triển khai native cho Windows, macOS, X11 và các đường hỗ trợ Wayland.
10. **PermissionService:** kiểm tra và hướng dẫn quyền cần thiết.
11. **ProfileService:** lưu và áp dụng cấu hình gesture/profile.
12. **DiagnosticsService:** đo hiệu năng, trạng thái thiết bị và lỗi.

Giao tiếp giữa các module cần có type/schema rõ ràng. Dùng timestamp để tránh ghép kết quả inference cũ với trạng thái mới.

## Pipeline xử lý dự kiến

Camera frame → Vision Inference → Landmark Processing → Gesture State Machine → Interaction Intent → Cursor Mapping/MultiMonitor → Platform Input Adapter → OS event.

UI chỉ nhận dữ liệu trạng thái cần thiết để hiển thị; không được làm nghẽn pipeline realtime.

## Lựa chọn runtime MediaPipe

Đánh giá các phương án chạy MediaPipe phù hợp với desktop target: native Tasks API, C++ integration, WebAssembly/JavaScript hoặc phương án khác. So sánh theo:

- Độ trễ.
- Khả năng chạy offline.
- Hiệu năng CPU/GPU.
- Kích thước ứng dụng và model.
- Khả năng đóng gói cho Windows/macOS/Linux.
- Khả năng truy cập camera.
- Độ phức tạp build và phân phối.

Chọn một phương án chính và giải thích lý do. Tránh đưa nhiều runtime song song nếu không có lợi ích rõ ràng.

---

# 12. Kiểm thử và tiêu chí nghiệm thu

## A. Nhận diện

- Camera có thể mở, đóng và reconnect.
- Nhận diện được bàn tay và handedness.
- Hiển thị được 21 landmarks.
- Có gesture classification và confidence.
- Pinch, swipe, hold, release và tracking loss được xử lý ổn định.
- Có test cho gesture transition và các trường hợp dễ nhận nhầm.

## B. Điều khiển Air Mouse

- Di chuyển được con trỏ ngoài cửa sổ ứng dụng.
- Click trái/phải hoạt động.
- Double click hoạt động nếu được cấu hình.
- Drag and drop hoạt động.
- Scroll hoạt động.
- Có thể bật/tắt hoặc emergency stop ngay lập tức.
- Không giữ chuột/phím khi tracking mất hoặc camera ngắt.
- Không phát sinh click/drag liên tục do giữ một pose.

## C. Multi-monitor

- Phát hiện đúng 2–3 màn hình.
- Unified Desktop điều khiển con trỏ qua các màn hình.
- Single Monitor điều khiển đúng display đã chọn.
- Monitor Switching chọn đúng display theo layout.
- Xử lý độ phân giải, scale factor, tọa độ âm, portrait và bố trí lệch.
- Xử lý display topology thay đổi khi ứng dụng đang chạy.
- Click, drag and drop, scroll được kiểm tra trên từng màn hình.

## D. Trải nghiệm

- Có onboarding.
- Có camera setup.
- Có calibration.
- Có dashboard.
- Có gesture mapping.
- Có profile.
- Có multi-monitor settings.
- Có system tray/menu bar.
- Có global shortcut và emergency stop.
- Các nút và trạng thái trên giao diện đều kết nối với chức năng thật.

## E. Đa nền tảng

- Có build/package cho Windows.
- Có build/package cho macOS theo kiến trúc được công bố.
- Có build/package cho Ubuntu.
- Có hướng dẫn cài đặt và cấp quyền từng nền tảng.
- Có ma trận chức năng đã kiểm thử cho Windows, macOS, Ubuntu X11 và Wayland.
- Không đánh dấu một môi trường là được hỗ trợ nếu chỉ compile mà chưa kiểm thử input injection thực tế.

## F. Chất lượng kỹ thuật

- Có unit test cho Gesture Engine, state machine và Cursor Mapping Engine.
- Có test cho tọa độ nhiều màn hình với các layout khác nhau.
- Có integration test phù hợp cho từng PlatformAdapter.
- Có logging và chẩn đoán lỗi.
- Không có TODO hoặc mock ở chức năng thuộc phạm vi MVP.
- Không có chức năng giả chỉ để demo.
- Có hướng dẫn build và phát triển.

---

# 13. Lộ trình triển khai

Triển khai theo các giai đoạn có sản phẩm chạy được sau mỗi giai đoạn. Không xây toàn bộ giao diện trước rồi mới tìm cách điều khiển hệ điều hành.

## Phase 0 — Khảo sát và quyết định kiến trúc

- Kiểm tra repository, stack, môi trường build và các ràng buộc hiện có.
- So sánh Tauri/Electron/giải pháp khác.
- Chọn runtime MediaPipe.
- Xác minh phương án camera capture và input injection cho từng OS.
- Xác định cách xử lý tọa độ nhiều màn hình.
- Lập ma trận rủi ro và tính năng theo nền tảng.
- Đề xuất MVP và các giới hạn phải công bố.

Đầu ra: architecture decision record ngắn, sơ đồ module/pipeline và kế hoạch triển khai có tiêu chí kiểm chứng.

## Phase 1 — Vertical Slice: Air Mouse hoạt động thật

Đây là ưu tiên cao nhất.

- Mở webcam.
- Nhận diện bàn tay bằng MediaPipe.
- Hiển thị landmarks và gesture state.
- Di chuyển con trỏ trên desktop thật.
- Pinch để click và drag.
- Có pause/resume và emergency stop.
- Có xử lý tracking loss an toàn.

Không chuyển sang mở rộng tính năng trước khi vertical slice này hoạt động ổn định.

## Phase 2 — Multi-Monitor Core

- Implement MultiMonitorService.
- Implement Unified Desktop Mode.
- Implement Single Monitor Mode.
- Implement display switching.
- Xử lý DPI/scale và coordinate transform từng OS.
- Test thực tế với 2 và 3 màn hình.
- Xử lý display topology change.

Đây là phần bắt buộc của MVP, không được hoãn thành tính năng tương lai.

## Phase 3 — Calibration và UX hoàn chỉnh

- Onboarding.
- Camera setup.
- Calibration.
- Dashboard.
- Gesture mapping.
- Profiles.
- Settings và system tray/menu bar.

## Phase 4 — Mở rộng chế độ

- Presentation Mode.
- Media Mode.
- Custom Mode.
- Tùy chỉnh gesture mapping và profile.

## Phase 5 — Hardening và phát hành

- Benchmark.
- Kiểm thử lâu dài.
- Kiểm thử nhiều camera và display topology.
- Kiểm tra crash/reconnect/permission.
- Đóng gói installer.
- Hoàn thiện tài liệu và ma trận hỗ trợ.

---

# 14. Quy tắc làm việc dành cho coding agent

1. Bắt đầu bằng việc kiểm tra repository và môi trường thực tế. Không giả định công nghệ hoặc cấu trúc project khi chưa kiểm tra.
2. Trước khi chọn kiến trúc, xác minh tài liệu chính thức và khả năng hiện tại của MediaPipe, framework desktop và API native trên từng OS.
3. Không suy đoán rằng một API hoạt động giống nhau trên Windows, macOS, X11 và Wayland.
4. Không yêu cầu người dùng cấp quyền root/admin hoặc tắt bảo mật nếu không thực sự cần thiết.
5. Không thay thế chức năng native bằng mô phỏng trong cửa sổ webview.
6. Không tạo nút bấm, màn hình hoặc trạng thái giả để làm sản phẩm trông có vẻ hoàn thiện.
7. Ưu tiên vertical slice có thể chạy và kiểm chứng được.
8. Mỗi giai đoạn phải cập nhật README hoặc tài liệu tương ứng, cách chạy và cách test.
9. Khi không thể kiểm thử một OS hoặc cấu hình phần cứng, ghi rõ trạng thái **Not tested**; không được suy ra kết quả từ việc compile thành công.
10. Nếu có nhiều phương án kỹ thuật, chọn phương án phù hợp nhất, ghi ngắn gọn trade-off và tiếp tục triển khai; không dừng ở việc liệt kê lựa chọn.
11. Không hỏi lại những thông tin có thể tự kiểm tra từ repository hoặc môi trường. Khi thiếu một điều kiện không thể tự xác minh, hãy chọn mặc định hợp lý, ghi giả định và tiếp tục phần việc có thể làm.
12. Không kết thúc ở tài liệu kiến trúc. Mục tiêu là source code và ứng dụng chạy được.

---

# 15. Sản phẩm bàn giao

Khi hoàn thành, cung cấp:

- Source code đầy đủ.
- Ứng dụng desktop chạy được.
- Installer/package cho Windows, macOS và Ubuntu trong phạm vi đã kiểm chứng.
- Model và tài nguyên cần thiết được đóng gói hoặc có quy trình tải local rõ ràng.
- README hướng dẫn cài đặt, chạy, build và sử dụng.
- Tài liệu kiến trúc và sơ đồ pipeline.
- Hướng dẫn cấp quyền riêng cho từng hệ điều hành.
- Hướng dẫn camera setup và multi-monitor calibration.
- Bảng gesture mapping mặc định.
- Ma trận hỗ trợ theo OS/display server.
- Báo cáo test, benchmark và các giới hạn chưa khắc phục.

## Điều kiện hoàn thành cuối cùng

Sản phẩm được xem là đạt MVP khi người dùng có thể bật ứng dụng, cấp quyền cần thiết, chọn webcam, hoàn tất calibration, sau đó dùng một bàn tay để điều khiển con trỏ và thực hiện click/drag/scroll trên desktop thật.

Đặc biệt, với cấu hình máy tính có **2 hoặc 3 màn hình đang ở chế độ extended**, người dùng phải điều khiển được con trỏ đi qua lại giữa các màn hình trong Unified Desktop Mode, đồng thời có thể chọn một màn hình cụ thể trong Single Monitor Mode. Việc này phải được kiểm chứng bằng thao tác chuột thực tế, không chỉ bằng dữ liệu mô phỏng.

Sau MVP, Presentation, Media và Custom Mode được hoàn thiện theo các giai đoạn tiếp theo.

**Ưu tiên tuyệt đối: Air Mouse ổn định + Multi-Monitor hoạt động thật + không phát sinh thao tác ngoài ý muốn.**
