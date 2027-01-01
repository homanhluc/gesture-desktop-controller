import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { situationOf, type Facts } from '../src/renderer/ui/situation';
import { GROUPS, PRESET_IDS } from '../src/shared/actions';
import type { AppStatus, CameraStatus, ControlMode } from '../src/shared/ipc';
import en from '../src/shared/locales/en.json';
import vi from '../src/shared/locales/vi.json';
import { MODES as WHEEL_MODES } from '../src/shared/wheel';

const SOURCE = join(import.meta.dirname, '../src');
const code = readdirSync(SOURCE, { recursive: true, encoding: 'utf8' }).filter((file) => /\.tsx?$/.test(file)).map((file) => readFileSync(join(SOURCE, file), 'utf8')).join('\n');
const spaces = new Set(Object.keys(vi).map((key) => key.split('.')[0]!));
/** Mọi chuỗi trong mã có dạng một mã lời: từ giao diện, từ khay hệ thống và từ lỗi mà engine phát ra. */
const written = [...new Set([...code.matchAll(/'([a-z][a-zA-Z0-9]*)(\.[a-zA-Z]+)+'/g)].filter(([, space]) => spaces.has(space!)).map(([text]) => text.slice(1, -1)))];
/** Mã ghép lúc chạy, ví dụ `status.${status}`: chỉ biết phần đầu. */
const prefixes = [...new Set([...code.matchAll(/`([a-z]+\.)\$\{/g)].map((m) => m[1]!))];

const MODES: ControlMode[] = ['off', 'on', 'paused', 'calibrating', 'sampling', 'drilling'];
const STATUSES: AppStatus[] = ['ready', 'active', 'paused', 'noHand', 'cameraDisconnected', 'permissionRequired', 'error'];
const CAMERAS: CameraStatus[] = ['off', 'starting', 'running', 'denied', 'missing', 'busy', 'lost', 'error'];
const facts = (change: Partial<Facts>): Facts => ({ mode: 'on', status: 'active', displays: [], targetId: 'laptop', lesson: null, camera: { status: 'running', detail: null }, input: { status: 'ready', reason: null, missingDisplays: [] }, ...change });

describe('[U1] lời văn', () => {
  it('tiếng Việt và tiếng Anh có cùng bộ mã, không mã nào để trống', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(vi).sort());
    for (const [key, text] of [...Object.entries(vi), ...Object.entries(en)]) expect(text.trim(), key).not.toBe('');
  });

  it('chỗ điền giống nhau ở hai ngôn ngữ', () => {
    const slots = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const [key, text] of Object.entries(vi)) expect(slots((en as Record<string, string>)[key]!), key).toEqual(slots(text));
  });

  it('mọi mã viết trong mã nguồn đều có lời, kể cả mã lỗi của từng hệ điều hành', () => {
    expect(written).toEqual(expect.arrayContaining(['portal.waiting', 'darwin.accessibility', 'win32.libraryMissing', 'x11.noXtest', 'platform.unsupported', 'engine.crashed']));
    for (const key of written) expect(vi).toHaveProperty([key]);
  });

  it('không còn lời nào thừa', () => {
    expect(Object.keys(vi).filter((key) => !written.includes(key) && !prefixes.some((prefix) => key.startsWith(prefix)))).toEqual([]);
  });

  it('mọi trạng thái đều nói được chuyện đang xảy ra và phải làm gì tiếp', () => {
    for (const mode of MODES) for (const status of STATUSES) for (const camera of CAMERAS) {
      const { title, hint } = situationOf(facts({ mode, status, camera: { status: camera, detail: null } }));
      // Mất camera hay lỗi luôn đi kèm trạng thái camera hỏng hoặc mã lỗi, nên không có lời riêng khi camera đang chạy.
      const isReal = !['cameraDisconnected', 'permissionRequired', 'error'].includes(status) || !['off', 'running'].includes(camera);
      if (isReal) for (const [key] of [title, hint]) expect(vi, `${mode} ${status} ${camera}`).toHaveProperty([key]);
    }
  });

  it('các phần ghép lúc chạy có đủ lời', () => {
    const keys = [
      ...['left', 'double', 'drag', 'scroll'].map((name) => `act.${name}`), ...PRESET_IDS.map((id) => `do.${id}`),
      ...['move', 'index', 'scroll', 'rest'].map((name) => `guide.${name}`), ...['move', 'index', 'middle', 'scroll', 'burst', 'victory', 'four', 'rest'].map((name) => `guide.${name}.how`), ...['victory', 'four'].map((name) => `guide.${name}.quick`),
      ...['point', 'cancel', 'take', 'hold'].map((name) => `wheel.${name}`), ...WHEEL_MODES.map((name) => `mode.${name}`), ...GROUPS.map((name) => `group.${name}`),
      ...['everyday', 'builtin', 'taken', 'different', 'show', 'again'].map((name) => `sample.${name}`),
      ...['targetLost', 'configReset', 'configUpgraded', 'wheelAdded', 'modesAdded', 'screenLocked'].map((name) => `notice.${name}`), ...['taken', 'needsSetup', 'unsupported'].map((name) => `shortcut.${name}`),
      ...['rest', 'left', 'right', 'up', 'down', 'done', 'easy', 'tooClose', 'wrongWay'].map((name) => `calibration.${name}`), ...STATUSES.map((name) => `status.${name}`),
    ];
    for (const key of keys) expect(vi).toHaveProperty([key]);
  });

  it('mã lỗi của engine thắng mọi lời khác, lỗi lạ thì vẫn có lời kèm nguyên văn, và màn chưa được chia sẻ thì gọi đúng tên', () => {
    const input = (reason: string | null, missingDisplays: string[] = []): Facts['input'] => ({ status: 'error', reason, missingDisplays });
    expect(situationOf(facts({ mode: 'off', status: 'error', input: input('portal.denied') })).hint[0]).toBe('portal.denied');
    expect(situationOf(facts({ status: 'error', input: input('Error: abc') })).hint).toEqual(['input.failed', { detail: 'Error: abc' }]);
    expect(situationOf(facts({ input: input(null, ['laptop']) })).hint).toEqual(['portal.partial', { name: 'laptop' }]);
    expect(situationOf(facts({ input: input(null, ['desk']) })).hint).not.toContain('portal.partial');
    expect(situationOf(facts({ targetId: null, input: input(null, ['desk']) })).hint).toEqual(['portal.partial', { name: 'desk' }]);
    expect(situationOf(facts({ input: input(null, ['desk']) })).hint[0]).toBe('hint.active');
  });
});
