import assert from 'node:assert/strict';
import test from 'node:test';
import { createDatabase, seedSynthetic } from './helpers/pgHarness.js';
import { createPgRestClient } from './helpers/pgRestClient.js';
import { createMilfiPersistence } from '../src/application/persistence.js';
import { prepareContributionCommitment } from '../src/domain/controlContributions.js';
import { prepareControlEntry } from '../src/domain/controlLedger.js';
import { prepareFiorellaDemo } from '../src/domain/fiorellaSession.js';
import { lastChangeText, limaStamp } from '../src/presentation/lastChange.js';
import { createLastChangeStore } from '../src/store/lastChangeStore.js';

// "Última modificación" against the real schema, audit triggers and RLS (PGlite,
// SIMULATED identities, invented data only).
const db = await createDatabase();
const u = await seedSynthetic(db);
// Every request of a client is recorded, to check what is asked for.
const requests = [];
const client = user => {
  const base = createPgRestClient(db, user);
  return { ...base, from(table) {
    const query = base.from(table); const request = { table };
    requests.push(request);
    const select = query.select; const limit = query.limit;
    query.select = columns => { request.columns = columns; return select(columns); };
    query.limit = count => { request.limit = count; return limit(count); };
    return query;
  } };
};
const session = (user, householdId = u.household) => createMilfiPersistence(client(u[user]), { householdId });
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const recent = iso => Math.abs(Date.now() - Date.parse(iso)) < 60000;

test('no audited write yet: no change, for both people', async () => {
  for (const user of ['milton', 'fiorella']) assert.deepEqual(await session(user).loadLastChange(), { ok: true, change: null });
});

test("Fiorella's write in Finanzas de Fiorella is the last change for both people, read with two one-row queries", async () => {
  const plan = prepareFiorellaDemo({ kind: 'monthly-plan', period: { year: 2031, month: 1 }, expectedRevision: 0, eventId: 'e-1',
    occurredAt: '2031-01-01T00:00:00.000Z', id: crypto.randomUUID(), income: '3000', appliedFixedExpense: '1200' }, [], [], { origin: 'real' });
  assert.equal((await session('fiorella').saveFiorellaRecord(plan.value, null)).ok, true);
  for (const user of ['milton', 'fiorella']) {
    requests.length = 0;
    const { ok, change } = await session(user).loadLastChange();
    assert.equal(ok, true);
    assert.deepEqual([change.actor, change.module, recent(change.occurredAt)], ['fiorella', 'fiorella', true]);
    const audits = requests.filter(request => request.table === 'audit_events');
    assert.equal(audits.length, 2, 'one query per module');
    for (const audit of audits) {
      assert.equal(audit.limit, 1);
      assert.doesNotMatch(audit.columns, /before|after/, 'snapshots are never read');
    }
  }
});

test("Milton's Control movement and commitment become the last change; nothing private is exposed", async () => {
  const movement = prepareControlEntry({ id: crypto.randomUUID(), operationId: crypto.randomUUID(), householdId: u.household, expectedRevision: 0,
    actorId: 'milton', kind: 'deposit', purpose: 'savings', currency: 'PEN', amount: '123.45', contributorId: 'fiorella', period: { year: 2031, month: 2 },
    planPeriod: { year: 2031, month: 1 }, effectiveDate: '2031-02-03', description: 'Depósito inventado', provenanceNote: 'Prueba sintética' });
  assert.equal(movement.ok, true, JSON.stringify(movement.errors));
  assert.equal((await session('milton').saveControlEntry(movement.value, null)).ok, true);
  let { change } = await session('fiorella').loadLastChange();
  assert.deepEqual([change.actor, change.module], ['milton', 'control-mf']);
  const commitment = prepareContributionCommitment({ id: crypto.randomUUID(), contributorId: 'milton', currency: 'PEN', purpose: 'expenses',
    amount: '700', note: '', confirmed: true, period: { year: 2031, month: 2 } });
  assert.equal((await session('milton').saveContributionCommitment(commitment.value)).ok, true);
  ({ change } = await session('milton').loadLastChange());
  assert.deepEqual(Object.keys(change).sort(), ['actor', 'module', 'occurredAt']);
  const shown = JSON.stringify(lastChangeText({ status: 'ready', change }));
  assert.doesNotMatch(shown, UUID); assert.doesNotMatch(shown, /@|123\.45|700/);
});

