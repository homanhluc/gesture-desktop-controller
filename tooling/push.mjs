// Gom mọi thay đổi, commit với tiêu đề tự đặt theo phần đã đổi, rồi push nhánh đang đứng: node tooling/push.mjs
import { execFileSync } from 'node:child_process';
import { basename, join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const MAX_AREAS = 3;
const VERBS = { A: 'add', D: 'remove' };
/** Chỉ đụng tới một trong các phần này thì đó cũng là loại của commit; còn lại là chore. */
const TYPES = { docs: 'docs', tests: 'test', ci: 'ci' };
const AREAS = [
  [/^app\/src\/engines\/(\w+)\//, null], [/^app\/src\/renderer\//, 'ui'], [/^app\/src\/(\w+)\//, null], [/^app\/tests\//, 'tests'],
  [/^(docs|knowledge)\/|\.md$/, 'docs'], [/^\.github\//, 'ci'], [/^(\w+)\//, null],
];

function areaOf(path) {
  const [pattern, name] = AREAS.find(([p]) => p.test(path)) ?? [];
  return pattern ? (name ?? path.match(pattern)[1]) : basename(path);
}

/** `changes` là các cặp [A, M hoặc D, đường dẫn]. Phần đổi nhiều file nhất đứng trước. */
export function titleOf(changes) {
  const kinds = new Set(changes.map(([kind]) => kind));
  const verb = (kinds.size === 1 && VERBS[changes[0][0]]) || 'update';
  const counts = Map.groupBy(changes, ([, path]) => areaOf(path));
  const areas = [...counts].sort(([, a], [, b]) => b.length - a.length).map(([area]) => area);
  const type = (areas.length === 1 && TYPES[areas[0]]) || 'chore';
  if (changes.length === 1) return `${type}: ${verb} ${basename(changes[0][1])}`;
  return `${type}: ${verb} ${areas.slice(0, MAX_AREAS).join(', ')}${areas.length > MAX_AREAS ? ', ...' : ''} (${changes.length} files)`;
}

function main() {
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, stdio: 'inherit' });
  git('add', '--all');
  const fields = execFileSync('git', ['diff', '--cached', '--name-status', '--no-renames', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').slice(0, -1);
  const changes = fields.flatMap((kind, i) => (i % 2 === 0 ? [[kind, fields[i + 1]]] : []));
  if (changes.length > 0) git('commit', '--message', titleOf(changes));
  else console.log('Không có gì mới để commit.');
  // Lần trước commit xong mà push hỏng thì lần này đẩy nốt.
  git('push', '--set-upstream', 'origin', 'HEAD');
}

if (process.argv[1] === import.meta.filename) {
  try {
    main();
  } catch (error) {
    // Git đã tự in lý do. Commit xong mà push bị từ chối thì commit vẫn còn trên máy.
    console.error(`\nDừng lại: ${error.message}`);
    process.exitCode = 1;
  }
}
