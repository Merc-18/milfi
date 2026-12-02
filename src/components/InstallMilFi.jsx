import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { AppWindow, Check, CircleCheck, Compass, Copy, Download, EllipsisVertical, MonitorDown, Share, SquarePlus, X } from 'lucide-react';
import { detectPlatform, installGuide, promptInstall, useInstallStore } from '../pwa/install.js';
import { controlButtonClass, controlCardClass } from '../presentation/control.js';

const pressClass = 'transition-transform duration-150 ease-snappy active:scale-[0.97]';
const buttonClass = `inline-flex items-center justify-center gap-2 ${controlButtonClass} ${pressClass} disabled:active:scale-100`;
const STEP_ICONS = { share: Share, add: SquarePlus, check: Check, menu: EllipsisVertical, desktop: MonitorDown, safari: Compass };
const HINT_KEY = 'milfi:install-hint-hidden';

const platform = () => detectPlatform(globalThis.navigator?.userAgent, globalThis.navigator?.maxTouchPoints ?? 0);
const useInstall = () => useInstallStore(useShallow(state => ({ event: state.event, prompt: state.prompt,
  installedNow: state.installedNow, standalone: state.standalone })));

function Steps({ steps }) {
  return <ol className="space-y-2">
    {steps.map((step, index) => {
      const Icon = STEP_ICONS[step.icon] ?? Check;
      return <li key={step.text} className="flex items-center gap-3 rounded-2xl bg-fondo px-3 py-2 text-sm">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white shadow-soft" aria-hidden="true">
          <Icon size={18} /></span>
        <span><span className="sr-only">Paso {index + 1}: </span>{step.text}</span>
      </li>;
    })}
  </ol>;
}

function CopyLink() {
  const [copied, setCopied] = useState(null);
  const copy = async () => {
    try { await navigator.clipboard.writeText(location.origin + '/'); setCopied(true); } catch { setCopied(false); }
  };
  return <div className="space-y-2">
    <button type="button" className={buttonClass} onClick={copy}><Copy size={18} aria-hidden="true" />Copiar enlace de MilFi</button>
    {copied !== null && <p role="status" className="text-sm">{copied ? 'Enlace copiado. Pégalo en Safari.' : `Copia esta dirección: ${location.origin}`}</p>}
  </div>;
}

// Install state for this device, in one card on Acceso: installed, native
// dialog available (Chromium), manual steps (Safari, Firefox Android, or after
// the dialog was dismissed), or not possible in this browser.
export function InstallPanel() {
  const { event, prompt, installedNow, standalone } = useInstall();
  const guide = installGuide(platform());
  let body;
  if (standalone) {
    body = <p className="flex items-center gap-2 text-sm"><CircleCheck size={18} aria-hidden="true" />Estás usando MilFi instalada en este dispositivo.</p>;
  } else if (installedNow || prompt === 'accepted') {
    body = <p role="status" className="flex items-center gap-2 text-sm"><CircleCheck size={18} aria-hidden="true" />
      {installedNow ? 'MilFi quedó instalada. Ábrela desde tu pantalla de inicio o tus aplicaciones.' : 'Instalando MilFi…'}</p>;
  } else if (event || prompt === 'waiting') {
    body = <>
      <p className="text-sm">Ábrela desde su propio icono, a pantalla completa y sin la barra del navegador.</p>
      <button type="button" className={buttonClass} disabled={prompt === 'waiting'} onClick={() => promptInstall()}>
        <Download size={18} aria-hidden="true" />{prompt === 'waiting' ? 'Abriendo…' : 'Instalar MilFi'}</button>
    </>;
  } else {
    body = <>
      {prompt === 'dismissed' && <p role="status" className="text-sm">No se instaló. Puedes hacerlo cuando quieras desde el menú del navegador:</p>}
      {guide.lead && <p className="text-sm">{guide.lead}</p>}
      {guide.kind === 'safari' && <CopyLink />}
      {guide.steps && <Steps steps={guide.steps} />}
      {guide.note && <p className="text-xs text-texto">{guide.note}</p>}
    </>;
  }
  const title = standalone || installedNow ? 'MilFi instalada' : event ? 'Instalar MilFi' : guide.title;
  return <section id="instalar" aria-labelledby="install-title" className={controlCardClass} data-testid="install-panel">
    <h2 id="install-title" className="flex items-center gap-2 text-lg font-bold"><AppWindow size={20} aria-hidden="true" />{title}</h2>
    {body}
    <p className="text-xs text-texto">Tus finanzas siempre se consultan y guardan en línea; sin conexión la aplicación abre, pero no muestra datos.</p>
  </section>;
}

// One compact line on Inicio while MilFi can be installed here and the person
// has not hidden it. Never shown inside the installed app. Chromium browsers
// show it only with their install event: without it MilFi may already be
// installed, or the dialog was just dismissed (Acceso keeps the steps).
export function InstallHint() {
  const { event, installedNow, standalone } = useInstall();
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return false; } });
  const where = platform();
  const guide = installGuide(where);
  const chromium = where.os !== 'ios' && ['chrome', 'edge', 'samsung', 'opera'].includes(where.browser);
  if (hidden || standalone || installedNow || (!event && (chromium || guide.kind === 'unsupported'))) return null;
  const hide = () => { try { localStorage.setItem(HINT_KEY, '1'); } catch { /* Only hidden for this visit. */ } setHidden(true); };
  return <aside aria-label="Instalar MilFi" data-testid="install-hint"
    className="mb-5 flex items-center gap-3 rounded-[24px] border border-secundario bg-white py-2 pl-4 pr-2 shadow-soft">
    <Download size={20} className="shrink-0" aria-hidden="true" />
    <p className="min-w-0 flex-1 text-sm font-bold">Instala MilFi<span className="max-sm:sr-only"> en este dispositivo</span></p>
    {event
      ? <button type="button" className={`${buttonClass} py-2`} onClick={() => promptInstall()}>Instalar</button>
      : <Link to="/acceso#instalar" className={`${buttonClass} py-2`}>Ver pasos</Link>}
    <button type="button" onClick={hide} aria-label="Ocultar sugerencia de instalación"
      className={`flex min-h-11 min-w-11 items-center justify-center rounded-xl hover:bg-fondo ${pressClass}`}><X size={18} aria-hidden="true" /></button>
  </aside>;
}
