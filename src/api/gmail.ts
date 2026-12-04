/** Import from Gmail (Hever vouchers): admins only. See apps-script/src/gmail.js. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from './client.ts';
import { mergeScan } from '../lib/emailImport.ts';
import { BOOT_KEY, useBootstrap } from './hooks.ts';
import { getSession } from './session.ts';
import type { Voucher, VoucherType } from './types.ts';

/** `used`: dismissed as already used, without adding a voucher (it can be put back). */
export type ImportStatus = 'added' | 'pending' | 'ignored' | 'used';

/**
 * A built-in Hever brand the app can create as a type in one tap (HEVER_HINTS in
 * apps-script/src/hever.js). `keywords` become the new type's email words.
 */
export interface HeverHint {
  key: string;
  name_he: string;
  name_en: string;
  color: string;
  default_amount: number | null;
  /** ISO date or '' (unknown). */
  default_expiry: string;
  keywords: string[];
}

/** One voucher found in an email. */
export interface EmailImport {
  id: string;
  message_id: string;
  code: string;
  /** The voucher's name in the email. */
  title: string;
  /** Value stated in the name ("למימוש 100 ₪"); null when not stated. */
  amount: number | null;
  quantity: number | null;
  purchased_at: string;
  /** The email carries the "used" label: the voucher is added as archived. */
  used: boolean;
  status: ImportStatus;
  type_id: string;
  voucher_id: string;
  group_id: string;
  scanned_at: string;
  /** The built-in type this voucher name points to, offered as a one-tap "add as". Missing from older scripts. */
  hint: HeverHint | null;
}

export interface EmailImportsList {
  items: EmailImport[];
  usedLabel: string;
}

export interface ScanResult {
  added: { type_id: string; count: number }[];
  createdTypes: VoucherType[];
  archived: number;
  /** Emails with no readable code. */
  skipped: number;
  /** Suggestions waiting for a type (all of them, not only from this scan). */
  pending: number;
  scanned: number;
  /** Emails not read yet: scan again to continue. */
  remaining: number;
  total: number;
}

export interface ResolveInput {
  ids: string[];
  action: 'add' | 'ignore' | 'restore' | 'used' | 'unuse';
  type_id?: string;
  /** Instead of `type_id`: a HeverHint key; the script creates that type if there is none yet. */
  hint?: string;
  group_id?: string;
  remember?: string;
}

export interface ResolveResult {
  items: EmailImport[];
  vouchers: Voucher[];
  type: VoucherType | null;
}

export const IMPORTS_KEY = ['gmailImports'] as const;

/** Ids per gmailResolve call (GMAIL_RESOLVE_MAX in apps-script/src/gmail.js); longer lists go in parts. */
export const RESOLVE_MAX = 1000;

export function useGmailImports() {
  const { data } = useBootstrap();
  return useQuery({
    queryKey: IMPORTS_KEY,
    queryFn: () => call<EmailImportsList>('gmailImports'),
    enabled: !!getSession() && data?.me.role === 'admin',
    staleTime: 10_000,
    // The list needs the server; a failed load is shown on the page instead of retried.
    retry: false,
  });
}

/** Scans until every new email is read; `onProgress` gets each step's result. */
export function useGmailScan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ group_id, onProgress }: { group_id: string; onProgress?: (r: ScanResult) => void }) => {
      const total: ScanResult = { added: [], createdTypes: [], archived: 0, skipped: 0, pending: 0, scanned: 0, remaining: 0, total: 0 };
      for (let round = 0; round < 50; round++) {
        const r = await call<ScanResult>('gmailScan', { group_id });
        mergeScan(total, r);
        onProgress?.({ ...total });
        if (r.remaining <= 0 || r.scanned === 0) break;
      }
      return total;
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: BOOT_KEY });
      void qc.invalidateQueries({ queryKey: IMPORTS_KEY });
    },
  });
}

export function useGmailResolve() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: ResolveInput) => {
      if (payload.ids.length <= RESOLVE_MAX) return call<ResolveResult>('gmailResolve', payload);
      const out: ResolveResult = { items: [], vouchers: [], type: null };
      for (let i = 0; i < payload.ids.length; i += RESOLVE_MAX) {
        const r = await call<ResolveResult>('gmailResolve', { ...payload, ids: payload.ids.slice(i, i + RESOLVE_MAX) });
        out.items.push(...r.items);
        out.vouchers.push(...r.vouchers);
        out.type = r.type || out.type;
      }
      return out;
    },
    onSuccess: (r) => {
      qc.setQueryData<EmailImportsList>(IMPORTS_KEY, (old) => {
        if (!old) return old;
        const changed = new Map(r.items.map((i) => [i.id, i]));
        return { ...old, items: old.items.map((i) => changed.get(i.id) || i).filter((i) => i.status !== 'added') };
      });
    },
    // A long list sent in parts may have changed some items before failing: reload it.
    onError: () => void qc.invalidateQueries({ queryKey: IMPORTS_KEY }),
    onSettled: (r) => {
      if (r && (r.vouchers.length || r.type)) void qc.invalidateQueries({ queryKey: BOOT_KEY });
    },
  });
}
