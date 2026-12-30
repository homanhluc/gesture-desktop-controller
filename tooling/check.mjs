// Tài liệu còn khớp code không: file và hằng số nhắc tới có thật, bảng cử chỉ và điểm dẫn con trỏ trong README đúng với bộ mặc định. Chạy: node tooling/check.mjs
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { loadModule } from './score/replay.mjs';

const ROOT = join(import.meta.dirname, '..');
/** Chỉ có trên máy đang dùng, máy mới chưa có. */
const LOCAL = /node_modules|recordings|results|\.cache|\/out\b/;
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

// Không đi vào .cache: trong đó có thư mục Wine trỏ ra cả ổ đĩa.
const tooling = readdirSync(join(ROOT, 'tooling'), { withFileTypes: true }).filter((e) => e.isDirectory() && !LOCAL.test(e.name)).map((e) => `tooling/${e.name}`);
const files = ['app/src', 'app/tests', 'app/scripts', ...tooling].flatMap((folder) => readdirSync(join(ROOT, folder), { recursive: true }).map((file) => `${folder}/${file}`))
  .concat(readdirSync(join(ROOT, 'tooling')).map((file) => `tooling/${file}`))
  .filter((file) => !LOCAL.test(file) && /\.(ts|tsx|mjs|py|sh|json)$/.test(file) && file !== 'tooling/check.mjs');
const names = new Set(files.map((file) => basename(file)));
const code = files.filter((file) => !file.includes('fixtures')).map(read).join('\n');
const words = new Set(code.match(/\w+/g));

const isFile = (path) => existsSync(join(ROOT, path)) || existsSync(join(ROOT, 'app/src', path)) || existsSync(join(ROOT, 'knowledge', path)) || (!path.includes('/') && names.has(path));
function missingIn(doc) {
  const quoted = [...read(doc).matchAll(/`([^`\n]+)`/g)].map(([, text]) => text);
  const paths = quoted.flatMap((text) => text.match(/^[\w.-]+\.(ts|tsx|mjs|py|sh|json|md)$|\b(app|tooling|knowledge|engines|shared|main|renderer)\/[\w./-]*\w/g) ?? []).filter((path) => !LOCAL.test(path));
  // Tên hằng số và hàm: đổi tên trong code mà quên tài liệu là phiên sau đi tìm một thứ không còn.
  const symbols = quoted.flatMap((text) => text.match(/^[A-Z][A-Z_]{3,}\b(?!\.)|^[a-z]+[A-Z]\w*/g) ?? []);
  return [...paths.filter((path) => !isFile(path)), ...symbols.filter((symbol) => !words.has(symbol))].map((name) => `${doc}: không thấy ${name}`);
}

const flatten = (node, prefix = '') => Object.entries(node).flatMap(([key, value]) => (typeof value === 'string' ? [[prefix + key, value]] : flatten(value, `${prefix}${key}.`)));
const rowsOf = (table) => table.trim().split('\n').map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));

async function wrongDefaults() {
  const [{ createProfiles }, { describeAction }] = await Promise.all(['shared/defaults.ts', 'shared/describe.ts'].map((path) => loadModule(join(ROOT, 'app/src'), path)));
  const text = Object.fromEntries(flatten(JSON.parse(read('app/src/shared/locales/vi.json'))));
  const say = (mapping) => { const [key, params = {}] = describeAction(mapping, 'linux'); return text[key].replace(/\{(\w+)\}/g, (_, name) => params[name]); };
  const tables = [...read('README.md').matchAll(/(?:^\|.*\n)+/gm)].map(([table]) => rowsOf(table));
  const profiles = createProfiles('linux');
  const point = `${text[`point.${profiles[0].pointer.point}`]} (mặc định)`;
  const wrongPoint = read('README.md').includes(point) ? [] : [`README.md: con trỏ mặc định phải là "${point}"`];
  return wrongPoint.concat(profiles.flatMap(({ kind, name, mappings }) => {
    const title = kind === 'airMouse' ? 'Việc' : name;
    const [header, , ...rows] = tables.find(([first]) => first[0] === 'Cử chỉ' && first.includes(title)) ?? [[]];
    const written = Object.fromEntries(rows.map((row) => [row[0], row[header.indexOf(title)]]).filter(([, does]) => does));
    const actual = Object.fromEntries(mappings.filter((m) => m.enabled).map((m) => [m.trigger.map((g) => text[`gesture.${g}`]).join(', '), say(m)]));
    return isDeepStrictEqual(written, actual) ? [] : [`README.md: bảng ${name} khác mặc định. Đúng ra là:\n${Object.entries(actual).map((pair) => `  ${pair.join(': ')}`).join('\n')}`];
  }));
}

const docs = ['CLAUDE.md', 'README.md', ...readdirSync(join(ROOT, 'knowledge')).map((file) => `knowledge/${file}`)];
const problems = [...docs.flatMap(missingIn), ...(await wrongDefaults())];
console.log(problems.join('\n') || `Khớp: ${docs.length} tài liệu`);
process.exitCode = problems.length > 0 ? 1 : 0;
