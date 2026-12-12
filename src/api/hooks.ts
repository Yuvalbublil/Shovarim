import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { call } from './client.ts';
import { getSession, setSession } from './session.ts';
import type {
  Bootstrap,
  GoalInput,
  InviteInput,
  Member,
  MemberLinkResult,
  MemberResult,
  MembersList,
  MutationResult,
  TypeInput,
  VoucherInput,
} from './types.ts';

export const BOOT_KEY = ['bootstrap'] as const;
export const MEMBERS_KEY = ['members'] as const;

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
    let types = r.types || old.types;
    if (r.type) types = upsert(types, r.type);
    let goals = old.goals || [];
    for (const g of [...(r.goals || []), ...(r.goal ? [r.goal] : [])]) {
      goals = g.deleted ? goals.filter((x) => x.id !== g.id) : upsert(goals, g);
    }
    return {
      ...old,
      vouchers,
      types,
      goals,
      monthly: r.monthly || old.monthly,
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
export const useAddGoal = () => useAction<GoalInput>('addGoal');
export const useUpdateGoal = () => useAction<{ id: string; patch: GoalInput }>('updateGoal');
export const useDeleteGoal = () => useAction<{ id: string }>('deleteGoal');
export const useAddDefaultGoals = () => useAction<object>('addDefaultGoals');
export const useSetMonthlyEmail = () => useAction<{ on: boolean }>('setMonthlyEmail');

/* ---------- People (admins only) ---------- */

/** Everyone who shares a group with the caller, revoked members included. Admins only. */
export function useMembers() {
  const { data } = useBootstrap();
  return useQuery({
    queryKey: MEMBERS_KEY,
    queryFn: () => call<MembersList>('listMembers'),
    enabled: !!getSession() && data?.me.role === 'admin',
    staleTime: 30_000,
  });
}

/** Updates the People list; reloads the wallet data too when groups or memberships changed. */
function applyMember(qc: QueryClient, member: Member, membershipChanged: boolean) {
  qc.setQueryData<MembersList>(MEMBERS_KEY, (old) => old && { ...old, members: upsert(old.members, member) });
  void qc.invalidateQueries({ queryKey: MEMBERS_KEY });
  if (membershipChanged) void qc.invalidateQueries({ queryKey: BOOT_KEY });
}

export function useInviteMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: InviteInput) => call<MemberLinkResult>('inviteMember', payload),
    onSuccess: (r) => {
      // A new group (the caller joined it) shows up at once; the reload fills in the rest.
      const group = r.group;
      if (group) {
        qc.setQueryData<Bootstrap>(BOOT_KEY, (old) =>
          old && !old.groups.some((g) => g.id === group.id)
            ? { ...old, groups: [...old.groups, group], me: { ...old.me, groups: [...old.me.groups, group.id] } }
            : old,
        );
      }
      applyMember(qc, r.member, true);
    },
  });
}

export function useNewMemberLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { id: string }) => call<MemberLinkResult>('newMemberLink', payload),
    onSuccess: (r) => {
      // A new link for yourself: the old one stops working, so this device switches to the new one.
      const session = getSession();
      if (session && qc.getQueryData<Bootstrap>(BOOT_KEY)?.me.id === r.member.id) setSession({ ...session, token: r.token });
      applyMember(qc, r.member, false);
    },
  });
}

function useMemberAction<P extends object>(action: string, membershipChanged: boolean) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: P) => call<MemberResult>(action, payload),
    onSuccess: (r) => applyMember(qc, r.member, membershipChanged),
  });
}

export const useRevokeMember = () => useMemberAction<{ id: string }>('revokeMember', false);
export const useSetMemberGroups = () => useMemberAction<{ id: string; add: string[]; remove: string[] }>('setMemberGroups', true);
