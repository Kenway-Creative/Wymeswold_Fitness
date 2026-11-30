import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, Snapshot } from './api';
import type { Profile } from './domain/types';

interface AppState {
  profile: Profile | null;
  ready: boolean;
  data: Snapshot | null;
  refresh(): Promise<void>;
  /** Runs an action, refreshes data, shows a toast. Returns true on success. */
  run(action: () => Promise<unknown>, success?: string): Promise<boolean>;
  setProfileFromServer(): Promise<void>;
  toast: { text: string; kind: 'ok' | 'error' } | null;
  showToast(text: string, kind?: 'ok' | 'error'): void;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<Snapshot | null>(null);
  const [toast, setToast] = useState<AppState['toast']>(null);
  const timer = useRef<number>();

  const showToast = useCallback((text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), kind === 'error' ? 5000 : 3000);
  }, []);

  const refresh = useCallback(async () => {
    const p = await api.currentProfile();
    setProfile(p);
    setData(p ? await api.load() : null);
  }, []);

  const setProfileFromServer = refresh;

  const run = useCallback(
    async (action: () => Promise<unknown>, success?: string) => {
      try {
        await action();
        await refresh();
        if (success) showToast(success);
        return true;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Something went wrong', 'error');
        await refresh().catch(() => undefined);
        return false;
      }
    },
    [refresh, showToast],
  );

  useEffect(() => {
    refresh()
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, [refresh]);

  return <Ctx.Provider value={{ profile, ready, data, refresh, run, setProfileFromServer, toast, showToast }}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside provider');
  return v;
}

/** Data is always loaded when a signed-in screen renders. */
export function useData() {
  const { data, profile } = useApp();
  return { snap: data!, db: data!.db, counts: data!.counts, me: profile! };
}
