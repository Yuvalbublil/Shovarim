import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { parseInvite } from '../api/session.ts';
import { Button, Card, Field, inputClass } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import { LanguageSwitch } from './Settings.tsx';

export function Logo({ className = '' }: { className?: string }) {
  return <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className={className} />;
}

/** Shown when this device has no invite yet. */
export function Welcome() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [link, setLink] = useState('');
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const invite = parseInvite(link);
    if (!invite) return setError(t('welcome.invalid'));
    navigate(`/join?api=${encodeURIComponent(invite.apiUrl)}&t=${encodeURIComponent(invite.token)}`);
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <Logo className="mx-auto mb-4 size-20" />
        <h1 className="text-2xl font-bold">{t('app.name')}</h1>
        <p className="text-slate-600">{t('welcome.title')}</p>
      </div>
      <Card>
        <p className="mb-4 text-slate-700">{t('welcome.body')}</p>
        <form noValidate onSubmit={submit} className="space-y-3">
          <Field label={t('welcome.paste')} error={error}>
            <input className={inputClass} dir="ltr" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…/#/join?…" />
          </Field>
          <Button type="submit" className="w-full" disabled={!link.trim()}>
            {t('welcome.continue')}
          </Button>
        </form>
      </Card>
      <LanguageSwitch />
    </main>
  );
}
