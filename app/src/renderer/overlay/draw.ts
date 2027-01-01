import type { Icon } from '../ui/icons';

const SVG = 'http://www.w3.org/2000/svg';

/** Chỉ ghi khi chữ đổi, để trình đọc màn hình không đọc lại cùng một câu ở mỗi khung hình. */
export const setText = (node: HTMLElement, text: string): void => { if (node.textContent !== text) node.textContent = text; };

export function svg(name: string, attributes: Record<string, string | number>, ...children: readonly Node[]): SVGElement {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  node.append(...children);
  return node;
}

export function element(name: string, className: string, ...children: readonly (Node | string)[]): HTMLElement {
  const node = document.createElement(name);
  node.className = className;
  node.append(...children);
  return node;
}

/** Đặt kiểu riêng cho một phần tử. Phải đi đường này: CSP của app chặn thuộc tính `style`, đặt bằng `setAttribute` thì không có gì xảy ra. */
export function styled<T extends HTMLElement | SVGElement>(node: T, styles: Readonly<Record<string, string | number>>): T {
  for (const [name, value] of Object.entries(styles)) node.style.setProperty(name, String(value));
  return node;
}

/** Người dùng đã bảo hệ điều hành bớt chuyển động. */
export const isStill = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const drawIcon = ({ line, solid }: Icon): SVGElement => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' },
  ...(solid ? [svg('path', { class: 'solid', d: solid })] : []), ...(line ? [svg('path', { d: line })] : []));
