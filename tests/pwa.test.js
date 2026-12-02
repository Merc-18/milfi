import assert from 'node:assert/strict';
import test from 'node:test';
import { createGuardedFetch, networkErrorCode } from '../src/infrastructure/network.js';
import { authErrorCode } from '../src/infrastructure/supabase/authGateway.js';
import { createRepository, persistenceErrorCode } from '../src/infrastructure/supabase/repositories.js';
import { createConnectionStore, watchConnection } from '../src/store/connectionStore.js';
import { createSessionStore } from '../src/store/sessionStore.js';
import { detectPlatform, installGuide, promptInstall, watchInstall } from '../src/pwa/install.js';
import { controlExplanation } from '../src/presentation/control.js';
import { sessionResultMessage } from '../src/presentation/fiorellaSession.js';

// Synthetic requests and identities only: no Supabase project or network is used.
const configured = { status: 'configured', url: 'https://example.invalid', key: 'sb_publishable_synthetic' };
const user = { id: 'synthetic-user', email: 'persona@example.invalid' };

test('network: offline requests never leave the browser; failures are named', async () => {
  const sent = [];
  const reports = [];
  let online = false;
  const fetch = createGuardedFetch({ fetch: async (url, init) => { sent.push([init?.method ?? 'GET', url]); return { ok: true }; },
    isOnline: () => online, onReachable: () => reports.push('reachable'), onUnreachable: () => reports.push('unreachable') });
  for (const method of ['POST', 'PATCH', 'DELETE', 'GET']) {
    await assert.rejects(fetch('https://example.invalid/rest/v1/x', { method }), error => networkErrorCode(error) === 'OFFLINE');
  }
  assert.deepEqual(sent, [], 'no request reaches Supabase while offline');
  online = true;
  await fetch('https://example.invalid/rest/v1/x', { method: 'POST' });
  assert.deepEqual([sent.length, reports], [1, ['reachable']]);
  const failing = createGuardedFetch({ fetch: async () => { throw new TypeError('Failed to fetch'); },
    onUnreachable: () => reports.push('unreachable') });
  await assert.rejects(failing('https://example.invalid/auth/v1/token'), error => networkErrorCode(error) === 'NETWORK_ERROR');
  assert.equal(reports.at(-1), 'unreachable');
  const aborted = createGuardedFetch({ fetch: async () => { throw Object.assign(new Error('stop'), { name: 'AbortError' }); } });
  await assert.rejects(aborted('https://example.invalid'), { name: 'AbortError' });
});

test('network: PostgREST and Auth errors keep the offline/network distinction', () => {
  // PostgREST formats a thrown fetch error as "<name>: <message>" with an empty code.
  assert.equal(persistenceErrorCode({ code: '', message: 'MilfiOfflineError: MilfiOfflineError: Sin conexión.' }), 'OFFLINE');
  assert.equal(persistenceErrorCode({ code: '', message: 'MilfiNetworkError: MilfiNetworkError: Sin respuesta del servidor.' }), 'NETWORK_ERROR');
  assert.equal(persistenceErrorCode({ code: '42501', message: 'denied' }), 'FORBIDDEN');
  assert.equal(persistenceErrorCode({ code: 'PGRST301', message: 'JWT expired' }), 'SESSION_EXPIRED');
  // Auth wraps it in AuthRetryableFetchError and keeps only the message.
  assert.equal(authErrorCode({ name: 'AuthRetryableFetchError', message: 'MilfiOfflineError: Sin conexión.' }), 'OFFLINE');
  assert.equal(authErrorCode({ name: 'AuthRetryableFetchError', message: 'MilfiNetworkError: Sin respuesta del servidor.' }), 'NETWORK_ERROR');
  assert.equal(authErrorCode({ code: 'refresh_token_not_found' }), 'SESSION_EXPIRED');
  for (const code of ['OFFLINE', 'NETWORK_ERROR']) {
    assert.doesNotMatch(controlExplanation(code), /^Revisa/);
    assert.match(sessionResultMessage({ ok: false, errors: [code] }, true), /conexión/);
  }
  assert.match(sessionResultMessage({ ok: false, errors: ['OFFLINE'] }, true), /No se guardó nada/);
  // A lost answer may have been saved: the message never claims "nothing was saved".
  assert.doesNotMatch(sessionResultMessage({ ok: false, errors: ['NETWORK_ERROR'] }, true), /No se guardó nada/);
});

