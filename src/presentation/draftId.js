import { useMemo, useRef } from 'react';

// The id of a record a form is creating. It is kept while the save is not
// confirmed, so repeating a save whose answer was lost finds the row it already
// wrote (see repositories.insert) instead of creating a second one. A confirmed
// save releases it and the next record gets a new id.
export function useDraftId() {
  const current = useRef(null);
  return useMemo(() => ({
    take: () => { current.current ??= crypto.randomUUID(); return current.current; },
    release: () => { current.current = null; },
  }), []);
}
