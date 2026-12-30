import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Config, Profile } from '../../shared/config';
import { activeProfile } from '../../shared/config';
import { translate } from '../../shared/i18n';
import type { AppApi, AppState, Live } from '../../shared/ipc';

declare global {
  interface Window { app: AppApi }
}

interface Store {
  state: AppState;
  profile: Profile;
  t: (key: string, params?: Record<string, string | number>) => string;
  update: (change: Partial<Config>) => void;
  updateProfile: (change: Partial<Profile>) => void;
}
const Context = createContext<Store | null>(null);
export const useApp = (): Store => useContext(Context)!;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  useEffect(() => {
    void window.app.getState().then(setState);
    return window.app.onState(setState);
  }, []);
  if (!state) return null;

  const { config } = state;
  const update = (change: Partial<Config>) => {
    const next = { ...config, ...change };
    // Hiện ngay thay đổi, nếu không con trượt sẽ giật lùi trong lúc chờ tiến trình chính trả lời.
    setState({ ...state, config: next });
    void window.app.saveConfig(next).then((result) => { if (!result.ok) void window.app.getState().then(setState); });
  };
  const updateProfile = (change: Partial<Profile>) => update({ profiles: config.profiles.map((p) => (p.id === config.profileId ? { ...p, ...change } : p)) });
  const t: Store['t'] = (key, params) => translate(config.language, key, params);
  return <Context value={{ state, profile: activeProfile(config), t, update, updateProfile }}>{children}</Context>;
}

/** Số liệu 30 lần mỗi giây: component tự chọn phần mình cần, chỉ vẽ lại khi phần đó đổi. Tắt điều khiển thì về giá trị đầu. */
export function useLive<T extends string | number | boolean | null>(select: (live: Live) => T, initial: T): T {
  const [value, setValue] = useState(initial);
  const { state } = useApp();
  useEffect(() => window.app.onLive((live) => setValue(select(live))), []);
  return state.mode === 'off' ? initial : value;
}
