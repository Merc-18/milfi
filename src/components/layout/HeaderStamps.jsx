import { lastChangeText } from '../../presentation/lastChange.js';
import { APP_VERSION, BUILD_DETAILS, versionLabel } from '../../presentation/version.js';
import { useLastChangeStore } from '../../store/lastChangeStore.js';

// Two different facts under the logo, each with its own label: when this bundle
// was built (fixed for its whole life) and when Milton or Fiorella last saved
// data (from the audit trail). Each part keeps its words together, so on a
// narrow screen a line breaks between label and value, never inside them.
// Screen readers get the full sentence; the short text is for the eye.
export default function HeaderStamps() {
  const status = useLastChangeStore(state => state.status);
  const change = useLastChangeStore(state => state.change);
  const last = lastChangeText({ status, change });
  return <div className="text-[10px] leading-tight tabular-nums text-texto">
    <p data-testid="build-stamp" title={versionLabel}>
      <span className="sr-only">{versionLabel}</span>
      <span aria-hidden="true" className="flex flex-wrap gap-x-2">
        <span className="whitespace-nowrap">Compilación <time dateTime={BUILD_DETAILS?.dateTime}>{BUILD_DETAILS?.label ?? 'sin fecha'}</time></span>
        <span className="whitespace-nowrap">Versión <span data-testid="commit-version">{APP_VERSION}</span></span>
      </span>
    </p>
    {last && <p data-testid="last-change" data-state={status} title={last.label} aria-busy={last.busy || undefined}>
      <span className="sr-only">{last.label}</span>
      <span aria-hidden="true">
        <span className="whitespace-nowrap">Última modificación:</span>{' '}
        {/* A new value fades in once (state change after a save); reduced motion makes it instant. */}
        <span key={last.value} data-testid="last-change-value"
          className="whitespace-nowrap font-semibold transition-opacity duration-200 ease-snappy starting:opacity-0">{last.value}</span>
      </span>
    </p>}
  </div>;
}
