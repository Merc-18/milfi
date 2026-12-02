import { Outlet, NavLink, useLocation } from 'react-router-dom';
import { Home, Flower2, Users, UserRound } from 'lucide-react';
import { useEffect } from 'react';
import AuthGate from '../auth/AccessGuards.jsx';
import DataSync from '../auth/DataSync.jsx';
import FiorellaNav from '../FiorellaNav.jsx';
import DemoBadge from '../DemoBadge.jsx';
import HeaderStamps from './HeaderStamps.jsx';
import ConnectionGate from './ConnectionGate.jsx';

const MODULES = [
  { to: '/', icon: Home, label: 'Inicio', end: true },
  { to: '/fiorella', icon: Flower2, label: 'Fiorella', end: false },
  { to: '/control', icon: Users, label: 'Control M&F', end: false },
];

// Press feedback on every header link: a short, subtle scale (transform only).
const pressClass = 'transition-transform duration-150 ease-snappy active:scale-[0.97]';
const linkClass = `flex items-center gap-2 rounded-xl py-2 min-h-11 text-sm ${pressClass}`;
const mobileNavClass = 'md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/90 backdrop-blur-md border-t border-secundario rounded-t-[28px] '
  + 'shadow-[0_-8px_30px_rgba(0,0,0,0.04)] pb-safe pt-2 px-6 flex justify-between items-center';

export default function Layout() {
  const { pathname, hash } = useLocation();
  // A link to a section (/acceso#instalar) is scrolled by its page.
  useEffect(() => { if (!hash) window.scrollTo({ top: 0 }); }, [pathname, hash]);

  return (
    <div className="min-h-dvh w-full bg-fondo">
      <header className="sticky top-0 z-40 border-b border-secundario/70 bg-fondo/90 backdrop-blur-md pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2 sm:gap-4 md:px-8">
          <div className="flex min-w-0 flex-col">
            <NavLink to="/" className={`flex items-center gap-2 self-start font-bold text-lg min-h-11 ${pressClass}`}>
              <img src="/pwa-192x192.png" alt="" className="h-8 w-8 rounded-xl object-cover" />MilFi</NavLink>
            <HeaderStamps />
          </div>
          <nav aria-label="Módulos de MilFi" className="hidden md:flex items-center gap-1">
            {MODULES.map(item => <NavLink key={item.to} to={item.to} end={item.end}
              className={({ isActive }) => `${linkClass} px-4 ${isActive ? 'bg-principal font-bold' : 'hover:bg-white'}`}>
              <item.icon size={18} aria-hidden="true" />{item.label}</NavLink>)}
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
          <DemoBadge />
          <NavLink to="/acceso" className={({ isActive }) => `${linkClass} px-3 ${isActive ? 'bg-principal font-bold' : 'hover:bg-white'}`}>
            {/* Icon only on phones, so the stamps under the logo keep their width. */}
            <UserRound size={18} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Acceso</span></NavLink>
          </div>
        </div>
        {pathname.startsWith('/fiorella') && <FiorellaNav />}
      </header>

      <main className="mx-auto w-full max-w-6xl min-w-0 px-4 pt-4 pb-32 md:px-8 md:pb-12">
        <DataSync />
        <ConnectionGate><AuthGate><Outlet /></AuthGate></ConnectionGate>
      </main>


      <nav aria-label="Módulos de MilFi (móvil)" className={mobileNavClass}>
        {MODULES.map(item => (
          <NavLink key={item.to} to={item.to} end={item.end} className={`flex-1 flex justify-center ${pressClass}`}>
            {({ isActive }) => (
              <div className={`flex flex-col items-center justify-center w-20 h-14 rounded-2xl transition-colors
                ${isActive ? 'bg-principal text-texto font-bold' : 'text-texto-light'}`}>
                <item.icon size={22} strokeWidth={isActive ? 2.5 : 2} aria-hidden="true" />
                <span className="text-[11px] mt-0.5">{item.label}</span>
              </div>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
