/**
 * UiStateStore: where a component keeps a person's own settings (columns shown, their order) between
 * visits (components.md 2.4). The default is `localStorage`; an app can keep them on its server.
 * Values are JSON; `undefined` removes the key. A store that fails (private mode, quota) loses the
 * setting, never the screen.
 */
export interface UiStateStore {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

export const localStateStore: UiStateStore = {
  get(key) {
    try {
      const raw = globalThis.localStorage?.getItem(key);
      return raw === null || raw === undefined ? undefined : (JSON.parse(raw) as unknown);
    } catch {
      return undefined;
    }
  },
  set(key, value) {
    try {
      if (value === undefined) globalThis.localStorage?.removeItem(key);
      else globalThis.localStorage?.setItem(key, JSON.stringify(value));
    } catch {
      // keep going without the setting
    }
  },
};
