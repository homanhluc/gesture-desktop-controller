import type { Icon } from './icons';

/** Hình của một việc, màu theo chữ quanh nó. */
export const IconMark = ({ icon: { line, solid } }: { icon: Icon }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    {solid && <path className="solid" d={solid} />}
    {line && <path d={line} />}
  </svg>
);
