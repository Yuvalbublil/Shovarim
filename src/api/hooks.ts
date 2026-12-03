import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { call } from './client.ts';
import { getSession } from './session.ts';
import type { Bootstrap, MutationResult, TypeInput, VoucherInput } from './types.ts';

export const BOOT_KEY = ['bootstrap'] as const;

export function useBootstrap() {
  return useQuery({
    queryKey: BOOT_KEY,
    queryFn: () => call<Bootstrap>('bootstrap'),
    enabled: !!getSession(),
    staleTime: 30_000,
  });
}

/** For screens rendered under <Layout>, which only renders once data is available. */
export function useData(): Bootstrap {
  const { data } = useBootstrap();
  if (!data) throw new Error('useData() used before data was loaded');
  return data;
}

function upsert<T extends { id: string }>(list: T[], item: T) {
  return list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
}

/** Merges a write's result into the cached data, so the UI updates without a full reload. */
export function applyResult(qc: QueryClient, r: MutationResult) {
  qc.setQueryData<Bootstrap>(BOOT_KEY, (old) => {
    if (!old) return old;
    let vouchers = old.vouchers;
    if (r.voucher) {
      const v = r.voucher;
      vouchers = v.status === 'deleted' ? vouchers.filter((x) => x.id !== v.id) : upsert(vouchers, v);
    }
    return {
      ...old,
      vouchers,
      types: r.type ? upsert(old.types, r.type) : old.types,
      history: r.history && r.history.length ? [...old.history, ...r.history] : old.history,
    };
  });
}

function useAction<P extends object>(action: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: P) => call<MutationResult>(action, payload),
    onSuccess: (r) => applyResult(qc, r),
  });
}

export const useAddVoucher = () => useAction<VoucherInput>('addVoucher');
export const useUpdateVoucher = () => useAction<{ id: string; patch: VoucherInput }>('updateVoucher');
export const useUseVoucher = () => useAction<{ id: string; amount: number; date: string; note: string }>('useVoucher');
export const useSetBalance = () => useAction<{ id: string; balance: number; date: string; note: string }>('setBalance');
export const useArchiveVoucher = () => useAction<{ id: string; archived: boolean }>('archiveVoucher');
export const useDeleteVoucher = () => useAction<{ id: string }>('deleteVoucher');
export const useAddType = () => useAction<TypeInput>('addType');
export const useUpdateType = () => useAction<{ id: string; patch: TypeInput }>('updateType');
export const useDeleteType = () => useAction<{ id: string }>('deleteType');
