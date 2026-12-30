import type { Mapping } from './config';
import { isSwipe } from './gestures';

/** Mã lời văn mô tả thao tác của một cử chỉ. */
export function describeAction({ action: a, trigger }: Pick<Mapping, 'action' | 'trigger'>): [key: string, params?: Record<string, string>] {
  switch (a.type) {
    case 'scroll': return [isSwipe(trigger[0]!) ? `do.scroll.${trigger[0]}` : 'do.scroll'];
    case 'mouseHold': return [`do.mouseHold.${a.button}`];
    case 'click': return [`do.click.${a.button}.${a.count}`];
    case 'keys': return ['do.keys', { keys: a.keys }];
    case 'media': return [`do.media.${a.key}`];
    case 'display': return [`do.display.${a.to}`];
    default: return [`do.${a.type}`];
  }
}
