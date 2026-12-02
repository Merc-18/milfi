import { create } from 'zustand';

// Whether MilFi can reach its data right now. Financial data are only shown in
// "online"; every other state hides them instead of presenting what was loaded
// earlier as current.
//   online      the last request was answered (or none failed yet)
//   offline     the device says it has no network (navigator.onLine, events)
//   unreachable the device has a network, but Supabase did not answer a request
//   checking    the connection came back: data are being read again
// navigator.onLine === true is never taken as proof: only an answered request
// (or a completed reload in "checking") brings the app back to "online".
// A network failure never signs anyone out; session expiry and permissions
// keep their own states in the session store.
export function createConnectionStore({ isOnline = () => globalThis.navigator?.onLine !== false } = {}) {
  return create((set, get) => ({
    status: isOnline() ? 'online' : 'offline',
    wentOffline() { set({ status: 'offline' }); },
    wentOnline() { if (get().status !== 'online') set({ status: 'checking' }); },
    // Called on every answered request: after a failure, data are read again before showing them.
    reachable() { if (get().status === 'unreachable') set({ status: 'checking' }); },
    unreachable() {
      if (!isOnline()) set({ status: 'offline' });
      else if (get().status === 'online') set({ status: 'unreachable' });
    },
    retry() { if (get().status === 'unreachable') set({ status: 'checking' }); },
    // The reload started by "checking" finished.
    resolved(ok) {
      if (get().status !== 'checking') return;
      set({ status: !isOnline() ? 'offline' : ok ? 'online' : 'unreachable' });
    },
  }));
}

export const useConnectionStore = createConnectionStore();

// Follows the browser's online/offline events. Returns the function that stops.
export function watchConnection(store = useConnectionStore, target = globalThis.window) {
  if (!target?.addEventListener) return () => {};
  const offline = () => store.getState().wentOffline();
  const online = () => store.getState().wentOnline();
  target.addEventListener('offline', offline);
  target.addEventListener('online', online);
  return () => { target.removeEventListener('offline', offline); target.removeEventListener('online', online); };
}
