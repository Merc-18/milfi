// TEST ONLY: mounts the real app routes with the stores connected to a fake
// persistence that serves invented records prepared by the test (PGlite + RPC).
// It never talks to Supabase and is not part of the application bundle.
import '../../src/index.css';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import AppRoutes from '../../src/routes/AppRoutes.jsx';
import { SessionViewContext } from '../../src/presentation/moduleAccess.js';
import { useStore } from '../../src/store/useStore.js';
import { useLedgerStore } from '../../src/store/ledgerStore.js';
import { createMemoryControlPersistence } from '../../src/application/memoryControlPersistence.js';
import { usePeriodStore } from '../../src/store/periodStore.js';
import { useLastChangeStore } from '../../src/store/lastChangeStore.js';
import { followModuleReloads } from '../../src/store/lastChangeSync.js';

let root = null;
let unfollow = null;
window.mountMilfi = async ({ fixture, identity, access, path, period }) => {
  root?.unmount();
  unfollow?.();
  // "Última modificación" as the audit would answer: fixture.lastChange, then every
  // successful write below. window.setLastChange stands for a change made on
  // another device; window.refreshModules is what returning to the window does.
  let lastChange = fixture.lastChange ?? { ok: true, change: null };
  const audited = (write, module) => async (...args) => {
    const result = await write(...args);
    if (result.ok) lastChange = { ok: true, change: { occurredAt: new Date().toISOString(), actor: identity, module } };
    return result;
  };
  window.setLastChange = value => { lastChange = value; };
  const control = createMemoryControlPersistence({ householdId: fixture.householdId, actor: identity,
    initialRecords: fixture.control.records, initialCommitments: fixture.control.commitments ?? [] });
  // window.failControlSaves (ids) makes those writes fail, to test partial failures.
  const saveControlEntry = audited(async (record, previous) => window.failControlSaves?.includes(record.id)
    ? { ok: false, errors: ['STALE_REVISION'] } : control.saveControlEntry(record, previous), 'control-mf');
  const persistence = { ...control, saveControlEntry, householdId: fixture.householdId,
    addControlReview: audited(control.addControlReview, 'control-mf'),
    saveContributionCommitment: audited(control.saveContributionCommitment, 'control-mf'),
    loadLastChange: async () => structuredClone(lastChange),
    loadFiorella: async () => structuredClone(fixture.fiorella), loadFiorellaHistory: async () => ({ ok: true, events: [] }),
    loadControl: control.loadControl, loadControlHistory: control.loadControlHistory };
  usePeriodStore.getState().selectPeriod(period);
  root = createRoot(document.getElementById('root'));
  root.render(<SessionViewContext.Provider value={{ mode: 'auth', status: 'ready', access }}>
    <MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter></SessionViewContext.Provider>);
  // After the first render: the layout's sync clears stores while no real session exists.
  await new Promise(resolve => setTimeout(resolve, 50));
  useLastChangeStore.getState().connect(persistence);
  unfollow = followModuleReloads();
  await useStore.getState().connectRemote(persistence);
  await useLedgerStore.getState().connect(persistence, identity);
  window.refreshModules = () => { useStore.getState().refreshRemote(); useLedgerStore.getState().refresh(); };
  window.controlSnapshot = async () => ({ householdId: fixture.householdId, fiorella: structuredClone(fixture.fiorella),
    control: await control.loadControl() });
  return true;
};
