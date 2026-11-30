import { useLastChangeStore } from './lastChangeStore.js';
import { useLedgerStore } from './ledgerStore.js';
import { useStore } from './useStore.js';

// Reads "Última modificación" again whenever either module reloads its data:
// after every saved change and when the window comes back. Several reloads in
// the same tick ask once. Returns the function that stops following.
export function followModuleReloads() {
  let pending = null;
  const reread = () => { if (!pending) pending = setTimeout(() => { pending = null; useLastChangeStore.getState().refresh(); }, 0); };
  const offFiorella = useStore.subscribe((state, previous) => {
    if (state.fiorellaDemoRecords !== previous.fiorellaDemoRecords || state.savingsGoals !== previous.savingsGoals) reread();
  });
  const offControl = useLedgerStore.subscribe((state, previous) => {
    if (state.records !== previous.records || state.commitments !== previous.commitments) reread();
  });
  return () => { clearTimeout(pending); offFiorella(); offControl(); };
}
