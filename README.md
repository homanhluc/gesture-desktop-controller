<img src="app/build/icon.png" width="120" alt="Logo">

# Gesture Desktop Controller

**Move, click and scroll your real desktop with one relaxed hand in front of a webcam.** Everything runs on your computer.

[Tiếng Việt](README.vi.md)

![A hand in the app's camera view moves the pointer, double-clicks a word, scrolls a document and opens the app chooser](docs/demo.gif)

<sub>Recorded in a test environment: the real app controlling a virtual GNOME desktop, with a 3D-rendered hand in place of the webcam.</sub>

**[Download for Linux, Windows or macOS](#install)** · [Run from source](#run-from-source)

## Why this one

- **Made for comfort.** Rest your arm on a desk, a sofa or a bed. Your wrist and fingers do the work, and a short calibration fits the whole screen into the range that feels easy to you.
- **Three fingers, one idea.** Thumb, index and middle finger do everything. There is no list of hand signs to memorise.
- **The pointer moves only when you ask.** Point your index finger and it follows. Curl the finger and it stays exactly where it was.
- **Nothing leaves your computer.** The hand tracking model ships with the app, and the app makes no network calls while it runs.
- **It lets go of the mouse.** If your hand disappears, the camera is unplugged or the app is killed in the middle of a drag, the button is released.

## Gestures

| | Do this | Your computer does this |
|:-:|---|---|
| <img src="docs/hand-move.svg" width="84" alt="Index finger pointing straight"> | Point your index finger straight, then move your hand | The pointer follows |
| <img src="docs/hand-index.svg" width="84" alt="Thumb touching index finger"> | Thumb touches index finger | Left click. Twice for a double click, hold and move to drag |
| <img src="docs/hand-middle.svg" width="84" alt="Thumb touching middle finger"> | Thumb touches middle finger, then lets go | Right click |
| <img src="docs/hand-scroll.svg" width="84" alt="Three fingertips pinched, with arrows up and down"> | Pinch thumb, index and middle finger, then move up or down | Scroll. Further is faster, back to where you started stops it |
| <img src="docs/hand-both.svg" width="84" alt="Three fingertips pinched, with a clock"> | Pinch all three and hold still for 2 seconds | Close the app you are using, same as Alt+F4 (Cmd+Q on macOS) |
| <img src="docs/hand-burst.svg" width="84" alt="Open hand with all fingers spread"> | From a pinch or curled fingers, spread your whole hand | Choose an app, same as the Win key (Mission Control on macOS) |
| <img src="docs/hand-rest.svg" width="84" alt="Loosely closed hand"> | Curl your index finger, make a fist or lower your hand | Nothing. The pointer stays put |

**Emergency stop:** <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>X</kbd>. **Turn on or pause:** <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>G</kbd>.
On GNOME Wayland these work after you press **Add shortcuts** in the app once.

![The app window: camera view with the tracked hand on the left, the list of gestures on the right](docs/app-en.png)

## Install

Download one file and open it. You do not need Git, Node.js or anything else, only a webcam.

| Your computer | Download | First time you open it |
|---|---|---|
| Windows | **[.exe](https://github.com/homanhluc/gesture-desktop-controller/releases/latest/download/Gesture-Desktop-Controller-win-x64.exe)** | Open the file. If a blue "Windows protected your PC" window appears, click **More info**, then **Run anyway** |
| Mac with Apple chip (M1 or newer) | **[.dmg](https://github.com/homanhluc/gesture-desktop-controller/releases/latest/download/Gesture-Desktop-Controller-mac-arm64.dmg)** | See [the steps for Mac](#mac) |
| Mac with Intel chip | **[.dmg](https://github.com/homanhluc/gesture-desktop-controller/releases/latest/download/Gesture-Desktop-Controller-mac-x64.dmg)** | See [the steps for Mac](#mac) |
| Ubuntu, Debian | **[.deb](https://github.com/homanhluc/gesture-desktop-controller/releases/latest/download/Gesture-Desktop-Controller-linux-x64.deb)** | Open the file and press **Install**, or run `sudo apt install ./Gesture-Desktop-Controller-linux-x64.deb` in the folder you saved it to |
| Other Linux | **[.AppImage](https://github.com/homanhluc/gesture-desktop-controller/releases/latest/download/Gesture-Desktop-Controller-linux-x64.AppImage)** | Allow the file to run as a program in its properties, then open it |

The warnings appear because the app is not signed with a paid Microsoft or Apple certificate.

### Mac

1. Open the `.dmg` and drag the app into **Applications**.
2. Open the app. macOS blocks it: press **Done**.
3. Go to **System Settings → Privacy & Security**, scroll down and press **Open Anyway**.
4. Press **Bật** (Turn on) in the app and allow the **Camera** and **Accessibility** when macOS asks.

After an update macOS may forget the Accessibility permission. If the pointer does not move, remove the app from that list and add it again.

### Update

Quit the app, download the new file from the same link and install it over the old one. Your settings stay.

**On Wayland**, the system asks for permission when you turn the app on. Select every screen, enable **Allow Remote Interaction**, then press **Share**. X11 asks for nothing.

The app starts in Vietnamese. For English, open the **Cài đặt** tab and change **Ngôn ngữ**.

## Run from source

For developers. To just use the app, [install it](#install) instead.

The same on Ubuntu, macOS and Windows. You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 22.12 or newer:

```bash
git clone https://github.com/homanhluc/gesture-desktop-controller.git
cd gesture-desktop-controller
node installs/run.mjs
```

The first run installs the libraries and downloads the hand model, so it takes a few minutes and needs a network connection.

- **Ubuntu 23.10 or newer** asks for your sudo password on the first run, and again when an update replaces the libraries. Ubuntu blocks the sandbox of apps that are not installed from a package, and this lets one helper file inside `app/node_modules` use it.
- **macOS** may list the Camera and Accessibility permissions under your terminal or Electron, not under the app's name.

To get the latest version, quit the app, then:

```bash
node installs/update.mjs
```

It pulls the new code, then installs and builds it. If you changed a file that the update also changes, it stops and leaves your work alone.

`node installs/run.mjs --record` (or `./installs/run.sh`) starts the same app and also records hand coordinates, never images, into `tooling/recordings/` on your computer. Use it when you want to find out why a gesture went wrong.

## Tips

- **Light your hand from the front.** In a dark room most webcams slow down and the pointer gets choppy. Avoid a bright window behind you.
- **Keep your palm facing the camera** and out of the way of your face.
- **Calibrate once.** Settings → Calibrate my reach. It takes a few seconds, and your hand then stays inside a small area.
- **Watch the three dots** at the top of the screen. White means the app sees your hand, yellow shows the fingers it is acting on. You can hide them in Settings.

## Privacy

- Camera images are processed in memory. They are never saved and never sent anywhere.
- The installed app keeps only its settings and a small text log, with no images and no hand coordinates.
- `node installs/run.mjs --record`, or its shortcut `./installs/run.sh`, is the only way to record hand coordinates. The files stay in `tooling/recordings/`, which git ignores. Delete them whenever you like.

## Where it has been tested

| System | Status |
|---|---|
| Ubuntu 24.04, GNOME 46, Wayland | Used on one real computer with three screens, and tested in a virtual desktop |
| Ubuntu 24.04, X11 | Tested in a virtual desktop with three screens |
| Windows, macOS | **Not tried on a real computer yet.** Only unit tests cover them |
| KDE and other Wayland desktops, display scaling other than 100% | **Not tried yet** |

Have one of the untested systems? [Tell us what happened](https://github.com/homanhluc/gesture-desktop-controller/issues), good or bad. It is the most useful help right now.

## How it works

```mermaid
flowchart LR
  camera([Webcam]) --> vision[vision<br>21 points of the hand] --> gesture[gesture<br>which fingers touch]
  gesture --> pointer[pointer<br>where to go] --> device
  gesture --> action[action<br>click, drag, scroll] --> device[device<br>mouse and keys] --> os([Your desktop])
```

[MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/gesture_recognizer) finds the hand on the GPU. On a laptop with Intel Iris Xe graphics that takes about 20 ms per frame, and the gesture logic after it takes well under 1 ms ([measurements](knowledge/decisions.md), in Vietnamese). The app is Electron, React and TypeScript. It moves the mouse through the RemoteDesktop portal on Wayland, XTEST on X11, SendInput on Windows and CGEvent on macOS.

## Contributing

You can work on this without a webcam. A 3D hand plays gestures into a fake camera, the real app runs in a virtual desktop, and a separate window reports every click it receives.

```bash
npm --prefix app ci && npm --prefix tooling ci
npm --prefix app test                 # unit tests
npm --prefix tooling run e2e:x11      # the whole app in a virtual X11 desktop, Ubuntu only
npm --prefix tooling run e2e:wayland  # the same in a virtual GNOME desktop
npm --prefix tooling run ui           # every state of the interface, with screenshots
```

`node tooling/score.mjs` compares two versions of the gesture code on the same hand data, so a change to a threshold comes with numbers.

Start with [CLAUDE.md](CLAUDE.md): it maps each problem to the code that owns it, for people and AI agents alike. [knowledge/](knowledge) explains why things are the way they are. Both are written in Vietnamese, and so are the code comments. Issues and pull requests in English are welcome.

## Known limits

- Small targets take patience. The pointer is less precise than a mouse.
- One hand at a time.
- Thresholds were tuned on one person's hand and a virtual one. Yours may differ.
- On Ubuntu, locking the screen does not turn the camera off. Stop the app first.
- On Windows, the app cannot control windows that run as administrator.
