import { hasText } from '../../shared/i18n';
import type { AppState } from '../../shared/ipc';

type Text = readonly [key: string, params?: Record<string, string>];
/**
 * Chuyện đang xảy ra và việc phải làm tiếp. `alert`: đang hỏng. `restart`: đang hỏng và phải tắt đi bật lại mới hết, vì app không tự thử lại.
 * `wait`: chờ một chút là xong.
 */
export interface Situation { title: Text; hint: Text; kind: 'calm' | 'wait' | 'alert' | 'restart' }

/** Chỉ hỏi những gì cần, để bài kiểm lời văn dựng được mọi tổ hợp. */
export type Facts = Pick<AppState, 'mode' | 'status' | 'displays' | 'targetId' | 'lesson'> & { camera: Pick<AppState['camera'], 'status' | 'detail'>; input: Pick<AppState['input'], 'status' | 'reason' | 'missingDisplays'> };

const say = (kind: Situation['kind'], title: string, ...[key, params]: Text): Situation => ({ kind, title: [title], hint: [key, params] });

export function situationOf({ mode, status, camera, input, displays, targetId, lesson }: Facts): Situation {
  if (input.reason === 'portal.waiting') return say('wait', 'title.waiting', input.reason);
  // Lỗi lạ thì `reason` là nguyên văn của hệ điều hành, chưa có lời dịch.
  if (input.reason) {
    const title = input.status === 'unsupported' ? 'status.error' : `status.${status}`;
    return hasText(input.reason) ? say('restart', title, input.reason) : say('restart', title, 'input.failed', { detail: input.reason });
  }
  if (camera.detail === 'engine.crashed') return say('alert', 'status.error', camera.detail);
  if (mode === 'calibrating') return say('calm', 'title.calibrating', 'hint.calibrating');
  if (camera.status === 'starting') return say('wait', 'title.starting', 'camera.starting');
  if (camera.status !== 'off' && camera.status !== 'running') return say(camera.status === 'denied' ? 'restart' : 'alert', `status.${status}`, `camera.${camera.status}`);
  if (mode === 'sampling') return say('calm', 'title.sampling', 'hint.sampling');
  if (lesson?.type === 'drill') return say('calm', `cue.${lesson.cue}`, lesson.n === 0 ? 'hint.drillStart' : `cue.${lesson.cue}.how`);
  const unshared = input.missingDisplays.find((id) => targetId === null || id === targetId);
  if (mode !== 'off' && unshared) return say('restart', 'status.permissionRequired', 'portal.partial', { name: displays.find((d) => d.id === unshared)?.name ?? unshared });
  return say('calm', `status.${status}`, `hint.${status}`);
}
