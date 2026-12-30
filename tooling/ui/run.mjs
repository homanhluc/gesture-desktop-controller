// Bấm thử giao diện như người dùng và soi từng trạng thái, trong desktop ảo. Ảnh chụp nằm ở tooling/.cache/ui/shots: script không thấy
// hết cái xấu, nên mở vài tấm ra xem. Dùng: npm --prefix tooling run ui   (chỉ vài ca: thêm -- <tên...>, tên ở cases.mjs)
import { CASES } from './cases.mjs';
import { build, openWindow } from './window.mjs';

if (process.env.GDC_RIG !== 'x11') throw new Error('Phải chạy trong tooling/rigs/x11.sh để cửa sổ thử không hiện lên desktop thật của bạn.');
const wanted = process.argv.slice(2);
let broken = 0;
build();
for (const { name, title, run } of CASES.filter((c) => wanted.length === 0 || wanted.includes(c.name))) {
  const checks = [];
  const check = (label, isOk, detail = '') => { checks.push({ label, isOk: Boolean(isOk), detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }); };
  const window = await openWindow();
  try {
    await run({ ...window, check });
    check('không có lỗi trong console', window.errors.length === 0, window.errors.join(' '));
    const refused = (await window.stub('calls')).filter(([method]) => method === 'rejected');
    check('app không từ chối cấu hình nào giao diện gửi đi', refused.length === 0, refused);
  } catch (error) {
    check('chạy hết ca thử', false, error.stack);
  } finally {
    await window.close();
  }
  const failed = checks.filter((c) => !c.isOk);
  broken += failed.length;
  console.log(`${failed.length === 0 ? 'ĐẠT ' : 'HỎNG'} ${name}: ${title} (${checks.length - failed.length}/${checks.length})`);
  for (const { label, detail } of failed) console.log(`   ✗ ${label}${detail ? `: ${detail}` : ''}`);
}
process.exit(broken === 0 ? 0 : 1);
