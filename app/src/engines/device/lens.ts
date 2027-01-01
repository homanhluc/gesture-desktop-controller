import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { LENS_ZOOM } from '../../shared/config';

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

/** Mở và đóng kính lúp của hệ điều hành. Gọi bao nhiêu lần cũng được, chỉ lúc đổi mới có việc. */
export class Lens {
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