test('a deletion is a change too', async () => {
  const goal = { id: crypto.randomUUID(), kind: 'savings-goal', title: 'Meta inventada', target: '100', months: '2', revision: 0 };
  const saved = await session('fiorella').saveFiorellaRecord(goal, null);
  await db.query("update public.audit_events set occurred_at = now() - interval '1 hour'");
  assert.equal((await session('fiorella').deleteSavingsGoal(saved.value)).ok, true);
  const { change } = await session('milton').loadLastChange();
  assert.deepEqual([change.actor, change.module, recent(change.occurredAt)], ['fiorella', 'fiorella', true]);
  const [row] = (await db.query("select action from public.audit_events order by id desc limit 1")).rows;
  assert.equal(row.action, 'delete');
});

test('an actor without a visible profile is not named, and other households see nothing (RLS)', async () => {
  await db.query(`insert into public.audit_events (household_id, module, table_name, record_id, action, actor_id, occurred_at)
    values ($1, 'control-mf', 'control_movements', $2, 'update', $3, now() + interval '1 minute')`, [u.household, crypto.randomUUID(), crypto.randomUUID()]);
  const { change } = await session('milton').loadLastChange();
  assert.equal(change.actor, null);
  assert.equal(lastChangeText({ status: 'ready', change }).value, limaStamp(change.occurredAt), 'only the date and time');
  // Someone else's household id, or no membership at all: the audit rows stay invisible.
  for (const user of ['otherOwner', 'outsider']) assert.deepEqual(await session(user).loadLastChange(), { ok: true, change: null });
  // A member of another household asking for its own household only sees that one (empty here).
  assert.deepEqual(await session('otherOwner', u.otherHousehold).loadLastChange(), { ok: true, change: null });
});

test('a failed read is an error, never a date', async () => {
  const failing = { from: () => ({ select() { return this; }, eq() { return this; }, order() { return this; }, limit() { return this; },
    then: resolve => resolve({ data: null, error: { code: '08006', message: 'sin red' } }) }) };
  const result = await createMilfiPersistence(failing, { householdId: u.household }).loadLastChange();
  assert.equal(result.ok, false);
  assert.deepEqual(lastChangeText({ status: 'error', change: null }), { value: 'No disponible', label: 'Última modificación: no disponible' });
});

test('header text: Peru time, names only Milton or Fiorella, states for loading, empty and off', () => {
  assert.equal(limaStamp('2026-11-30T14:27:00Z'), '30/11/2026 · 09:27');
  assert.equal(limaStamp('2027-01-01T04:59:00Z'), '31/12/2026 · 23:59', 'still the previous day in Lima');
  assert.deepEqual(lastChangeText({ status: 'ready', change: { occurredAt: '2026-11-30T14:27:00Z', actor: 'fiorella', module: 'fiorella' } }),
    { value: 'Fiorella · 30/11/2026 · 09:27',
      label: 'Última modificación: Fiorella, 30/11/2026 · 09:27 (hora de Perú), en Finanzas de Fiorella' });
  assert.equal(lastChangeText({ status: 'ready', change: null }).value, 'Sin cambios');
  assert.equal(lastChangeText({ status: 'loading', change: null }).busy, true);
  assert.equal(lastChangeText({ status: 'off', change: null }), null);
});

test('store: a session change drops the previous answer; a late answer of an old session is ignored', async () => {
  const store = createLastChangeStore();
  let release;
  const slow = { loadLastChange: () => new Promise(resolve => { release = resolve; }) };
  const fast = { loadLastChange: async () => ({ ok: true, change: { occurredAt: '2026-11-30T14:27:00Z', actor: 'milton', module: 'control-mf' } }) };
  store.getState().connect(slow);
  assert.equal(store.getState().status, 'loading');
  store.getState().connect(fast);
  await new Promise(resolve => setTimeout(resolve, 0));
  release({ ok: true, change: { occurredAt: '2020-01-01T00:00:00Z', actor: 'fiorella', module: 'fiorella' } });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(store.getState().change.actor, 'milton');
  store.getState().disconnect();
  assert.deepEqual([store.getState().status, store.getState().change], ['off', null]);
  store.getState().connect({});
  assert.equal(store.getState().status, 'off', 'a persistence without an audit read shows nothing (demo)');
});
