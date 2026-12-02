import { useLocation } from 'react-router-dom';
import { CloudOff, RefreshCw, WifiOff } from 'lucide-react';
import { useConnectionStore } from '../../store/connectionStore.js';

const pressClass = 'transition-transform duration-150 ease-snappy active:scale-[0.97]';
// Enters once when the connection changes (occasional, so it may move): 200 ms, opacity and transform only.
const enterClass = 'transition-[opacity,transform] duration-200 ease-snappy starting:opacity-0 starting:-translate-y-1';

const COPY = {
  offline: { icon: WifiOff, title: 'Sin conexión a Internet',
    text: 'MilFi está disponible, pero necesitas conexión a Internet para consultar tus finanzas y guardar cambios.' },
  unreachable: { icon: CloudOff, title: 'MilFi no responde',
    text: 'Tienes Internet, pero el servidor de datos no contesta. Tus finanzas no se muestran para no presentar datos desactualizados.' },
  checking: { icon: RefreshCw, title: 'Conexión recuperada', text: 'Actualizando tus datos desde MilFi…' },
};

export function ConnectionNotice({ status, financial }) {
  const copy = COPY[status];
  if (!copy) return null;
  const Icon = copy.icon;
  // On a hidden financial screen the notice is the page, so its title is the h1;
  // on Acceso it sits above that page's own h1 and is not a heading.
  const Title = financial ? 'h1' : 'p';
  return <section aria-labelledby="connection-title" data-testid="connection-notice" data-status={status}
    className={`mb-5 flex items-start gap-4 rounded-[24px] border border-secundario bg-white p-5 shadow-soft ${financial ? 'max-w-2xl' : 'max-w-lg'} ${enterClass}`}>
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-secundario/60" aria-hidden="true">
      <Icon size={22} className={status === 'checking' ? 'motion-safe:animate-spin [animation-duration:1.2s]' : undefined} /></span>
    <div className="min-w-0 space-y-2" role="status">
      <Title id="connection-title" className="font-bold">{copy.title}</Title>
      <p className="text-sm leading-relaxed">{copy.text}</p>
      {status !== 'checking' && <p className="text-sm leading-relaxed">{financial
        ? 'No se puede registrar ni modificar nada. Si estabas escribiendo, se conserva hasta que vuelva la conexión.'
        : 'Para iniciar sesión o cambiar tu contraseña necesitas conexión.'}</p>}
      {status === 'unreachable' && <button type="button" onClick={() => useConnectionStore.getState().retry()}
        className={`mt-1 inline-flex min-h-11 items-center gap-2 rounded-xl bg-principal px-4 text-sm font-bold hover:bg-principal/70 ${pressClass}`}>
        <RefreshCw size={18} aria-hidden="true" />Reintentar</button>}
    </div>
  </section>;
}

// Financial screens are shown only while MilFi can reach its data. Otherwise
// they stay mounted but hidden (and their sheets closed): what someone was
// typing is kept, nothing loaded earlier is presented as current, and nothing
// can be submitted. Acceso stays visible, with its actions disabled offline.
export default function ConnectionGate({ children }) {
  const status = useConnectionStore(state => state.status);
  const { pathname } = useLocation();
  const blocked = status !== 'online';
  const financial = pathname !== '/acceso';
  return <>
    {blocked && <ConnectionNotice status={status} financial={financial} />}
    <div hidden={blocked && financial} data-testid="financial-content">{children}</div>
  </>;
}
