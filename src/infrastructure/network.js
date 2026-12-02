// The fetch every Supabase request goes through (Auth, REST, Storage, Functions).
// Without a connection a write is refused before it leaves the browser, so the
// server never receives an operation queued while offline and nothing is kept
// to be sent later. A failure is renamed so the result can tell "never sent"
// (OFFLINE: nothing was saved) from "sent, no answer" (NETWORK_ERROR: it may
// have been saved, so it must be checked before repeating it).
export const OFFLINE_ERROR = 'MilfiOfflineError';
export const NETWORK_ERROR = 'MilfiNetworkError';

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

function named(name, message, cause) {
  // The name is repeated in the message: Auth wraps the error and keeps only its message.
  const error = new TypeError(`${name}: ${message}`, cause ? { cause } : undefined);
  error.name = name;
  return error;
}

export function createGuardedFetch({ fetch: base = globalThis.fetch, isOnline = () => true, onReachable = () => {}, onUnreachable = () => {} } = {}) {
  return async function guardedFetch(input, init = {}) {
    const method = String(init.method ?? input?.method ?? 'GET').toUpperCase();
    if (!isOnline()) {
      if (!READS.has(method)) throw named(OFFLINE_ERROR, 'Sin conexión: la operación no se envió.');
      throw named(OFFLINE_ERROR, 'Sin conexión.');
    }
    let response;
    try {
      response = await base(input, init);
    } catch (error) {
      if (error?.name === 'AbortError' || error?.name === 'TimeoutError') throw error;
      onUnreachable();
      throw named(NETWORK_ERROR, 'Sin respuesta del servidor.', error);
    }
    onReachable();
    return response;
  };
}

// Maps an error object returned by supabase-js (PostgREST or Auth) to a code.
export function networkErrorCode(error) {
  const text = `${error?.name ?? ''} ${error?.message ?? ''}`;
  if (text.includes(OFFLINE_ERROR)) return 'OFFLINE';
  if (text.includes(NETWORK_ERROR)) return 'NETWORK_ERROR';
  return null;
}
