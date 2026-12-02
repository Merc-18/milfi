// Forms someone has typed into and that are still on screen. A new version of
// MilFi is not looked for while one exists, so an update never reloads the page
// over unsaved work. A form counts until it leaves the page (saved and closed,
// cancelled, or the person navigated away) or is reset.
const touched = new Set();

const formOf = target => target?.form ?? target?.closest?.('form') ?? null;

export function watchUnsavedForms(root = globalThis.document) {
  if (!root?.addEventListener) return () => {};
  const input = event => { const form = formOf(event.target); if (form) touched.add(form); };
  const reset = event => { touched.delete(event.target); };
  root.addEventListener('input', input, true);
  root.addEventListener('reset', reset, true);
  return () => { root.removeEventListener('input', input, true); root.removeEventListener('reset', reset, true); touched.clear(); };
}

export function hasUnsavedForm() {
  for (const form of touched) if (!form.isConnected) touched.delete(form);
  return touched.size > 0;
}
