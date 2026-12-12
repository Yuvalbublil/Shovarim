import { useMemo, useState, type FormEvent } from 'react';
import { useAddDefaultGoals, useAddGoal, useData, useDeleteGoal, useSetMonthlyEmail, useUpdateGoal } from '../api/hooks.ts';
import type { MonthlyGoal } from '../api/types.ts';
import { PageHeader } from '../components/Layout.tsx';
import { Pencil, Plus, Trash } from '../components/icons.tsx';
import { useToast } from '../components/toast.tsx';
import { Button, Card, Field, IconButton, inputClass, Sheet, Spinner } from '../components/ui.tsx';
import { TypeDot } from '../components/voucher-bits.tsx';
import { errorMessage, useI18n } from '../i18n/index.tsx';
import { goalRows, goalTypeIds } from '../lib/monthly.ts';
import { typeName } from '../lib/vouchers.ts';

/** Add a goal (anyone) or edit/delete one (admins). */
function GoalSheet({ goal, onClose, canDelete }: { goal?: MonthlyGoal; onClose: () => void; canDelete: boolean }) {
  const { t, lang } = useI18n();
  const data = useData();
  const toast = useToast();
  const [label, setLabel] = useState(goal?.label || '');
  const [count, setCount] = useState(String(goal?.count || 1));
  const [typeIds, setTypeIds] = useState<string[]>(goal ? goalTypeIds(goal) : []);
  const [error, setError] = useState('');
  const add = useAddGoal();
  const update = useUpdateGoal();
  const del = useDeleteGoal();
  const pending = add.isPending || update.isPending || del.isPending;
  const types = useMemo(
    () => data.types.filter((ty) => !ty.deleted).sort((a, b) => typeName(a, lang).localeCompare(typeName(b, lang), lang)),
    [data.types, lang],
  );

  const toggle = (id: string) => setTypeIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const n = Number(count);
    if (!Number.isInteger(n) || n < 1 || n > 99) return setError(t('errors.invalidField', { field: t('monthly.count') }));
    if (!typeIds.length) return setError(t('monthly.typesRequired'));
    const fields = { label: label.trim(), count: n, type_ids: typeIds };
    try {
      if (goal) await update.mutateAsync({ id: goal.id, patch: fields });
      else await add.mutateAsync(fields);
      toast(t('form.saved'));
      onClose();
    } catch (err) {
      setError(errorMessage(err, t));
    }
  };

  const remove = async () => {
    if (!goal || !window.confirm(t('monthly.deleteConfirm'))) return;
    try {
      await del.mutateAsync({ id: goal.id });
      onClose();
    } catch (err) {
      setError(errorMessage(err, t));
    }
  };

  return (
    <Sheet open title={goal ? t('monthly.editTitle') : t('monthly.newTitle')} onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-4">
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">{t('monthly.types')}</span>
          <p className="mb-2 text-xs text-slate-500">{t('monthly.typesHint')}</p>
          <div className="flex flex-wrap gap-2">
            {types.map((ty) => {
              const on = typeIds.includes(ty.id);
              return (
                <button
                  key={ty.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(ty.id)}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-sm font-medium ${
                    on ? 'bg-teal-700 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-300'
                  }`}
                >
                  <TypeDot type={ty} className="size-2.5" />
                  {typeName(ty, lang)}
                </button>
              );
            })}
          </div>
        </div>
        <Field label={t('monthly.count')}>
          <input className={inputClass} dir="ltr" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
        </Field>
        <Field label={t('monthly.label')} hint={t('monthly.labelHint')}>
          <input className={inputClass} value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} />
        </Field>
        {error && (
          <p className="text-sm font-medium text-red-700" role="alert">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" className="flex-1" disabled={pending}>
            {pending ? <Spinner /> : t('common.save')}
          </Button>
          {goal && canDelete && (
            <Button variant="danger" onClick={remove} disabled={pending}>
              <Trash /> {t('common.delete')}
            </Button>
          )}
        </div>
      </form>
    </Sheet>
  );
}

export function MonthlyGoals() {
  const { t, lang } = useI18n();
  const data = useData();
  const toast = useToast();
  const isAdmin = data.me.role === 'admin';
  const [editing, setEditing] = useState<MonthlyGoal | 'new' | null>(null);
  const addDefaults = useAddDefaultGoals();
  const setEmail = useSetMonthlyEmail();
  const rows = useMemo(() => goalRows(data.goals || [], data.monthly, data.types, lang), [data, lang]);
  const monthly = data.monthly;
  const supported = data.goals !== undefined;

  const month = monthly
    ? new Date(`${monthly.month}-01T12:00:00`).toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-GB', { month: 'long', year: 'numeric' })
    : '';

  const run = async (p: Promise<unknown>) => {
    try {
      await p;
      toast(t('form.saved'));
    } catch (err) {
      toast(errorMessage(err, t));
    }
  };

  return (
    <>
      <PageHeader
        title={t('monthly.title')}
        back
        actions={
          supported && (
            <Button variant="ghost" onClick={() => setEditing('new')}>
              <Plus /> {t('monthly.add')}
            </Button>
          )
        }
      />
      <p className="mb-3 px-1 text-sm text-slate-600">{t('monthly.hint')}</p>

      {!supported && <Card className="text-sm text-slate-700">{t('errors.scriptOutdated')}</Card>}

      {supported && rows.length === 0 && (
        <Card className="space-y-3 text-center">
          <p className="text-slate-600">{t('monthly.empty')}</p>
          <Button className="w-full" disabled={addDefaults.isPending} onClick={() => run(addDefaults.mutateAsync({}))}>
            {addDefaults.isPending ? <Spinner /> : t('monthly.addDefaults')}
          </Button>
        </Card>
      )}

      {rows.length > 0 && (
        <Card className="p-1">
          {month && <h2 className="px-3 pt-2 text-sm font-semibold text-slate-500">{t('monthly.thisMonth', { month })}</h2>}
          <div className="divide-y divide-slate-100">
            {rows.map((r) => (
              <div key={r.goal.id} className="flex items-center gap-3 px-3 py-3">
                <span
                  className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                    r.done ? 'bg-teal-100 text-teal-800' : 'bg-amber-100 text-amber-900'
                  }`}
                  aria-hidden="true"
                >
                  {r.done ? '✓' : r.count - r.bought}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{r.name}</div>
                  <div className="text-sm text-slate-600">{t('monthly.progress', { bought: r.bought, count: r.count })}</div>
                </div>
                {isAdmin && (
                  <IconButton label={t('common.edit')} onClick={() => setEditing(r.goal)}>
                    <Pencil />
                  </IconButton>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {supported && monthly && isAdmin && (
        <Card className="mt-4">
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              className="size-5 accent-teal-700"
              checked={monthly.email_on}
              disabled={setEmail.isPending}
              onChange={(e) => run(setEmail.mutateAsync({ on: e.target.checked }))}
            />
            <span className="font-medium">{t('monthly.email')}</span>
          </label>
          <p className="mt-1 text-sm text-slate-600">{t('monthly.emailHint')}</p>
          {monthly.email_sent && <p className="mt-1 text-sm text-slate-600">{t('monthly.emailSent')}</p>}
        </Card>
      )}

      {supported && <p className="mt-3 px-1 text-xs text-slate-500">{t('monthly.howCounted')}</p>}

      {editing && <GoalSheet key={editing === 'new' ? 'new' : editing.id} goal={editing === 'new' ? undefined : editing} canDelete={isAdmin} onClose={() => setEditing(null)} />}
    </>
  );
}
