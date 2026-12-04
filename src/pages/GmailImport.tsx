import { useMemo, useState, type SVGProps } from 'react';
import { ApiError } from '../api/client.ts';
import { useGmailImports, useGmailResolve, useGmailScan, type ResolveInput, type ScanResult } from '../api/gmail.ts';
import { useData } from '../api/hooks.ts';
import type { VoucherType } from '../api/types.ts';
import { PageHeader } from '../components/Layout.tsx';
import { useToast } from '../components/toast.tsx';
import { TypeFormSheet } from '../components/TypeFormSheet.tsx';
import { Button, Card, Field, inputClass, Ltr, Spinner } from '../components/ui.tsx';
import { Money } from '../components/voucher-bits.tsx';
import { errorMessage, useI18n } from '../i18n/index.tsx';
import { gmailLink, groupSuggestions, guessWord, type SuggestionGroup } from '../lib/emailImport.ts';
import { formatDate } from '../lib/format.ts';
import { typeName } from '../lib/vouchers.ts';

const NEW_TYPE = '__new__';

export const MailIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg
    viewBox="0 0 24 24"
    width="1em"
    height="1em"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...p}
  >
    <rect x="2" y="4" width="20" height="16" rx="2" />
    <path d="m22 7-10 6L2 7" />
  </svg>
);

