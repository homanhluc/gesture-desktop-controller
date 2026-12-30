import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../src', import.meta.url));
/** Mỗi engine được dùng những engine nào. `session.ts` và phần ngoài engines/ thì ghép chúng lại. */
const MAY_USE: Readonly<Record<string, readonly string[]>> = {
  vision: ['gesture'], gesture: [], pointer: ['gesture'], action: ['gesture'], device: ['pointer', 'action'],
};

const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
const engineOf = (path: string): string | null => {
  const [folder, engine, ...rest] = path.split(sep);
  return folder === 'engines' && engine && rest.length > 0 ? engine : null;
};
const uses = files.flatMap((file) =>
  [...readFileSync(join(SRC, file), 'utf8').matchAll(/from '(\.[^']+)'/g)].map(([, path]) => ({ file, engine: engineOf(file), target: relative(SRC, join(SRC, file, '..', path!)) })));
const isInside = (target: string, engine: string) => target === join('engines', engine) || target.startsWith(join('engines', engine) + sep);

describe('ranh giới giữa các engine', () => {
  it('có đủ năm engine và mỗi engine có một cửa vào', () => {
    for (const engine of Object.keys(MAY_USE)) expect(files).toContain(join('engines', engine, 'index.ts'));
    expect(new Set(files.map(engineOf).filter(Boolean))).toEqual(new Set(Object.keys(MAY_USE)));
  });

  it('bên ngoài chỉ dùng một engine qua cửa vào của nó, nên thay phần bên trong không ảnh hưởng ai', () => {
    const intrusions = uses.filter(({ engine, target }) => Object.keys(MAY_USE).some((other) => other !== engine && isInside(target, other) && target !== join('engines', other)));
    expect(intrusions.map(({ file, target }) => `${file} → ${target}`)).toEqual([]);
  });

  it('engine chỉ phụ thuộc vào engine đứng trước nó', () => {
    const wrong = uses.filter(({ engine, target }) => engine && Object.keys(MAY_USE).some((other) => other !== engine && isInside(target, other) && !MAY_USE[engine]!.includes(other)));
    expect(wrong.map(({ file, target }) => `${file} → ${target}`)).toEqual([]);
  });

  it('không engine nào gọi ngược ra phần main hay giao diện', () => {
    expect(uses.filter(({ engine, target }) => engine && !target.startsWith('engines') && !target.startsWith('shared')).map(({ file, target }) => `${file} → ${target}`)).toEqual([]);
  });
});
