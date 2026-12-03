/** Import from Gmail (Hever vouchers): admins only. See apps-script/src/gmail.js. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from './client.ts';
import { mergeScan } from '../lib/emailImport.ts';
import { BOOT_KEY, useBootstrap } from './hooks.ts';
import { getSession } from './session.ts';
import type { Voucher, VoucherType } from './types.ts';

export type ImportStatus = 'added' | 'pending' | 'ignored';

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
  action: 'add' | 'ignore' | 'restore';
  type_id?: string;
  group_id?: string;
  remember?: string;
}

export interface ResolveResult {
  items: EmailImport[];
  vouchers: Voucher[];
  type: VoucherType | null;
}

export const IMPORTS_KEY = ['gmailImports'] as const;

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
    mutationFn: (payload: ResolveInput) => call<ResolveResult>('gmailResolve', payload),
    onSuccess: (r) => {
      qc.setQueryData<EmailImportsList>(IMPORTS_KEY, (old) => {
        if (!old) return old;
        const changed = new Map(r.items.map((i) => [i.id, i]));
        return { ...old, items: old.items.map((i) => changed.get(i.id) || i).filter((i) => i.status !== 'added') };
      });
    },
    onSettled: (r) => {
      if (r && (r.vouchers.length || r.type)) void qc.invalidateQueries({ queryKey: BOOT_KEY });
    },
  });
}
