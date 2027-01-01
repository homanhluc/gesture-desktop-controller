// Chụp các trang web thật và ghi lại đúng chỗ nào bấm được, để `aim.mjs` chấm tự động focus. Chỉ chạy tay lúc cần trang mới: đây là chỗ duy nhất trong tooling/research/magnet gọi mạng.
// Trình duyệt trống, không đăng nhập. Ảnh và nhãn nằm trong tooling/.cache/focus/pages, không vào git vì là nội dung của người khác.
//   node tooling/research/magnet/collect.mjs [tên trang ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { LOCAL, SITES } from './sites.mjs';

export const FOLDER = join(import.meta.dirname, '../../.cache/focus/pages');
const SIZE = { width: 1920, height: 1080 };
/** Trang hiện dần: chờ thêm chừng này sau khi tải xong. */
const SETTLE_MS = 6000;
const LOAD_MS = 30_000;
/** Nhãn lấy cách nhau chừng này px. Nút nhỏ nhất còn bấm được cũng rộng gấp mấy lần. */
const STEP = 2;

/** Chạy trong trang: số hiệu của thứ bấm được nằm trên cùng ở từng ô `STEP` px, 0 là không bấm được, và khung của từng thứ. */
function labelsOf(step) {
  const ROLES = '[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=switch],[role=option],[role=treeitem],[role=combobox],[role=slider]';
  const NATIVE = `a[href],button,input:not([type=hidden]),select,textarea,summary,label,video[controls],[contenteditable=true],${ROLES}`;
  const ids = new Map();
  const kinds = [];
  const rows = [];
  const pointers = new Map();
  const isPointer = (e) => { if (!pointers.has(e)) pointers.set(e, getComputedStyle(e).cursor === 'pointer'); return pointers.get(e); };
  /** Thứ nhận cú bấm: phần tử chuẩn gần nhất, không có thì phần tử ngoài cùng còn hiện con trỏ hình bàn tay. */
  const ownerOf = (e) => {
    const native = e.closest(NATIVE);
    // Bấm vào nhãn cũng là bấm vào ô của nó. Nhãn không gắn với ô nào thì bấm không ra gì.
    if (native) return native.tagName === 'LABEL' ? native.control : native;
    if (!isPointer(e)) return null;
    let top = e;
    while (top.parentElement && isPointer(top.parentElement)) top = top.parentElement;
    return top;
  };
  for (let y = 0; y < innerHeight; y += step) {
    const row = [];
    for (let x = 0; x < innerWidth; x += step) {
      let e = document.elementFromPoint(x + 0.5, y + 0.5);
      while (e?.shadowRoot) { const inner = e.shadowRoot.elementFromPoint(x + 0.5, y + 0.5); if (!inner || inner === e) break; e = inner; }
      const owner = e && ownerOf(e);
      if (!owner) { row.push(0); continue; }
      if (!ids.has(owner)) {
        ids.set(owner, ids.size + 1);
        kinds.push({ tag: owner.tagName.toLowerCase(), type: owner.getAttribute('type') ?? owner.getAttribute('role') ?? '', hasText: Boolean(owner.textContent?.trim()), hasPicture: Boolean(owner.querySelector('img,video,picture,canvas')) });
      }
      row.push(ids.get(owner));
    }
    rows.push(row);
  }
  return { width: Math.ceil(innerWidth / step), height: Math.ceil(innerHeight / step), labels: rows.flat(), kinds };
}

if (process.argv[1] === import.meta.filename) {
  mkdirSync(FOLDER, { recursive: true });
  const wanted = process.argv.slice(2);
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-gpu'] });
  for (const { name, url, html, isDark = false } of [...SITES, ...LOCAL].filter((s) => wanted.length === 0 || wanted.includes(s.name))) {
    const tab = await browser.newPage({ viewport: SIZE, colorScheme: isDark ? 'dark' : 'light', locale: 'vi-VN' });
    try {
      if (html) await tab.setContent(html); else await tab.goto(url, { waitUntil: 'domcontentloaded', timeout: LOAD_MS });
      await tab.waitForTimeout(html ? 200 : SETTLE_MS);
      const png = await tab.screenshot({ animations: 'disabled' });
      const { labels, ...rest } = await tab.evaluate(labelsOf, STEP);
      writeFileSync(join(FOLDER, `${name}.png`), png);
      writeFileSync(join(FOLDER, `${name}.labels`), Buffer.from(new Uint16Array(labels).buffer));
      writeFileSync(join(FOLDER, `${name}.json`), JSON.stringify({ step: STEP, title: await tab.title(), ...rest }));
      console.log(`${name.padEnd(18)} ${rest.kinds.length} thứ bấm được, ${(100 * labels.filter(Boolean).length / labels.length).toFixed(0)}% mặt màn hình; ${await tab.title()}`);
    } catch (error) { console.log(`${name.padEnd(18)} bỏ: ${String(error).split('\n')[0]}`); }
    await tab.close();
  }
  await browser.close();
}
