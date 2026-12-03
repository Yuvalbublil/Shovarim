import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError } from '../api/client.ts';
import { en, type Dict, type Key } from './en.ts';
import { he } from './he.ts';

export type Lang = 'he' | 'en';
export type { Key };

const DICTS: Record<Lang, Dict> = { he, en };
const STORAGE_KEY = 'shovarim.lang';

type Vars = Record<string, string | number>;
export type T = (key: Key, vars?: Vars) => string;

interface I18n {
  lang: Lang;
  dir: 'rtl' | 'ltr';
  setLang: (lang: Lang) => void;
  t: T;
}

const Ctx = createContext<I18n | null>(null);

function initialLang(): Lang {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'he' || saved === 'en') return saved;
  const langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
  return langs.some((l) => /^(he|iw)\b/i.test(l || '')) ? 'he' : 'en';
}

export function translate(lang: Lang, key: Key, vars?: Vars) {
  let s = DICTS[lang][key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const dir = lang === 'he' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);

  const setLang = useCallback((l: Lang) => {
    localStorage.setItem(STORAGE_KEY, l);
    setLangState(l);
  }, []);

  const t = useCallback<T>((key, vars) => translate(lang, key, vars), [lang]);
  const value = useMemo(() => ({ lang, dir, setLang, t }) as I18n, [lang, dir, setLang, t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useI18n outside I18nProvider');
  return ctx;
}

const FIELD_KEYS: Partial<Record<string, Key>> = {
  code: 'voucher.code',
  pin: 'voucher.pin',
  balance: 'voucher.balance',
  original_amount: 'form.originalAmount',
  expiry: 'voucher.expiry',
  link: 'voucher.link',
  notes: 'voucher.notes',
  type_id: 'form.type',
  group_id: 'voucher.group',
  amount: 'update.amountUsed',
  date: 'update.date',
  note: 'update.note',
  name: 'types.nameRequired',
  name_he: 'types.nameHe',
  name_en: 'types.nameEn',
  balance_url: 'types.balanceUrl',
  color: 'types.color',
  new_group_name: 'people.newGroupName',
};

/** Error reasons with their own message, whatever the error code. */
const REASON_KEYS: Partial<Record<string, Key>> = {
  self: 'errors.self',
  last_group: 'errors.last_group',
  foreign_groups: 'errors.foreign_groups',
};

/** A friendly message for any error thrown by the API client. */
export function errorMessage(err: unknown, t: T): string {
  if (err instanceof ApiError) {
    // What scripts older than the app answer for actions they do not have yet.
    if (err.message === 'Unknown action') return t('errors.scriptOutdated');
    const field = err.details && typeof err.details.field === 'string' ? err.details.field : '';
    const reason = err.details && typeof err.details.reason === 'string' ? err.details.reason : '';
    if (reason && REASON_KEYS[reason]) return t(REASON_KEYS[reason]!);
    if (err.code === 'invalid' && field && FIELD_KEYS[field]) {
      return t('errors.invalidField', { field: t(FIELD_KEYS[field]!) });
    }
    const key = `errors.${err.code}` as Key;
    if (key in en) return t(key);
  }
  return t('errors.server');
}
