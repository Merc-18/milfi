import { personName } from './control.js';

const MODULES = { fiorella: 'Finanzas de Fiorella', 'control-mf': 'Control M&F' };
const FORMAT = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** "30/11/2026 · 09:27" in Peru time, from a persisted timestamp. */
export function limaStamp(iso) {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = Object.fromEntries(FORMAT.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.day}/${parts.month}/${parts.year} · ${parts.hour}:${parts.minute}`;
}

/**
 * The header's "Última modificación": who (only Milton or Fiorella, never an id or
 * e-mail) and when. null when there is nothing to show (demo, signed out).
 * `label` is the full sentence for title and assistive technology.
 */
export function lastChangeText({ status, change }) {
  if (status === 'off') return null;
  if (status === 'loading') return { value: '…', label: 'Última modificación: cargando', busy: true };
  if (status === 'error') return { value: 'No disponible', label: 'Última modificación: no disponible' };
  if (!change) return { value: 'Sin cambios', label: 'Última modificación: sin cambios registrados' };
  const when = limaStamp(change.occurredAt);
  if (!when) return { value: 'No disponible', label: 'Última modificación: no disponible' };
  const who = change.actor ? personName(change.actor) : null;
  const where = MODULES[change.module];
  return { value: who ? `${who} · ${when}` : when,
    label: `Última modificación: ${[who, `${when} (hora de Perú)`, where && `en ${where}`].filter(Boolean).join(', ')}` };
}