test('connection: only an answered request or a completed reload returns to online', () => {
  let online = true;
  const store = createConnectionStore({ isOnline: () => online });
  assert.equal(store.getState().status, 'online');
  store.getState().unreachable();
  assert.equal(store.getState().status, 'unreachable');
  store.getState().reachable();
  assert.equal(store.getState().status, 'checking', 'data are read again before being shown');
  store.getState().resolved(false);
  assert.equal(store.getState().status, 'unreachable');
  store.getState().retry();
  store.getState().resolved(true);
  assert.equal(store.getState().status, 'online');
  online = false;
  store.getState().wentOffline();
  store.getState().reachable();
  assert.equal(store.getState().status, 'offline');
  online = true;
  store.getState().wentOnline();
  assert.equal(store.getState().status, 'checking', 'navigator.onLine alone is not proof');
  store.getState().resolved(true);
  assert.equal(store.getState().status, 'online');
  const events = new EventTarget();
  const stop = watchConnection(store, events);
  online = false; events.dispatchEvent(new Event('offline'));
  assert.equal(store.getState().status, 'offline');
  online = true; events.dispatchEvent(new Event('online'));
  assert.equal(store.getState().status, 'checking');
  stop();
  assert.equal(createConnectionStore({ isOnline: () => false }).getState().status, 'offline');
});

test('session: a network failure keeps the session and resumes it; expiry still signs out', async () => {
  let sessionResult = { ok: false, code: 'OFFLINE' };
  let access = { ok: false, code: 'NETWORK_ERROR' };
  const listeners = [];
  const received = [];
  const gateway = {
    getSession: async () => sessionResult,
    loadAccess: async () => access,
    onChange: listener => { listeners.push(listener); return () => {}; },
  };
  const connection = createConnectionStore();
  const store = createSessionStore({ config: configured, connection, connect: async (_settings, options) => { received.push(options); return { gateway }; } });
  await store.getState().start();
  assert.equal(typeof received[0].fetch, 'function', 'the client is created with the guarded fetch');
  assert.deepEqual([store.getState().status, store.getState().error], ['error', 'OFFLINE'], 'not "expired"');
  sessionResult = { ok: true, user };
  await store.getState().retry();
  assert.deepEqual([store.getState().status, store.getState().error], ['error', 'NETWORK_ERROR']);
  access = { ok: true, profile: { identity: 'milton', household_id: 'synthetic-household' }, permissions: [{ module: 'fiorella', access: 'read' }] };
  await store.getState().retry();
  assert.equal(store.getState().status, 'ready');
  listeners.forEach(listener => listener('SIGNED_OUT', null));
  assert.deepEqual([store.getState().status, store.getState().error], ['expired', 'SESSION_EXPIRED']);
});

function insertClient({ insertError, stored = null, lookupError = null }) {
  const calls = [];
  const chain = result => ({ select: () => chain(result), single: async () => result, eq: (column, value) => { calls.push(['eq', column, value]); return chain(result); },
    maybeSingle: async () => result });
  return { calls, from: () => ({
    insert: row => { calls.push(['insert', row.id]); return chain({ data: null, error: insertError }); },
    select: () => { calls.push(['lookup']); return chain({ data: stored, error: lookupError }); },
  }) };
}

test('repository: a repeated or unanswered insert finds its own row instead of duplicating it', async () => {
  const row = { id: 'synthetic-id', household_id: 'synthetic-household' };
  const landed = insertClient({ insertError: { code: '23505', message: 'duplicate key' }, stored: row });
  assert.deepEqual(await createRepository(landed, 'fiorella_variable_expenses').insert(row), { ok: true, row, confirmed: true });
  assert.deepEqual(landed.calls.filter(call => call[0] !== 'eq'), [['insert', 'synthetic-id'], ['lookup']]);
  const lost = insertClient({ insertError: { code: '', message: 'MilfiNetworkError: MilfiNetworkError: x' }, stored: row });
  assert.equal((await createRepository(lost, 'control_movements').insert(row)).ok, true);
  const missing = insertClient({ insertError: { code: '', message: 'MilfiNetworkError: MilfiNetworkError: x' }, stored: null });
  assert.deepEqual(await createRepository(missing, 'control_movements').insert(row), { ok: false, code: 'NETWORK_ERROR' });
  const other = insertClient({ insertError: { code: '23505', message: 'duplicate period' }, stored: null });
  assert.deepEqual(await createRepository(other, 'fiorella_fixed_budgets').insert(row), { ok: false, code: 'DUPLICATE' });
  const offline = insertClient({ insertError: { code: '', message: 'MilfiOfflineError: MilfiOfflineError: x' } });
  assert.deepEqual(await createRepository(offline, 'control_movements').insert(row), { ok: false, code: 'OFFLINE' });
  assert.equal(offline.calls.some(call => call[0] === 'lookup'), false, 'never sent, so nothing to look up');
});

