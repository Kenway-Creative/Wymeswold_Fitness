import { NavLink, Outlet } from 'react-router-dom';
import { brand } from '../brand';
import { DATA_MODE } from '../api';
import { CalendarIcon, CogIcon, CoinIcon, HomeIcon, TicketIcon, UserIcon, UsersIcon } from './icons';

const CUSTOMER_TABS = [
  { to: '/', label: 'Home', icon: HomeIcon, end: true },
  { to: '/timetable', label: 'Timetable', icon: CalendarIcon },
  { to: '/bookings', label: 'Bookings', icon: TicketIcon },
  { to: '/credits', label: 'Credits', icon: CoinIcon },
  { to: '/profile', label: 'Profile', icon: UserIcon },
];

const ADMIN_TABS = [
  { to: '/admin', label: 'Today', icon: HomeIcon, end: true },
  { to: '/admin/sessions', label: 'Sessions', icon: CalendarIcon },
  { to: '/admin/customers', label: 'Customers', icon: UsersIcon },
  { to: '/admin/credits', label: 'Credits', icon: CoinIcon },
  { to: '/admin/settings', label: 'Settings', icon: CogIcon },
];

export function Layout({ admin }: { admin?: boolean }) {
  const tabs = admin ? ADMIN_TABS : CUSTOMER_TABS;
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 bg-brand text-white" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="max-w-2xl mx-auto px-4 h-14 flex items-center gap-3">
          <img src={brand.logo} alt="" className="h-8 w-8 rounded-lg" />
          <span className="font-bold">{brand.name}</span>
          {admin && <span className="ml-1 rounded-full bg-white/15 px-2 py-0.5 text-xs font-semibold">Owner</span>}
          {DATA_MODE === 'demo' && <span className="ml-auto rounded-full bg-accent px-2 py-0.5 text-xs font-semibold">Demo</span>}
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <nav className="fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="max-w-2xl mx-auto grid grid-cols-5">
          {tabs.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] text-[11px] font-medium ${isActive ? 'text-brand' : 'text-slate-500'}`}
            >
              <Icon />
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
