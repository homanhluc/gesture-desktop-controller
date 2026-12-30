import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { protocol, session } from 'electron';

export const ORIGIN = 'app://app';
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
};
/** Không có nguồn mạng nào: app chỉ đọc file đi kèm. wasm-unsafe-eval cần cho MediaPipe. */
const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

/** Phục vụ giao diện, WASM và model từ thư mục đóng gói. */
export function serveAssets(root: string): void {
  protocol.handle('app', async (request) => {
    const file = normalize(join(root, decodeURIComponent(new URL(request.url).pathname)));
    if (!file.startsWith(root + sep)) return new Response(null, { status: 403 });
    try {
      return new Response(new Uint8Array(await readFile(file)), { headers: { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-security-policy': CSP } });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

/** Chỉ cho phép camera, chỉ cho trang của chính app. Micro, thông báo, vị trí… đều bị từ chối. */
export function restrictPermissions(): void {
  const isOurs = (url: string | undefined) => url !== undefined && URL.canParse(url) && new URL(url).protocol === 'app:';
  session.defaultSession.setPermissionRequestHandler((_, permission, allow, details) => {
    const types = 'mediaTypes' in details ? (details.mediaTypes ?? []) : [];
    allow(permission === 'media' && isOurs(details.requestingUrl) && types.length > 0 && types.every((t) => t === 'video'));
  });
  session.defaultSession.setPermissionCheckHandler((_, permission, origin, details) => permission === 'media' && isOurs(origin) && details.mediaType !== 'audio');
}
