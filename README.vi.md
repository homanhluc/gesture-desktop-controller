<img src="app/build/icon.png" width="120" alt="Logo">

# Gesture Desktop Controller

**Di chuột, bấm và cuộn trên máy tính thật bằng một bàn tay thả lỏng trước webcam.** Mọi thứ chạy ngay trên máy bạn.

[English](README.md)

![Bàn tay trong khung hình của app dẫn con trỏ, bấm đúp một chữ, sao chép nó bằng vòng chọn nhanh, cuộn rồi mở chỗ chọn ứng dụng](docs/demo.gif)

<sub>Quay trong môi trường thử: app thật điều khiển một desktop GNOME ảo, bàn tay dựng 3D đóng vai webcam.</sub>

**[Tải cho Linux, Windows hoặc macOS](#cài-đặt)** · [Chạy từ mã nguồn](#chạy-từ-mã-nguồn)

## Có gì khác

- **Làm ra để thoải mái.** Tay tựa lên bàn, ghế hay giường đều được. Chỉ cổ tay và ngón tay cử động, và một lần hiệu chỉnh ngắn thu cả màn hình vào đúng tầm tay dễ chịu của bạn.
- **Ba ngón là đủ.** Ngón cái, trỏ và giữa làm mọi việc của chuột. Không phải nhớ một danh sách thế tay.
- **Con trỏ chỉ đi khi bạn muốn.** Duỗi thẳng ngón trỏ thì nó đi theo. Co ngón lại thì nó đứng yên tại chỗ.
- **Không gửi gì ra ngoài.** Model nhận bàn tay đi kèm app, và app không gọi mạng khi chạy.
- **Biết buông chuột.** Đang kéo mà tay biến mất, camera bị rút hay app bị tắt ngang thì nút chuột vẫn được nhả.

## Cử chỉ

| | Tay làm | Máy làm |
|:-:|---|---|
| <img src="docs/hand-move.svg" width="84" alt="Ngón trỏ duỗi thẳng"> | Duỗi thẳng ngón trỏ rồi nhích ngón hay cổ tay | Con trỏ đi theo |
| <img src="docs/hand-index.svg" width="84" alt="Ngón cái chạm ngón trỏ"> | Ngón cái chạm ngón trỏ | Chuột trái. Chạm hai lần là bấm đúp, chạm giữ rồi đưa tay là kéo |
| <img src="docs/hand-middle.svg" width="84" alt="Ngón cái chạm ngón giữa"> | Ngón cái chạm ngón giữa rồi thả | Chuột phải. Giữ gần một giây thì phóng to màn hình |
| <img src="docs/hand-scroll.svg" width="84" alt="Nắm tay chìa ngón cái, có mũi tên cong quanh đầu ngón"> | Nắm tay, chìa ngón cái ra, dừng một nhịp rồi lắc cổ tay | Cuộn. Ngón cái lên thì cuộn xuống, xuống thì cuộn lên. Lắc chậm thì trang đi theo, lắc nhanh thì trang trôi tiếp. Đưa ngón về thì trang không lùi. Muốn đổi chiều thì dừng nửa giây |
| <img src="docs/hand-victory.svg" width="84" alt="Chữ V bằng ngón trỏ và ngón giữa, có vòng sáu chấm"> | Giơ chữ V: ngón trỏ và ngón giữa thẳng, tách rộng, ngón cái gập vào | Mở ngay **vòng chọn nhanh** quanh con trỏ. Chỉ về một ô rồi bấm như chuột trái là lấy, hạ tay là thôi |
| <img src="docs/hand-four.svg" width="84" alt="Bốn ngón giơ thẳng, ngón cái gập vào"> | Giơ thẳng bốn ngón, ngón cái gập vào lòng bàn tay | Mở ngay **vòng chế độ** |
| <img src="docs/hand-burst.svg" width="84" alt="Ngón cái, trỏ và giữa xoè ra, hai ngón kia co"> | Đang nắm tay nghỉ thì bung ngón cái, trỏ và giữa ra, hai ngón kia vẫn co | Chọn ứng dụng, giống phím Win (Mission Control trên macOS) |
| <img src="docs/hand-rest.svg" width="84" alt="Bàn tay nắm hờ"> | Co ngón trỏ, nắm tay hoặc hạ tay | Không gì cả. Con trỏ đứng yên |

**Tay chống cằm thì app để yên.** Nó thấy tay đang chạm mặt nên không coi đó là lệnh. Gãi đầu thì chưa chắc lúc nào cũng nhận ra.

**Nhiều màn hình.** Đẩy con trỏ qua mép là sang màn bên cạnh, kéo cửa sổ theo cũng được. Muốn nó ở yên một màn thì chọn màn đó trong **Cài đặt**.

**Vòng chọn nhanh** có sáu việc hay dùng, mỗi việc một hướng: quay lại, sao chép, dán, Enter, Esc và đóng ứng dụng. Riêng ô đóng ứng dụng phải chạm rồi giữ một giây. Muốn ô nào làm việc khác thì ở trang **Cách dùng**, bấm **Đổi** cạnh Vòng chọn nhanh rồi bấm ô đó.

**Vòng chế độ** có sáu chế độ: Cửa sổ, Thuyết trình, Media, Đọc, Soạn thảo, Trình duyệt. Chọn một chế độ thì sáu việc của nó hiện ra ngay, chọn một việc nữa là xong và app về lại bình thường. Ở ô âm lượng hay phóng to thì giữ ngón là làm tiếp. Các ô cũng đổi được bằng nút **Đổi**.

**Kính lúp** giúp bấm trúng nút nhỏ. Giữ ngón cái trên ngón giữa đến khi cả màn hình phóng to 2,5 lần, con trỏ cũng chậm lại theo. Bấm một cái là màn hình tự thu lại. Giữ lần nữa, nắm tay hay hạ tay cũng đóng. App dùng kính lúp có sẵn của máy:

- **Linux dùng GNOME**: mặc định bật. App trả lại đúng cài đặt kính lúp cũ của bạn.
- **Windows (beta)**: mặc định tắt, bạn bật trong **Cài đặt**.
- **macOS (beta)**: mặc định tắt, bạn bật trong **Cài đặt**. Trước đó vào Cài đặt hệ thống, Trợ năng, Thu phóng, bật phím tắt để thu phóng. Phóng to mấy lần là do macOS quyết định.

**Tự động focus (thử nghiệm)**: khi bạn đưa chậm lại, nút hay chữ dưới con trỏ, hoặc gần nó nhất, có viền đỏ, và cú chạm nhanh sẽ rơi vào đó. Giữ hay kéo thì vẫn bắt đầu đúng chỗ con trỏ. Thử trên 20 trang web thật, tay ngắm lệch khoảng 14 px: số cú bấm trúng tăng từ 63% lên 75%, bấm nhầm sang nút khác cũng tăng từ 9% lên 11%. Vì vậy nó mặc định tắt, bạn bật trong **Cài đặt**. Nó nhìn màn hình của bạn, chỉ trong bộ nhớ và chỉ trên máy bạn.

- **Windows, và Linux dùng X11**: không phải cài gì thêm.
- **macOS**: cần quyền Ghi màn hình. App mở sẵn đúng trang đó, cho phép xong thì mở lại app.
- **Linux, GNOME Wayland**: nếu không thấy trong Cài đặt thì chạy `sudo apt install gstreamer1.0-tools gstreamer1.0-pipewire` rồi mở lại app. Các desktop Wayland khác chưa có.

**Đổi thao tác có sẵn.** Chuột phải, Chọn ứng dụng, Vòng chọn nhanh và Đổi chế độ đều có nút **Đổi**. Bạn gán việc khác cho thế tay đó, hoặc giữ nguyên việc và giơ một thế tay mới ba lần. Lúc nào cũng có nút đưa về như ban đầu.

**Cử chỉ của riêng bạn.** Mở **Cử chỉ riêng**, chọn một việc có sẵn (âm lượng, sao chép, đổi tab, chụp màn hình…) hay một tổ hợp phím, rồi giơ thế tay ba lần. Từ đó giơ yên nửa giây là ra việc đó. Đặt được sáu cái.

**Dừng khẩn cấp:** <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>X</kbd>. **Bật hoặc tạm dừng:** <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>G</kbd>.
Trên GNOME Wayland, hai phím này có sau khi bạn bấm **Thêm phím tắt** trong app một lần.

![Cửa sổ app: bên trái là hình camera với bàn tay đang được nhận, bên phải là danh sách cử chỉ](docs/app-vi.png)

## Cài đặt

Tải một file rồi mở ra là cài. Không cần Git, Node.js hay thứ gì khác, chỉ cần webcam.

Lần đầu app mở bằng tiếng Anh. Muốn dùng tiếng Việt thì mở thẻ **Settings**, đổi **Language**.

| Máy của bạn | Tải về | Lần đầu mở |
|---|---|---|
| Windows | **[.exe](https://github.com/homanhluc/gesture-desktop-controller/releases/latest/download/Gesture-Desktop-Controller-win-x64.exe)** | Mở file. Nếu hiện cửa sổ xanh "Windows protected your PC" thì bấm **More info**, rồi **Run anyway** |
| Mac chip Apple (M1 trở lên) | **[.dmg](https://github.com/homanhluc/gesture-desktop-controller/releases/latest/download/Gesture-Desktop-Controller-mac-arm64.dmg)** | Xem [các bước cho Mac](#mac) |
| Mac chip Intel | **[.dmg](https://github.com/homanhluc/gesture-desktop-controller/releases/latest/download/Gesture-Desktop-Controller-mac-x64.dmg)** | Xem [các bước cho Mac](#mac) |
| Ubuntu, Debian | **[.deb](https://github.com/homanhluc/gesture-desktop-controller/releases/latest/download/Gesture-Desktop-Controller-linux-x64.deb)** | Mở file rồi bấm **Install**, hoặc chạy `sudo apt install ./Gesture-Desktop-Controller-linux-x64.deb` ở thư mục vừa tải |
| Linux khác | **[.AppImage](https://github.com/homanhluc/gesture-desktop-controller/releases/latest/download/Gesture-Desktop-Controller-linux-x64.AppImage)** | Cho phép file chạy như chương trình trong phần Properties, rồi mở |

Có cảnh báo là vì app chưa được ký bằng chứng chỉ trả phí của Microsoft hay Apple.

### Mac

1. Mở file `.dmg`, kéo app vào **Applications**.
2. Mở app. macOS sẽ chặn: bấm **Done**.
3. Vào **System Settings → Privacy & Security**, kéo xuống và bấm **Open Anyway**.
4. Bấm **Bật** trong app, rồi cho phép **Camera** và **Accessibility** khi macOS hỏi.

Cập nhật xong, macOS có thể quên quyền Accessibility. Nếu con trỏ không đi thì xoá app khỏi danh sách đó rồi thêm lại.

### Cập nhật

Thoát app, tải file mới từ đúng link trên rồi cài đè lên. Cài đặt của bạn vẫn còn.

**Trên Wayland**, hệ thống hỏi quyền khi bạn bật app. Chọn mọi màn hình, bật **Allow Remote Interaction**, rồi bấm **Share**. X11 thì không hỏi gì.

## Chạy từ mã nguồn

Dành cho người viết code. Chỉ muốn dùng app thì [cài bằng file có sẵn](#cài-đặt).

Ubuntu, macOS và Windows làm giống nhau. Cần có [Git](https://git-scm.com) và [Node.js](https://nodejs.org) 22.12 trở lên:

```bash
git clone https://github.com/homanhluc/gesture-desktop-controller.git
cd gesture-desktop-controller
node installs/run.mjs
```

Lần đầu app cài thư viện và tải model bàn tay, nên mất vài phút và cần có mạng.

- **Ubuntu 23.10 trở lên** hỏi mật khẩu sudo ở lần chạy đầu, và hỏi lại khi bản cập nhật thay thư viện. Ubuntu chặn sandbox của app không cài từ gói, bước này cho phép một file trợ giúp trong `app/node_modules` dùng nó.
- **macOS** có thể ghi quyền Camera và Accessibility dưới tên terminal hoặc Electron, không phải tên app.

Muốn lấy bản mới nhất thì thoát app rồi chạy:

```bash
node installs/update.mjs
```

Lệnh này tải code mới, cài và build lại. Nếu bạn đã sửa một file mà bản mới cũng đổi, nó dừng lại và giữ nguyên phần bạn sửa.

`node installs/run.mjs --record` (hoặc `./installs/run.sh`) mở cùng app đó và ghi thêm toạ độ tay, không bao giờ ghi hình, vào `tooling/recordings/` trên máy bạn. Dùng nó khi muốn tìm xem vì sao một cử chỉ bị nhận sai.

## Mẹo dùng

- **Có ánh sáng phía trước mặt.** Phòng tối thì phần lớn webcam tự chạy chậm lại và con trỏ sẽ giật. Tránh ngồi quay lưng vào cửa sổ sáng.
- **Lòng bàn tay hướng về camera**, đừng che mặt.
- **Hiệu chỉnh mỗi tư thế một lần.** Cài đặt → Hiệu chỉnh tầm tay, chẳng hạn một lần lúc ngồi, một lần lúc nằm. App nhớ tối đa sáu tư thế và tự đổi khi đầu bạn sang chỗ kia. Mất vài giây. Cánh tay cứ tựa yên, chỉ đưa ngón trỏ và cổ tay: từ đó chừng ấy cử động là đi hết màn hình. Hay chống khuỷu tay thì ở bước lên, xuống cứ ngả cẳng tay ra sau, tới trước: app sẽ nhận kiểu đó.
- **Tay ở xa hay con trỏ rung?** Vào Cài đặt → Hình camera, chọn Nét để xin hình 1920×1080. Mượt thì xin 60 hình mỗi giây, chỉ có ích khi webcam làm được.
- **Nhìn dấu cạnh con trỏ.** Đang đưa tay thì chỉ có một giọt son nhỏ. Có việc thì nó nở thành con dấu to mang hình của việc đó, nhìn từ xa vẫn rõ. Không thích thì ẩn đi trong Cài đặt.

## Tốn bao nhiêu máy

Đo trên laptop Intel Core 12 luồng, đồ hoạ Iris Xe, Ubuntu 24.04, camera 1280×720 ở 30 hình mỗi giây (hình Thường, mặc định):

| Lúc | CPU, % của **một** nhân | RAM |
|---|---|---|
| App mở, chưa bật camera | 0% | khoảng 240 MB |
| Đã bật, không thấy tay quá 5 giây | khoảng 18% | khoảng 660 MB |
| Đang điều khiển, cửa sổ app thu nhỏ hoặc đóng | 40–45% | khoảng 1,1 GB |
| Đang điều khiển, cửa sổ app mở to | 75–85% | khoảng 1,15 GB |

- 50% của một nhân là chừng 4% cả máy 12 luồng. Mỗi khung hình xử lý mất khoảng 20 ms, trong 33 ms tới khung hình sau. Chưa đo phần trăm card đồ hoạ và lượng pin.
- **Đóng cửa sổ app khi dùng cho nhẹ máy.** App vẫn chạy ở khay hệ thống, chỉ không phải vẽ hình camera nữa.
- **Cứ để app bật khi nghỉ tay.** Vắng tay quá 5 giây thì app chỉ dò khoảng 10 lần mỗi giây, tay giơ lên là chạy đủ nhịp lại.
- Đây là ước tính: đo trong desktop ảo, có kèm phần ghi toạ độ tay mà bản cài không làm. Máy khác, camera nét hơn hay máy đang nóng sẽ ra số khác. Tự đo trong khoảng hai phút: `tooling/rigs/wayland.sh node tooling/research/rust/app-cost.mjs`.

## Riêng tư

- Hình camera chỉ được xử lý trong bộ nhớ. App không lưu và không gửi hình đi đâu.
- App chỉ nhìn màn hình khi bạn bật tự động focus và đang điều khiển. Hình đó cũng chỉ nằm trong bộ nhớ, hình sau thay hình trước.
- Bản cài chỉ giữ file cài đặt và một nhật ký chữ nhỏ, không có hình hay toạ độ tay.
- Chỉ `node installs/run.mjs --record`, hay lệnh tắt `./installs/run.sh`, mới ghi toạ độ tay. File nằm trong `tooling/recordings/`, git bỏ qua thư mục này. Xoá lúc nào cũng được.

## Đã thử ở đâu

| Hệ điều hành | Tình trạng |
|---|---|
| Ubuntu 24.04, GNOME 46, Wayland | Đã dùng trên một máy thật có ba màn hình, và thử trong desktop ảo |
| Ubuntu 24.04, X11 | Đã thử trong desktop ảo có ba màn hình |
| Windows | **Chưa ai dùng bằng tay thật.** Trên máy Windows của GitHub: app mở được, kính lúp mở và đóng đúng, tự động focus tìm ra nút |
| macOS | **Chưa ai dùng bằng tay thật.** Trên máy Mac của GitHub: app mở được, tự động focus tìm ra nút. Kính lúp thì chưa thấy chạy lần nào |
| KDE và Wayland khác, màn hình phóng to khác 100% | **Chưa thử** |

Bạn có máy thuộc nhóm chưa thử? [Kể chúng tôi nghe](https://github.com/homanhluc/gesture-desktop-controller/issues), chạy được hay không đều quý. Lúc này đó là cách giúp nhiều nhất.

## Cách hoạt động

```mermaid
flowchart LR
  camera([Webcam]) --> vision[vision<br>21 điểm của bàn tay] --> gesture[gesture<br>ngón nào đang chạm]
  gesture --> pointer[pointer<br>con trỏ đi đâu] --> device
  gesture --> action[action<br>bấm, kéo, cuộn] --> device[device<br>chuột và phím] --> os([Desktop của bạn])
```

[MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/gesture_recognizer) tìm bàn tay bằng GPU. Trên laptop dùng Intel Iris Xe, việc đó mất khoảng 20 ms mỗi khung hình, phần hiểu cử chỉ sau đó chưa tới 1 ms ([số đo](knowledge/decisions.md)). App viết bằng Electron, React và TypeScript. Nó điều khiển chuột qua portal RemoteDesktop trên Wayland, XTEST trên X11, SendInput trên Windows và CGEvent trên macOS.

## Góp code

Không cần webcam vẫn làm được. Một bàn tay 3D diễn cử chỉ vào camera giả, app thật chạy trong desktop ảo, và một cửa sổ đứng ngoài báo lại từng cú bấm nó nhận được.

```bash
npm --prefix app ci && npm --prefix tooling ci
npm --prefix app test                 # unit test
npm --prefix tooling run e2e:x11      # cả app trong desktop X11 ảo, chỉ chạy trên Ubuntu
npm --prefix tooling run e2e:wayland  # như trên, trong desktop GNOME ảo
npm --prefix tooling run ui           # mọi trạng thái giao diện, kèm ảnh chụp
```

`node tooling/score.mjs` so hai bản của phần nhận cử chỉ trên cùng dữ liệu tay, nên đổi một ngưỡng là có số để xem.

Bắt đầu từ [CLAUDE.md](CLAUDE.md): file này chỉ ra vấn đề nào nằm ở phần mã nào, cho cả người lẫn AI. [knowledge/](knowledge) giải thích vì sao mọi thứ như hiện tại.

## Giới hạn đã biết

- Nút nhỏ thì phải kiên nhẫn. Con trỏ không chính xác bằng chuột thật.
- Mỗi lúc một bàn tay.
- Các ngưỡng được chỉnh theo tay của một người và một bàn tay ảo, tay bạn có thể khác.
- Trên Ubuntu, khoá màn hình không tự tắt camera. Hãy tắt app trước.
- Trên Windows, app không điều khiển được cửa sổ chạy bằng quyền quản trị.