const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
  androidFirefox: 'Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0',
  windowsEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 Edg/126.0',
  windowsChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  macFirefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:127.0) Gecko/20100101 Firefox/127.0',
};

test('install: each platform gets its own way to install, never a promise it cannot keep', () => {
  assert.deepEqual(detectPlatform(UA.iphoneSafari), { os: 'ios', browser: 'safari', device: 'iPhone' });
  assert.deepEqual(detectPlatform(UA.ipad, 5), { os: 'ios', browser: 'safari', device: 'iPad' });
  assert.deepEqual(detectPlatform(UA.macSafari, 0).os, 'macos');
  const iphone = installGuide(detectPlatform(UA.iphoneSafari));
  assert.equal(iphone.title, 'Instalar MilFi en iPhone');
  assert.deepEqual(iphone.steps.map(step => step.text), ['Pulsa el botón Compartir.', 'Elige «Añadir a pantalla de inicio».', 'Confirma con «Añadir».']);
  const chromeIos = installGuide(detectPlatform(UA.iphoneChrome));
  assert.equal(chromeIos.kind, 'safari');
  assert.match(chromeIos.lead, /Safari/);
  assert.match(installGuide(detectPlatform(UA.androidChrome)).steps[1].text, /Instalar aplicación/);
  assert.match(installGuide(detectPlatform(UA.androidFirefox)).steps[0].text, /Firefox/);
  assert.match(installGuide(detectPlatform(UA.windowsEdge)).steps[1].text, /Aplicaciones/);
  assert.match(installGuide(detectPlatform(UA.windowsChrome)).title, /Windows/);
  assert.match(installGuide(detectPlatform(UA.macSafari)).steps[1].text, /Añadir al Dock/);
  assert.equal(installGuide(detectPlatform(UA.macFirefox)).kind, 'unsupported');
  const titles = new Set(Object.values(UA).map(ua => JSON.stringify(installGuide(detectPlatform(ua, ua === UA.ipad ? 5 : 0)))));
  assert.ok(titles.size >= 7, 'instructions differ by system and browser');
});

test('install: the native dialog opens only on request and its outcome is kept', async () => {
  const states = [];
  const store = { state: { event: null, prompt: null, installedNow: false, standalone: false },
    getState() { return this.state; }, setState(patch) { this.state = { ...this.state, ...patch }; states.push(this.state.prompt); } };
  const win = new EventTarget();
  win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  win.navigator = {};
  const stop = watchInstall(win, store);
  let prompted = 0;
  const offer = outcome => Object.assign(new Event('beforeinstallprompt', { cancelable: true }),
    { prompt: async () => { prompted += 1; }, userChoice: Promise.resolve({ outcome }) });
  const first = offer('dismissed');
  win.dispatchEvent(first);
  assert.equal(first.defaultPrevented, true, 'no browser mini-infobar');
  assert.equal(prompted, 0, 'never opened without a click');
  assert.equal(await promptInstall(store), 'dismissed');
  assert.deepEqual([prompted, store.state.prompt, store.state.event], [1, 'dismissed', null]);
  win.dispatchEvent(offer('accepted'));
  assert.equal(store.state.prompt, 'dismissed', 'the dismissal stays until a new attempt');
  assert.equal(await promptInstall(store), 'accepted');
  win.dispatchEvent(new Event('appinstalled'));
  assert.deepEqual([store.state.installedNow, store.state.event], [true, null]);
  assert.equal(await promptInstall(store), null, 'nothing to open without an event');
  stop();
});
