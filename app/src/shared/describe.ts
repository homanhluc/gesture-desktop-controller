import type { Mapping } from './config';
import { isSwipe } from './gestures';
import type { PlatformInfo } from './ipc';

type Os = PlatformInfo['os'];

/** Phím hay dùng, gọi theo việc nó làm. Trên macOS các phím này đi với Cmd, kể cả quay lại trang trước. */
export function namedKeys(os: Os): Record<string, string> {
  const [command, history] = os === 'darwin' ? ['Super', 'Super'] : ['Ctrl', 'Alt'];
  return {
    [`${history}+Left`]: 'back', [`${history}+Right`]: 'forward', [`${command}+T`]: 'newTab', [`${command}+W`]: 'closeTab',
    Enter: 'enter', Escape: 'escape', Space: 'space', Left: 'left', Right: 'right', [`${command}+C`]: 'copy', [`${command}+V`]: 'paste', [`${command}+Z`]: 'undo',
  };
}

/** Mã lời văn cho việc mà một cử chỉ làm. */
export function describeAction({ action: a, trigger }: Pick<Mapping, 'action' | 'trigger'>, os: Os): [key: string, params?: Record<string, string>] {
  switch (a.type) {
    case 'scroll': return [isSwipe(trigger[0]!) ? `do.scroll.${trigger[0]}` : 'do.scroll'];
    case 'mouseHold': return [`do.mouseHold.${a.button}`];
    case 'click': return [`do.click.${a.button}.${a.count}`];
    case 'keys': {
      const name = namedKeys(os)[a.keys];
      return [name ? `do.keys.${name}` : 'do.keys', { keys: a.keys }];
    }
    case 'media': return [`do.media.${a.key}`];
    case 'display': return [`do.display.${a.to}`];
    default: return [`do.${a.type}`];
  }
}
