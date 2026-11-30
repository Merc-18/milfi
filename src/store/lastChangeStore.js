import { create } from 'zustand';

// "Última modificación": the last write persisted in MilFi, read from the audit
// trail of the connected household. Never derived from the browser's clock; on a
// failed read the change is unknown, not replaced. Off without a persistence
// that offers it (demo, signed out).
export function createLastChangeStore() {
  return create((set, get) => {
    let request = 0;
    return {
      source: null, status: 'off', change: null,
      connect(source) {
        if (get().source === source) return;
        set({ source, status: source?.loadLastChange ? 'loading' : 'off', change: null });
        get().refresh();
      },
      disconnect() { request += 1; set({ source: null, status: 'off', change: null }); },
      async refresh() {
        const { source } = get();
        if (!source?.loadLastChange) return;
        const current = ++request;
        let result;
        try { result = await source.loadLastChange(); } catch { result = { ok: false }; }
        // Only the newest request of the same connection may answer.
        if (current !== request || get().source !== source) return;
        set(result.ok ? { status: 'ready', change: result.change } : { status: 'error', change: null });
      },
    };
  });
}

export const useLastChangeStore = createLastChangeStore();
