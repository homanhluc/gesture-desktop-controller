import { PAGES } from './pages.mjs';

/** Trang công khai, không cần đăng nhập. `isHeld` là phần chỉ dùng để chấm lần cuối: không nhìn vào đó lúc chọn ngưỡng. */
export const SITES = [
  { name: 'wikipedia', url: 'https://en.wikipedia.org/wiki/Fitts%27s_law' },
  { name: 'hacker-news', url: 'https://news.ycombinator.com/' },
  { name: 'github', url: 'https://github.com/electron/electron' },
  { name: 'github-toi', url: 'https://github.com/electron/electron/issues', isDark: true },
  { name: 'vnexpress', url: 'https://vnexpress.net/' },
  { name: 'vscode', url: 'https://vscode.dev/', isDark: true },
  { name: 'mdn', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/flex' },
  { name: 'youtube-tim', url: 'https://www.youtube.com/results?search_query=piano' },
  { name: 'photopea', url: 'https://www.photopea.com/', isDark: true },
  { name: 'dang-nhap', url: 'https://github.com/login' },
  { name: 'tuoitre', url: 'https://tuoitre.vn/', isHeld: true },
  { name: 'tailwind', url: 'https://tailwindcss.com/docs/flex', isDark: true, isHeld: true },
  { name: 'gitlab', url: 'https://gitlab.com/gitlab-org/gitlab', isHeld: true },
  { name: 'ban-do', url: 'https://www.google.com/maps/@10.78,106.70,12z', isHeld: true },
  { name: 'python-docs', url: 'https://docs.python.org/3/library/functions.html', isHeld: true },
  { name: 'cua-hang', url: 'https://www.thegioididong.com/dtdd', isHeld: true },
  { name: 'excalidraw', url: 'https://excalidraw.com/', isHeld: true },
  { name: 'so-do', url: 'https://app.diagrams.net/?splash=0', isHeld: true },
  { name: 'tinhte', url: 'https://tinhte.vn/', isHeld: true },
  { name: 'spotify', url: 'https://open.spotify.com/', isDark: true, isHeld: true },
];
/** Các trang viết tay cũ, để số mới còn so được với số trong decisions.md. */
export const LOCAL = Object.entries(PAGES).map(([title, html], i) => ({ name: `viet-tay-${i + 1}`, title, html: html.replaceAll('<a>', '<a href="#">') }));
