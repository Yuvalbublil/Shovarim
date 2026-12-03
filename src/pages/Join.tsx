import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { callWith } from '../api/client.ts';
import { BOOT_KEY } from '../api/hooks.ts';
import { getSession, parseInvite, setSession } from '../api/session.ts';
import type { Bootstrap } from '../api/types.ts';
import { Button, Card, Spinner } from '../components/ui.tsx';
import { errorMessage, useI18n } from '../i18n/index.tsx';
import { LanguageSwitch } from './Settings.tsx';
import { Logo } from './Welcome.tsx';

type State = { kind: 'checking' } | { kind: 'ok'; name: string } | { kind: 'error'; message: string };

/** Opened from the personal invite link: #/join?api=<web app url>&t=<token> */
export function Join() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [state, setState] = useState<State>({ kind: 'checking' });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const invite = parseInvite(params.toString());
    if (!invite && getSession()) {
      navigate('/', { replace: true });
      return;
    }
    if (!invite) {
      setState({ kind: 'error', message: t('welcome.invalid') });
      return;
    }
    callWith<Bootstrap>(invite, 'bootstrap')
      .then((data) => {
        const prev = getSession();
        if (!prev || prev.token !== invite.token) qc.clear();
        setSession(invite);
        qc.setQueryData(BOOT_KEY, data);
        // Remove the token from the address bar / history.
        window.history.replaceState(null, '', `${window.location.pathname}#/join`);
        setState({ kind: 'ok', name: data.me.name });
      })
      .catch((err) => setState({ kind: 'error', message: errorMessage(err, t) }));
  }, [params, qc, t, navigate]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6 text-center">
      <Logo className="mx-auto size-20" />
      <Card>
        {state.kind === 'checking' && (
          <p className="flex items-center justify-center gap-2 py-4">
            <Spinner className="text-teal-700" /> {t('join.checking')}
          </p>
        )}
        {state.kind === 'ok' && (
          <div className="space-y-3 py-2">
            <h1 className="text-2xl font-bold">{t('join.welcome', { name: state.name })}</h1>
            <p className="text-slate-600">{t('join.ready')}</p>
            <Button className="w-full" onClick={() => navigate('/', { replace: true })}>
              {t('join.open')}
            </Button>
            <ul className="space-y-1 pt-2 text-start text-sm text-slate-600">
              <li>{t('settings.installIos')}</li>
              <li>{t('settings.installAndroid')}</li>
            </ul>
          </div>
        )}
        {state.kind === 'error' && (
          <div className="space-y-3 py-2">
            <h1 className="text-xl font-bold">{t('join.failed')}</h1>
            <p className="text-slate-600">{state.message}</p>
          </div>
        )}
      </Card>
      <LanguageSwitch />
    </main>
  );
}