/** Settings ▸ Import from Gmail: scan the owner's Hever emails and sort out the suggestions. Admins only. */
export function GmailImport() {
  const { t } = useI18n();
  const data = useData();
  const isAdmin = data.me.role === 'admin';
  const [groupId, setGroupId] = useState(data.me.groups[0] || '');
  const [progress, setProgress] = useState<ScanResult | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const scan = useGmailScan();
  const list = useGmailImports();

  const items = list.data?.items || [];
  const pending = useMemo(() => groupSuggestions(items.filter((i) => i.status === 'pending')), [items]);
  const ignored = useMemo(() => groupSuggestions(items.filter((i) => i.status === 'ignored')), [items]);
  const used = useMemo(() => groupSuggestions(items.filter((i) => i.status === 'used')), [items]);
  const pendingCount = pending.reduce((n, g) => n + g.items.length, 0);

  if (!isAdmin) {
    return (
      <>
        <PageHeader title={t('gmail.title')} back />
        <p className="py-10 text-center text-slate-600">{t('gmail.adminOnly')}</p>
      </>
    );
  }

  const runScan = async () => {
    setResult(null);
    setProgress(null);
    try {
      setResult(await scan.mutateAsync({ group_id: groupId, onProgress: setProgress }));
    } catch {
      // Shown below from scan.error.
    }
  };

  const error = scan.error || list.error;
  const notConnected =
    error instanceof ApiError &&
    (error.code === 'gmail_unavailable' || error.code === 'setup_needed' || error.message === 'Unknown action');

  return (
    <>
      <PageHeader title={t('gmail.title')} back />
      <div className="space-y-4">
        <Card>
          <p className="text-sm text-slate-700">{t('gmail.intro')}</p>
          {list.data?.usedLabel && <p className="mt-2 text-sm text-slate-600">{t('gmail.usedLabel', { label: list.data.usedLabel })}</p>}
          {data.groups.length > 1 && (
            <div className="mt-3">
              <Field label={t('gmail.group')}>
                <select className={inputClass} value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                  {data.groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}
          <Button className="mt-3 w-full" onClick={runScan} disabled={scan.isPending}>
            {scan.isPending ? (
              <>
                <Spinner />
                {progress && t('gmail.scanning', { n: progress.scanned, total: progress.scanned + progress.remaining })}
              </>
            ) : (
              <>
                <MailIcon /> {t('gmail.scan')}
              </>
            )}
          </Button>
        </Card>

        {error && (
          <Card className="ring-red-200">
            <p className="font-medium text-red-700" role="alert">
              {errorMessage(error, t)}
            </p>
            {notConnected && (
              <>
                <h2 className="mt-3 font-semibold">{t('gmail.connectTitle')}</h2>
                <p className="mt-1 text-sm text-slate-700">{t('gmail.connectSteps')}</p>
              </>
            )}
          </Card>
        )}

        {result && <ScanSummary result={result} types={data.types} />}

        <section>
          <h2 className="px-1 text-lg font-semibold">{t('gmail.suggestions', { n: pendingCount })}</h2>
          <p className="mb-2 px-1 text-sm text-slate-600">{t('gmail.suggestionsHint')}</p>
          {list.isLoading && (
            <div className="py-6 text-center text-teal-700">
              <Spinner />
            </div>
          )}
          {!list.isLoading && !list.error && pending.length === 0 && <p className="px-1 py-4 text-slate-500">{t('gmail.noSuggestions')}</p>}
          {pendingCount > 0 && <MarkAllUsed ids={pending.flatMap((g) => g.items.map((i) => i.id))} />}
          <div className="space-y-3">
            {pending.map((g) => (
              <SuggestionCard key={g.title} group={g} groupId={groupId} />
            ))}
          </div>
        </section>

        {used.length > 0 && <FoldedList groups={used} title="gmail.usedList" undo="unuse" undoLabel="gmail.unuse" />}
        {ignored.length > 0 && <FoldedList groups={ignored} title="gmail.ignored" undo="restore" undoLabel="gmail.restore" />}
      </div>
    </>
  );
}

function ScanSummary({ result, types }: { result: ScanResult; types: VoucherType[] }) {
  const { t, lang } = useI18n();
  const all = [...types, ...result.createdTypes];
  const name = (id: string) => typeName(all.find((ty) => ty.id === id), lang);
  const nothing = !result.added.length && !result.createdTypes.length && !result.archived;
  return (
    <Card>
      <h2 className="mb-1 font-semibold">{t('gmail.resultTitle')}</h2>
      <ul className="space-y-0.5 text-sm text-slate-700">
        {result.createdTypes.map((ty) => (
          <li key={`new-${ty.id}`}>{t('gmail.resultNewType', { type: typeName(ty, lang) })}</li>
        ))}
        {result.added.map((a) => (
          <li key={a.type_id}>{t('gmail.resultAdded', { n: a.count, type: name(a.type_id) })}</li>
        ))}
        {result.archived > 0 && <li>{t('gmail.resultArchived', { n: result.archived })}</li>}
        {result.skipped > 0 && <li>{t('gmail.resultSkipped', { n: result.skipped })}</li>}
        {nothing && <li>{t('gmail.resultNothing')}</li>}
      </ul>
    </Card>
  );
}

function SuggestionCard({ group, groupId }: { group: SuggestionGroup; groupId: string }) {
  const { t, lang } = useI18n();
  const data = useData();
  const toast = useToast();
  const resolve = useGmailResolve();
  const [typeId, setTypeId] = useState('');
  const [remember, setRemember] = useState(() => guessWord(group.title));
  const [rememberOn, setRememberOn] = useState(true);
  const [addingType, setAddingType] = useState(false);
  const [error, setError] = useState('');
  const n = group.items.length;
  const ids = group.items.map((i) => i.id);
  const hint = group.hint;
  const hintName = hint ? (lang === 'he' ? hint.name_he || hint.name_en : hint.name_en || hint.name_he) : '';
  // Which button is waiting for the script, to show its spinner.
  const busy = resolve.isPending ? (resolve.variables?.hint ? 'hint' : resolve.variables?.action) : null;

  const types = useMemo(
    () => data.types.filter((ty) => !ty.deleted).sort((a, b) => typeName(a, lang).localeCompare(typeName(b, lang), lang)),
    [data.types, lang],
  );

  const act = async (action: 'add' | 'addHint' | 'ignore' | 'used') => {
    setError('');
    const payload: ResolveInput =
      action === 'addHint'
        ? { ids, action: 'add', hint: hint?.key, group_id: groupId }
        : action === 'add'
          ? { ids, action, type_id: typeId, group_id: groupId, remember: rememberOn ? remember.trim() : '' }
          : { ids, action };
    try {
      const r = await resolve.mutateAsync(payload);
      if (payload.action === 'add') toast(t('gmail.added', { n: r.vouchers.length }));
      if (payload.action === 'used') toast(t('gmail.markedUsed', { n: r.items.length }));
    } catch (err) {
      setError(errorMessage(err, t));
    }
  };

  const guess = guessWord(group.title);
  const hebrew = /[א-ת]/.test(guess);

  return (
    <Card>
      <p className="leading-snug font-semibold">{group.title}</p>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
        {n > 1 && <Ltr className="font-semibold text-slate-800">×{n}</Ltr>}
        {group.amount != null && <Money value={group.amount} />}
        {group.latest && <span>{t('gmail.purchased', { date: formatDate(group.latest) })}</span>}
        {group.used > 0 && (
          <span className="rounded-full bg-amber-50 px-2 text-amber-800">
            {t('gmail.usedBadge')}
            {group.used < n ? ` ${group.used}` : ''}
          </span>
        )}
        <a href={gmailLink(group.items[0].message_id)} target="_blank" rel="noreferrer" className="text-teal-700 underline">
          {t('gmail.openEmail')}
        </a>
      </div>

      {hint && (
        <>
          <Button className="mt-3 w-full" disabled={resolve.isPending} onClick={() => act('addHint')}>
            {busy === 'hint' ? (
              <Spinner />
            ) : (
              <>
                <span className="size-3 shrink-0 rounded-full ring-2 ring-white/70" style={{ background: hint.color }} aria-hidden="true" />
                {t('gmail.addAsType', { n, type: hintName })}
              </>
            )}
          </Button>
          <p className="mt-1 text-xs text-slate-500">{t('gmail.suggestedType')}</p>
        </>
      )}

      <select
        className={`${inputClass} mt-3`}
        aria-label={t('gmail.chooseType')}
        value={typeId}
        onChange={(e) => (e.target.value === NEW_TYPE ? setAddingType(true) : setTypeId(e.target.value))}
      >
        <option value="" disabled>
          {t('gmail.chooseType')}
        </option>
        {types.map((ty) => (
          <option key={ty.id} value={ty.id}>
            {typeName(ty, lang)}
          </option>
        ))}
        <option value={NEW_TYPE}>{t('form.newType')}</option>
      </select>

      <label className="mt-3 flex min-h-9 items-center gap-2 text-sm">
        <input type="checkbox" className="size-5 accent-teal-700" checked={rememberOn} onChange={(e) => setRememberOn(e.target.checked)} />
        <span>{t('gmail.remember')}</span>
      </label>
      {rememberOn && (
        <input
          className={`${inputClass} mt-1`}
          aria-label={t('gmail.remember')}
          value={remember}
          maxLength={100}
          onChange={(e) => setRemember(e.target.value)}
        />
      )}

      {error && (
        <p className="mt-2 text-sm font-medium text-red-700" role="alert">
          {error}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <Button className="flex-1" variant={hint ? 'secondary' : 'primary'} disabled={!typeId || resolve.isPending} onClick={() => act('add')}>
          {busy === 'add' ? <Spinner /> : t('gmail.addCount', { n })}
        </Button>
        <Button variant="secondary" disabled={resolve.isPending} onClick={() => act('used')}>
          {busy === 'used' ? <Spinner /> : t('gmail.markUsed')}
        </Button>
        <Button variant="secondary" disabled={resolve.isPending} onClick={() => act('ignore')}>
          {t('gmail.ignore')}
        </Button>
      </div>

      {addingType && (
        <TypeFormSheet
          open
          onClose={() => setAddingType(false)}
          initial={
            hint
              ? {
                  // A known brand: start from its built-in values instead of a guessed word.
                  name_he: hint.name_he,
                  name_en: hint.name_en,
                  color: hint.color,
                  default_amount: group.amount ?? hint.default_amount,
                  default_expiry: hint.default_expiry,
                  email_match: hint.keywords.join(', '),
                }
              : { ...(hebrew ? { name_he: guess } : { name_en: guess }), default_amount: group.amount }
          }
          onSaved={(ty) => setTypeId(ty.id)}
        />
      )}
    </Card>
  );
}

/** "Mark all as used": dismisses every waiting suggestion in one go, after asking. */
function MarkAllUsed({ ids }: { ids: string[] }) {
  const { t } = useI18n();
  const toast = useToast();
  const resolve = useGmailResolve();
  const [error, setError] = useState('');
  const run = async () => {
    if (!window.confirm(t('gmail.markAllUsedConfirm', { n: ids.length }))) return;
    setError('');
    try {
      const r = await resolve.mutateAsync({ ids, action: 'used' });
      toast(t('gmail.markedUsed', { n: r.items.length }));
    } catch (err) {
      setError(errorMessage(err, t));
    }
  };
  return (
    <div className="mb-3">
      <Button variant="secondary" className="w-full" disabled={resolve.isPending} onClick={run}>
        {resolve.isPending ? <Spinner /> : t('gmail.markAllUsed', { n: ids.length })}
      </Button>
      {error && (
        <p className="mt-2 text-sm font-medium text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** A folded list of dismissed suggestions (ignored, or marked used), each with a button that puts it back. */
function FoldedList({
  groups,
  title,
  undo,
  undoLabel,
}: {
  groups: SuggestionGroup[];
  title: 'gmail.ignored' | 'gmail.usedList';
  undo: 'restore' | 'unuse';
  undoLabel: 'gmail.restore' | 'gmail.unuse';
}) {
  const { t } = useI18n();
  const resolve = useGmailResolve();
  const n = groups.reduce((s, g) => s + g.items.length, 0);
  return (
    <details className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70">
      <summary className="cursor-pointer font-semibold">{t(title, { n })}</summary>
      <ul className="mt-2 divide-y divide-slate-100">
        {groups.map((g) => (
          <li key={g.title} className="flex items-center gap-2 py-2">
            <span className="min-w-0 flex-1 text-sm text-slate-700">
              {g.title}
              {g.items.length > 1 && <Ltr className="ms-1 font-semibold">×{g.items.length}</Ltr>}
            </span>
            <Button variant="ghost" disabled={resolve.isPending} onClick={() => resolve.mutate({ ids: g.items.map((i) => i.id), action: undo })}>
              {t(undoLabel)}
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
