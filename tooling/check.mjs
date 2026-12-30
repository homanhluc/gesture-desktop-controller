// Tài liệu còn khớp code không: file, hằng số và hàm nhắc tới có thật. Chạy: node tooling/check.mjs
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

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

// decisions.md là nhật ký: tên cũ trong đó là đúng.
const docs = ['CLAUDE.md', 'README.md', 'README.vi.md', ...readdirSync(join(ROOT, 'knowledge')).filter((file) => file !== 'decisions.md').map((file) => `knowledge/${file}`)];
const problems = docs.flatMap(missingIn);
console.log(problems.join('\n') || `Khớp: ${docs.length} tài liệu`);
process.exitCode = problems.length > 0 ? 1 : 0;
