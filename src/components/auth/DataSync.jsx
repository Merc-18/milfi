import { useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useSessionStore } from '../../store/sessionStore.js';
import { useStore } from '../../store/useStore.js';
import { useLedgerStore } from '../../store/ledgerStore.js';
import { useLastChangeStore } from '../../store/lastChangeStore.js';
import { followModuleReloads } from '../../store/lastChangeSync.js';
import { useConnectionStore } from '../../store/connectionStore.js';
import { createMemoryControlPersistence } from '../../application/memoryControlPersistence.js';

const DEMO_CONTROL = createMemoryControlPersistence();
const RETRY_MS = 20000;

// Reads everything again from Supabase after the connection came back. Only a
// complete reload brings the app back to "online"; nothing is sent, because
// nothing is ever kept to be sent later.
async function reloadAfterReconnect() {
  const session = useSessionStore.getState();
  if (session.status === 'error') await session.retry();
  const { persistence } = useSessionStore.getState();
  if (!persistence) return useSessionStore.getState().status !== 'error';
  const results = await Promise.all([useStore.getState().refreshRemote(), useLedgerStore.getState().refresh()]);
  await useLastChangeStore.getState().refresh();
  return results.every(result => result.ok);
}

// Connects the modules to the database while an authorized session exists.
// Signing out or expiring disconnects them and clears every loaded record.
// Returning to the window reloads
// the data so changes made in another session or device become visible.
// "Última modificación" is read again whenever either module reloads: on
// connect, after every saved change and when the window comes back.
// When the connection returns (status "checking") everything is read again; while
// Supabase does not answer ("unreachable") it is tried again every 20 seconds.
export default function DataSync() {
  const connection = useConnectionStore(state => state.status);
  useEffect(() => {
    if (connection === 'unreachable') {
      const timer = setInterval(() => useConnectionStore.getState().retry(), RETRY_MS);
      return () => clearInterval(timer);
    }
    if (connection !== 'checking') return undefined;
    let current = true;
    reloadAfterReconnect().catch(() => false).then(ok => { if (current) useConnectionStore.getState().resolved(ok); });
    return () => { current = false; };
  }, [connection]);
  const { persistence, identity, demo } = useSessionStore(useShallow(state => ({ persistence: state.persistence,
    identity: state.profile?.identity ?? null, demo: state.mode === 'demo' })));
  useEffect(() => {
    if (persistence) {
      useLastChangeStore.getState().connect(persistence);
      useStore.getState().connectRemote(persistence);
      useLedgerStore.getState().connect(persistence, identity);
    } else {
      useLastChangeStore.getState().disconnect();
      useStore.getState().disconnectRemote();
      // Without an account Control runs on the same ledger, kept only in this tab.
      if (demo) useLedgerStore.getState().connect(DEMO_CONTROL, 'milton');
      else useLedgerStore.getState().disconnect();
    }
  }, [persistence, identity, demo]);
  useEffect(() => {
    if (!persistence) return undefined;
    return followModuleReloads();
  }, [persistence]);
  useEffect(() => {
    if (!persistence) return undefined;
    let last = 0;
    const refresh = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 5000) return;
      if (useConnectionStore.getState().status !== 'online') return;
      last = Date.now();
      useStore.getState().refreshRemote();
      useLedgerStore.getState().refresh();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [persistence]);
  return null;
}
