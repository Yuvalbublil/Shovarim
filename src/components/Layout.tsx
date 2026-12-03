import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useBootstrap } from '../api/hooks.ts';
import { ApiError } from '../api/client.ts';
import { clearSession } from '../api/session.ts';
import { errorMessage, useI18n } from '../i18n/index.tsx';
import { Back, Sliders, Tag, WalletIcon } from './icons.tsx';
import { Button, IconButton, Spinner } from './ui.tsx';

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export function PageHeader({ title, back, actions }: { title: ReactNode; back?: boolean; actions?: ReactNode }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-20 -mx-4 mb-3 flex min-h-14 items-center gap-1 bg-slate-100/90 px-2 pt-[env(safe-area-inset-top)] backdrop-blur">
      {back && (
        <IconButton label={t('common.back')} onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
          <Back />
        </IconButton>
      )}
      <h1 className={`min-w-0 flex-1 truncate text-xl font-bold ${back ? '' : 'ps-2'}`}>{title}</h1>
      {actions}
    </header>
  );
}

const TABS = [
  { to: '/', label: 'nav.wallet', Icon: WalletIcon },
  { to: '/types', label: 'nav.types', Icon: Tag },
  { to: '/settings', label: 'nav.settings', Icon: Sliders },
] as const;

function BottomNav() {
  const { t } = useI18n();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="mx-auto flex max-w-md">
        {TABS.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
                isActive ? 'text-teal-700' : 'text-slate-500'
              }`
            }
          >
            <Icon className="text-xl" />
            {t(label)}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

/** Shell for every signed-in screen: waits for data, shows offline state and the tab bar. */
export function Layout() {
  const { t } = useI18n();
  const online = useOnline();
  const location = useLocation();
  const qc = useQueryClient();
  const { data, error, refetch, isFetching } = useBootstrap();
  const showNav = TABS.some((tab) => tab.to === location.pathname);

  if (!data) {
    const unauthorized = error instanceof ApiError && error.code === 'unauthorized';
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        {error ? (
          <>
            <p className="text-lg font-semibold">{t('errors.loadFailed')}</p>
            <p className="text-slate-600">{errorMessage(error, t)}</p>
            {unauthorized ? (
              <Button
                variant="secondary"
                onClick={() => {
                  clearSession();
                  qc.clear();
                  window.location.reload();
                }}
              >
                {t('settings.signOut')}
              </Button>
            ) : (
              <Button onClick={() => refetch()} disabled={isFetching}>
                {isFetching ? <Spinner /> : t('common.retry')}
              </Button>
            )}
          </>
        ) : (
          <>
            <Spinner className="size-8 text-teal-700" />
            <p className="text-slate-600">{t('common.loading')}</p>
          </>
        )}
      </main>
    );
  }

  return (
    <>
      {!online && (
        <div className="sticky top-0 z-30 bg-amber-100 px-4 py-1.5 text-center text-sm font-medium text-amber-900">
          {t('common.offline')}
        </div>
      )}
      <main className={`mx-auto max-w-md px-4 ${showNav ? 'pb-28' : 'pb-10'}`}>
        <Outlet />
      </main>
      {showNav && <BottomNav />}
    </>
  );
}
