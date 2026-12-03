import { Link } from 'react-router';
import { useBootstrap, useData } from '../api/hooks.ts';
import { useI18n } from '../i18n/index.tsx';
import { CODE_GS_URL, scriptOutdated } from '../lib/scriptUpdate.ts';
import { Forward, Refresh } from './icons.tsx';
import { useToast } from './toast.tsx';
import { Button, Card, Spinner } from './ui.tsx';
import { copyText } from './voucher-bits.tsx';

/** Admins only: the deployed Apps Script is not the one this app was built with. */
function useScriptOutdated() {
  const data = useData();
  return data.me.role === 'admin' && scriptOutdated(data);
}

/** One line on the Wallet that leads to the steps in Settings. */
export function ScriptUpdateNotice() {
  const { t } = useI18n();
  if (!useScriptOutdated()) return null;
  return (
    <Link
      to="/settings"
      className="mb-3 flex min-h-11 items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 ring-1 ring-amber-200 active:bg-amber-100"
    >
      <span className="min-w-0 flex-1">{t('script.updateTitle')}</span>
      <Forward className="shrink-0" />
    </Link>
  );
}

/** The update steps, at the top of Settings. */
export function ScriptUpdateCard() {
  const { t } = useI18n();
  const { refetch, isFetching } = useBootstrap();
  const toast = useToast();
  if (!useScriptOutdated()) return null;

  const copy = async () => {
    if (await copyText(CODE_GS_URL)) toast(t('common.copied'));
  };
  const check = async () => {
    const res = await refetch();
    if (res.isSuccess) toast(t(scriptOutdated(res.data) ? 'script.stillOutdated' : 'script.upToDate'));
  };

  return (
    <Card className="border-s-4 border-amber-400">
      <h2 className="mb-1 font-semibold text-amber-900">{t('script.updateTitle')}</h2>
      <p className="mb-3 text-sm text-slate-700">{t('script.updateBody')}</p>
      <ol className="list-decimal space-y-3 ps-5 text-sm text-slate-800 marker:font-semibold">
        <li>
          <p>{t('script.step1')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={copy}>
              {t('script.copyLink')}
            </Button>
            <a
              href={CODE_GS_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center rounded-xl px-2 text-sm font-medium text-teal-800 underline active:bg-teal-50"
            >
              {t('script.openLink')}
            </a>
          </div>
        </li>
        <li>{t('script.step2')}</li>
        <li>
          <p>{t('script.step3')}</p>
          <p className="mt-1 font-medium text-amber-900">{t('script.step3Warning')}</p>
        </li>
        <li>{t('script.step4')}</li>
      </ol>
      <p className="mt-3 mb-2 text-sm text-slate-700">{t('script.refreshHint')}</p>
      <Button variant="secondary" className="w-full" onClick={check} disabled={isFetching}>
        {isFetching ? <Spinner /> : <Refresh />} {t('common.refresh')}
      </Button>
    </Card>
  );
}
