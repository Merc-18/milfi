import { create } from 'zustand';

// Installation of MilFi as an app. Chromium browsers (Android, Windows, macOS,
// ChromeOS) fire beforeinstallprompt: the native dialog is kept and opened only
// when the person presses "Instalar MilFi". Safari (iPhone, iPad, Mac) and
// Firefox have no such event: they get short steps for their own menu.

export function isStandalone(win = globalThis.window) {
  if (!win) return false;
  return win.navigator?.standalone === true || !!win.matchMedia?.('(display-mode: standalone)').matches
    || !!win.matchMedia?.('(display-mode: window-controls-overlay)').matches;
}

// Platform and browser from the user agent, only to choose the right steps.
export function detectPlatform(userAgent = '', maxTouchPoints = 0) {
  const ua = String(userAgent);
  // iPadOS asks for the desktop site: a "Macintosh" with a touch screen is an iPad.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  const os = ios ? 'ios' : /Android/.test(ua) ? 'android' : /Windows/.test(ua) ? 'windows' : /Macintosh|Mac OS X/.test(ua) ? 'macos'
    : /CrOS|Linux/.test(ua) ? 'linux' : 'other';
  let browser = 'other';
  if (ios) browser = /CriOS/.test(ua) ? 'chrome' : /EdgiOS/.test(ua) ? 'edge' : /FxiOS/.test(ua) ? 'firefox'
    : /Safari/.test(ua) && !/(OPiOS|GSA|YaBrowser|DuckDuckGo)/.test(ua) ? 'safari' : 'other';
  else if (/SamsungBrowser/.test(ua)) browser = 'samsung';
  else if (/Edg(A|e)?\//.test(ua)) browser = 'edge';
  else if (/Firefox\//.test(ua)) browser = 'firefox';
  else if (/OPR\//.test(ua)) browser = 'opera';
  else if (/Chrome\//.test(ua)) browser = 'chrome';
  else if (/Safari\//.test(ua)) browser = 'safari';
  return { os, browser, device: ios ? (/iPad/.test(ua) || /Macintosh/.test(ua) ? 'iPad' : 'iPhone') : null };
}

// Manual steps for browsers without a native dialog, or after it was dismissed.
// `kind`: steps (follow them here), safari (open MilFi in Safari first), unsupported.
// Each step names a lucide icon shown beside it.
export function installGuide({ os, browser, device }) {
  if (os === 'ios') {
    const steps = [
      { icon: 'share', text: 'Pulsa el botón Compartir.' },
      { icon: 'add', text: 'Elige «Añadir a pantalla de inicio».' },
      { icon: 'check', text: 'Confirma con «Añadir».' },
    ];
    if (browser === 'safari') return { kind: 'steps', title: `Instalar MilFi en ${device ?? 'iPhone'}`, steps };
    return { kind: 'safari', title: `Instalar MilFi en ${device ?? 'iPhone'}`,
      lead: 'Abre MilFi en Safari: es el navegador que permite instalarla en iOS.',
      steps: [{ icon: 'safari', text: 'Copia el enlace y ábrelo en Safari.' }, ...steps],
      note: browser === 'chrome' || browser === 'edge' ? 'En iOS 16.4 o posterior también puedes hacerlo desde Compartir en este navegador.' : null };
  }
  if (os === 'android') {
    if (browser === 'firefox') return { kind: 'steps', title: 'Instalar MilFi en Android',
      steps: [{ icon: 'menu', text: 'Abre el menú ⋮ de Firefox.' }, { icon: 'add', text: 'Elige «Instalar».' }] };
    return { kind: 'steps', title: 'Instalar MilFi en Android',
      steps: [{ icon: 'menu', text: 'Abre el menú ⋮ del navegador.' }, { icon: 'add', text: 'Elige «Instalar aplicación» o «Añadir a pantalla de inicio».' }] };
  }
  const computer = os === 'macos' ? 'Mac' : os === 'windows' ? 'Windows' : 'tu computadora';
  if (browser === 'safari' && os === 'macos') return { kind: 'steps', title: 'Instalar MilFi en Mac',
    steps: [{ icon: 'share', text: 'En Safari, abre Archivo o pulsa Compartir.' }, { icon: 'add', text: 'Elige «Añadir al Dock».' }],
    note: 'Necesita macOS Sonoma (14) o posterior.' };
  if (browser === 'chrome' || browser === 'opera') return { kind: 'steps', title: `Instalar MilFi en ${computer}`,
    steps: [{ icon: 'desktop', text: 'Pulsa el icono de instalar al final de la barra de direcciones.' },
      { icon: 'menu', text: 'O abre el menú ⋮ › Transmitir, guardar y compartir › Instalar página como aplicación.' }] };
  if (browser === 'edge') return { kind: 'steps', title: `Instalar MilFi en ${computer}`,
    steps: [{ icon: 'desktop', text: 'Pulsa el icono de aplicación disponible en la barra de direcciones.' },
      { icon: 'menu', text: 'O abre el menú … › Aplicaciones › Instalar este sitio como aplicación.' }] };
  if (browser === 'firefox') return { kind: 'unsupported', title: 'Firefox no instala aplicaciones web',
    lead: `Para instalar MilFi en ${computer}, ábrela en ${os === 'macos' ? 'Safari, Chrome o Edge' : 'Chrome o Edge'}.` };
  return { kind: 'unsupported', title: 'Este navegador no permite instalar MilFi',
    lead: 'Ábrela en Chrome, Edge o Safari para instalarla.' };
}

// prompt: null | waiting (native dialog open) | accepted | dismissed.
export const useInstallStore = create(() => ({ event: null, prompt: null, installedNow: false, standalone: false }));

export function watchInstall(win = globalThis.window, store = useInstallStore) {
  if (!win?.addEventListener) return () => {};
  store.setState({ standalone: isStandalone(win) });
  const available = event => {
    // Keeps the browser's own mini-infobar from appearing: MilFi offers it in one place only.
    event.preventDefault();
    store.setState({ event, prompt: store.getState().prompt === 'dismissed' ? 'dismissed' : null });
  };
  const installed = () => store.setState({ event: null, installedNow: true, prompt: null });
  const display = win.matchMedia?.('(display-mode: standalone)');
  const mode = () => store.setState({ standalone: isStandalone(win) });
  win.addEventListener('beforeinstallprompt', available);
  win.addEventListener('appinstalled', installed);
  display?.addEventListener?.('change', mode);
  return () => {
    win.removeEventListener('beforeinstallprompt', available);
    win.removeEventListener('appinstalled', installed);
    display?.removeEventListener?.('change', mode);
  };
}

// Opens the native dialog. Only call from a click: browsers refuse it otherwise.
export async function promptInstall(store = useInstallStore) {
  const { event } = store.getState();
  if (!event) return null;
  store.setState({ prompt: 'waiting' });
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    // The event works once; Chrome fires a new one if installing is possible again.
    store.setState({ event: null, prompt: outcome === 'accepted' ? 'accepted' : 'dismissed' });
    return outcome;
  } catch {
    store.setState({ event: null, prompt: 'dismissed' });
    return 'dismissed';
  }
}
