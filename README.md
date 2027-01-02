<img src="app/build/icon.png" width="120" alt="Logo">

# Gesture Desktop Controller

**Move, click and scroll your real desktop with one relaxed hand in front of a webcam.** Everything runs on your computer.

[Tiếng Việt](README.vi.md)

![A hand in the app's camera view moves the pointer, double-clicks a word, copies it from the quick wheel, scrolls and opens the app chooser](docs/demo.gif)

<sub>Recorded in a test environment: the real app controlling a virtual GNOME desktop, with a 3D-rendered hand in place of the webcam.</sub>

**[Download for Linux, Windows or macOS](#install)** · [Run from source](#run-from-source)

## Why this one

- **Made for comfort.** Rest your arm on a desk, a sofa or a bed. Your wrist and fingers do the work, and a short calibration fits the whole screen into the range that feels easy to you.
- **Three fingers, one idea.** Thumb, index and middle finger do everything a mouse does. There is no list of hand signs to memorise.
- **The pointer moves only when you ask.** Point your index finger and it follows. Curl the finger and it stays exactly where it was.
- **Nothing leaves your computer.** The hand tracking model ships with the app, and the app makes no network calls while it runs.
- **It lets go of the mouse.** If your hand disappears, the camera is unplugged or the app is killed in the middle of a drag, the button is released.

## Gestures

| | Do this | Your computer does this |
|:-:|---|---|
| <img src="docs/hand-move.svg" width="84" alt="Index finger pointing straight"> | Point your index finger straight, then move the finger or wrist | The pointer follows |
| <img src="docs/hand-index.svg" width="84" alt="Thumb touching index finger"> | Thumb touches index finger | Left click. Twice for a double click, hold and move to drag |
| <img src="docs/hand-middle.svg" width="84" alt="Thumb touching middle finger"> | Thumb touches middle finger, then lets go | Right click. Keep holding for almost a second to zoom in |
| <img src="docs/hand-scroll.svg" width="84" alt="A fist with the thumb out, with curved arrows around the thumb"> | Make a fist with only your thumb out, pause for a beat, then rock your wrist | Scroll. Thumb up scrolls down, thumb down scrolls up. Rock slowly and the page follows; flick and it glides on. Bringing your thumb back does not move the page. To change direction, pause for half a second |
| <img src="docs/hand-victory.svg" width="84" alt="V sign with index and middle finger, with a ring of six dots"> | Make a V sign: index and middle finger straight and wide apart, thumb tucked in | Opens the **quick wheel** around the pointer right away. Point at an item and tap as for a left click to pick it, or lower your hand to cancel |
| <img src="docs/hand-four.svg" width="84" alt="Four straight fingers, thumb folded in"> | Hold up four straight fingers, thumb folded into the palm | Opens the **mode wheel** at once |
| <img src="docs/hand-burst.svg" width="84" alt="Thumb, index and middle fingers spread, the other two curled"> | From a resting fist, flick out your thumb, index and middle fingers and keep the other two curled | Choose an app, same as the Win key (Mission Control on macOS) |
| <img src="docs/hand-rest.svg" width="84" alt="Loosely closed hand"> | Curl your index finger, make a fist or lower your hand | Nothing. The pointer stays put |

**Resting your chin on your hand does nothing.** The app sees that the hand is touching your face and leaves the mouse alone. Scratching your head is not always recognised.

**Several displays.** Push the pointer past an edge to reach the next display, even while dragging a window. To keep it on one display, choose that display in **Settings**.

**The quick wheel** holds six everyday actions, one per direction: back, copy, paste, Enter, Esc and close the app. Closing the app also needs you to hold the tap for a second. To put something else in the wheel, open the **How to use** page, press **Change** next to Quick wheel, then press the item you want to replace.

**The mode wheel** holds six modes: window, slides, media, reading, editing and browser. Pick one and its six actions appear straight away; pick an action and you are back to normal. On volume or zoom, keep holding to repeat. These items can be changed with **Change** too.

**The magnifier** makes small buttons easy to hit. Hold your thumb on your middle finger until the whole screen zooms in to 2.5 times its size; the pointer slows down to match. Tap to click and it zooms back out. Holding again, making a fist or lowering your hand also closes it. It uses the magnifier built into your system:

- **Linux with GNOME**: on by default. Your own magnifier settings are put back afterwards.
- **Windows (beta)**: off until you turn it on in **Settings**.
- **macOS (beta)**: off until you turn it on in **Settings**. First open System Settings, Accessibility, Zoom, and turn on “Use keyboard shortcuts to zoom”. macOS decides how far it zooms in.

**Auto focus (experimental)** draws a red outline around the button or text under your pointer, or the nearest one, when you slow down, and a quick tap lands on it. Holding and dragging still start exactly where the pointer is. In our test on 20 real web pages, aiming about 14 px off, clicks that hit went from 63% to 75%, and clicks on the wrong button went from 9% to 11%. So it is off until you turn it on in **Settings**. It looks at your screen only in memory and only on your computer.

- **Windows, and Linux on X11**: nothing else to set up.
- **macOS**: needs Screen Recording access. The app opens the right page; restart the app after allowing it.
- **Linux, GNOME on Wayland**: if you do not see it in Settings, run `sudo apt install gstreamer1.0-tools gstreamer1.0-pipewire` and restart the app. Other Wayland desktops do not have it.

**Change a built-in gesture.** Right click, Choose an app, Quick wheel and the mode wheel all have a **Change** button. Give that hand shape another job, or keep the job and show a new hand shape three times. One button always puts it back.

**Your own gestures.** Open **My gestures**, pick an action (volume, copy, switch tab, screenshot…) or a key combination, then show the hand shape three times. From then on, holding it still for half a second does that action. You can have six.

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

The app starts in English. For Vietnamese, open the **Settings** tab and change **Language**.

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
- **Calibrate once per posture.** Settings → Calibrate my reach, once sitting up and once lying down, for example. The app remembers up to six postures and switches by itself when your head moves to the other spot. It takes a few seconds. Keep your arm resting and move only your finger and wrist: from then on that much movement covers the whole screen. If you prop your elbow, lean your forearm back for up and forward for down: the app learns that instead.
- **Hand far away or pointer shaky?** Settings → Picture → Sharp asks for a 1920×1080 image. Smooth asks for 60 frames per second, which helps only if your webcam can do it.
- **Watch the mark next to the pointer.** It is one small red drop while you move, and grows into a large stamp with a picture of what is happening, easy to read from across the room. You can hide it in Settings.

## What it costs your computer

Measured on a 12-thread Intel Core laptop with Iris Xe graphics, Ubuntu 24.04, camera at 1280×720 and 30 frames per second (Standard picture, the default):

| When | CPU, % of **one** core | RAM |
|---|---|---|
| App open, camera off | 0% | about 240 MB |
| On, no hand in view for over 5 seconds | about 18% | about 660 MB |
| Controlling, app window small or closed | 40–45% | about 1.1 GB |
| Controlling, app window open large | 75–85% | about 1.15 GB |

- 50% of one core is about 4% of the whole 12-thread machine. Each frame takes about 20 ms to process, out of the 33 ms until the next one. Graphics load in percent and battery drain have not been measured.
- **Close the app window while you use it to save power.** The app keeps running in the system tray, it just stops drawing the camera picture.
- **You can leave it on while you rest.** After 5 seconds without a hand it only looks about 10 times a second, and goes back to full speed when your hand returns.
- These are estimates: measured in a virtual desktop, including the hand-coordinate recording that the installed app does not do. Another computer, a sharper camera picture or a hot machine gives other numbers. Measure your own, in about two minutes: `tooling/rigs/wayland.sh node tooling/research/rust/app-cost.mjs`.

## Privacy

- Camera images are processed in memory. They are never saved and never sent anywhere.
- The app looks at your screen only while auto focus is on and you are controlling. Those pictures stay in memory too, each one replacing the last.
- The installed app keeps only its settings and a small text log, with no images and no hand coordinates.
- `node installs/run.mjs --record`, or its shortcut `./installs/run.sh`, is the only way to record hand coordinates. The files stay in `tooling/recordings/`, which git ignores. Delete them whenever you like.

## Where it has been tested

| System | Status |
|---|---|
| Ubuntu 24.04, GNOME 46, Wayland | Used on one real computer with three screens, and tested in a virtual desktop |
| Ubuntu 24.04, X11 | Tested in a virtual desktop with three screens |
| Windows | **Nobody has used it with a real hand yet.** On GitHub's Windows machines the app starts, the magnifier opens and closes, and auto focus finds a button |
| macOS | **Nobody has used it with a real hand yet.** On GitHub's Macs the app starts and auto focus finds a button. The magnifier itself has not been seen working |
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
