import { fork, spawn, type ChildProcess, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { LENS_ZOOM } from '../../shared/config';
import type { LensReply } from './lensHost';

/** Mở và đóng kính lúp của hệ điều hành. Gọi bao nhiêu lần cũng được, chỉ lúc đổi mới có việc. */
export interface Lens { show(isOn: boolean): void }

/** Người dùng đang tự bật kính lúp của GNOME: không đụng vào. */
const ALREADY_ON = 3;
/**
 * Kính lúp có sẵn của GNOME, vẽ ngay trong compositor nên nét và không trễ. Nó là cài đặt của máy, nên phải trả lại đúng như cũ kể cả khi app bị giết:
 * tiến trình này đứng chờ đường ống từ app, app mất là ống đóng và nó tự trả. Không bám theo ô đang gõ, vì phần đó hỏi cây trợ năng của mọi ứng dụng và từng làm sập GNOME.
 * shortcut: mất điện đúng lúc kính đang mở thì lần sau vào máy kính vẫn bật, tắt bằng Super+Alt+8. Có người gặp thì ghi giá trị cũ ra file.
 */
const SCRIPT = `
trap '' INT TERM HUP
M=org.gnome.desktop.a11y.magnifier; A=org.gnome.desktop.a11y.applications
[ "$(gsettings get $A screen-magnifier-enabled)" = false ] || exit ${ALREADY_ON}
undo=
use() { undo="$undo gsettings set $M $1 \\"$(gsettings get $M $1)\\";"; gsettings set $M $1 "$2"; }
use focus-tracking none; use caret-tracking none; use mouse-tracking proportional
use screen-position full-screen; use lens-mode false; use mag-factor ${LENS_ZOOM}
gsettings set $A screen-magnifier-enabled true
cat >/dev/null
gsettings set $A screen-magnifier-enabled false
eval "$undo"`;

/** Kính lúp của GNOME. */
export class GnomeLens implements Lens {
  private child: ChildProcessWithoutNullStreams | null = null;
  private isWanted = false;
  constructor(private readonly log: (message: string) => void) {}

  show(isOn: boolean): void {
    if (isOn === this.isWanted) return;
    this.isWanted = isOn;
    if (!isOn) this.child?.stdin.end();
    // Lần trước còn đang trả lại cài đặt thì chờ nó xong, không thì lần này chép nhầm giá trị của kính làm giá trị cũ.
    else if (!this.child) this.open();
  }

  private open(): void {
    const child = spawn('sh', ['-c', SCRIPT], { detached: true });
    this.child = child;
    const fail = (error: Error) => this.log(`kính lúp lỗi: ${error.message}`);
    child.stdin.on('error', fail);
    child.stderr.on('data', (text) => fail(new Error(String(text).trim())));
    child.on('error', (error) => { this.child = null; fail(error); });
    child.on('exit', (code) => {
      this.child = null;
      if (code === 0 && this.isWanted) this.open();
    });
  }
}

/** Kính lúp của Windows và macOS, do tiến trình `file` giữ. Không mở được thì báo `onFail`, lần sau vẫn thử lại được. */
export class HostLens implements Lens {
  private child: ChildProcess | null = null;
  private isWanted = false;
  constructor(private readonly file: string, private readonly onFail: (reply: LensReply) => void) {}

  show(isOn: boolean): void {
    if (isOn === this.isWanted) return;
    this.isWanted = isOn;
    if (isOn) this.child ??= this.start();
    if (this.child?.connected) this.child.send(isOn);
  }

  private start(): ChildProcess {
    // Nhóm tiến trình riêng, như tiến trình canh chừng: Ctrl+C trong terminal không giết nó trước khi nó kịp thu màn hình lại.
    const child = fork(this.file, [], { detached: true, stdio: ['ignore', 'inherit', 'inherit', 'ipc'], windowsHide: true });
    child.on('message', (reply) => this.onFail(reply as LensReply));
    child.on('error', (error) => this.onFail({ error: error.message }));
    child.on('exit', (code) => {
      this.child = null;
      if (code !== 0) this.onFail({ error: `mã ${code}` });
    });
    return child;
  }
}
