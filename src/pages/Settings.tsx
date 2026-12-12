import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useBootstrap, useData } from '../api/hooks.ts';
import { clearSession } from '../api/session.ts';
import { PageHeader } from '../components/Layout.tsx';
import { CalendarIcon, Forward, Refresh, Users } from '../components/icons.tsx';
import { ScriptUpdateCard } from '../components/ScriptUpdate.tsx';
import { MailIcon } from './GmailImport.tsx';
import { Button, Card, Segmented, Spinner } from '../components/ui.tsx';
import { useI18n, type Lang } from '../i18n/index.tsx';
import { persister } from '../queryClient.ts';

declare const __APP_VERSION__: string;

export function LanguageSwitch() {
  const { lang, setLang, t } = useI18n();
  return (
    <Segmented<Lang>
      value={lang}
      onChange={setLang}
      options={[
        { value: 'he', label: t('lang.he') },
        { value: 'en', label: t('lang.en') },
      ]}
    />
  );
}

export function Settings() {
  const { t, lang } = useI18n();
  const data = useData();
  const { refetch, isFetching, dataUpdatedAt } = useBootstrap();
  const qc = useQueryClient();
  const others = data.members.filter((m) => m.id !== data.me.id);

  const signOut = async () => {
    if (!window.confirm(t('settings.signOutConfirm'))) return;
    clearSession();
    qc.clear();
    await persister.removeClient();
    window.location.replace(window.location.pathname);
  };

  const updated = new Date(dataUpdatedAt).toLocaleString(lang === 'he' ? 'he-IL' : 'en-GB', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  return (
    <>
      <PageHeader title={t('settings.title')} />
      <div className="space-y-4">
        <ScriptUpdateCard />

        <Card>
          <h2 className="mb-2 font-semibold">{t('settings.language')}</h2>
          <LanguageSwitch />
        </Card>

        <Card>
          <h2 className="mb-2 font-semibold">{t('settings.account')}</h2>
          <p className="text-lg">
            {data.me.name}{' '}
            <span className="rounded-full bg-teal-50 px-2 py-0.5 text-sm text-teal-800">
              {data.me.role === 'admin' ? t('settings.admin') : t('settings.member')}
            </span>
          </p>
          <p className="mt-2 text-sm text-slate-600">
            {t('settings.groups')}: {data.groups.map((g) => g.name).join(', ')}
          </p>
          {others.length > 0 && (
            <p className="text-sm text-slate-600">
              {t('settings.sharedWith')}: {others.map((m) => m.name).join(', ')}
            </p>
          )}
        </Card>

        <Link
          to="/monthly"
          className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 active:bg-slate-50"
        >
          <CalendarIcon className="shrink-0 text-xl text-teal-700" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{t('monthly.title')}</span>
            <span className="block text-sm text-slate-600">{t('monthly.settingsHint')}</span>
          </span>
          <Forward className="shrink-0 text-slate-400" />
        </Link>

        {data.me.role === 'admin' && (
          <Link
            to="/people"
            className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 active:bg-slate-50"
          >
            <Users className="shrink-0 text-xl text-teal-700" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t('people.title')}</span>
              <span className="block text-sm text-slate-600">{t('settings.peopleHint')}</span>
            </span>
            <Forward className="shrink-0 text-slate-400" />
          </Link>
        )}

        {data.me.role === 'admin' && (
          <Link
            to="/import"
            className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 active:bg-slate-50"
          >
            <MailIcon className="shrink-0 text-xl text-teal-700" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t('gmail.settingsTitle')}</span>
              <span className="block text-sm text-slate-600">{t('gmail.settingsHint')}</span>
            </span>
            <Forward className="shrink-0 text-slate-400" />
          </Link>
        )}

        <Card>
          <h2 className="mb-2 font-semibold">{t('settings.data')}</h2>
          <p className="mb-3 text-sm text-slate-600">{t('settings.lastUpdated', { time: updated })}</p>
          <Button variant="secondary" className="w-full" onClick={() => refetch()} disabled={isFetching}>
            {isFetching ? <Spinner /> : <Refresh />} {t('common.refresh')}
          </Button>
        </Card>

        <Card>
          <h2 className="mb-2 font-semibold">{t('settings.install')}</h2>
          <ul className="list-disc space-y-1 ps-5 text-sm text-slate-700">
            <li>{t('settings.installIos')}</li>
            <li>{t('settings.installAndroid')}</li>
          </ul>
        </Card>

        <Button variant="danger" className="w-full" onClick={signOut}>
          {t('settings.signOut')}
        </Button>
        <p className="text-center text-xs text-slate-400">{t('settings.version', { v: __APP_VERSION__ })}</p>
      </div>
    </>
  );
}
