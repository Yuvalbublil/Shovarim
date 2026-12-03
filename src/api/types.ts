/** Shapes returned by the Apps Script backend (see apps-script/src). */

export interface VoucherType {
  id: string;
  name_he: string;
  name_en: string;
  balance_url: string;
  url_per_voucher: boolean;
  color: string;
  notes: string;
  provider_key: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

export interface Group {
  id: string;
  name: string;
  created_at: string;
}

export type VoucherStatus = 'active' | 'archived' | 'deleted';

export interface Voucher {
  id: string;
  group_id: string;
  type_id: string;
  code: string;
  pin: string;
  /** null = unknown */
  balance: number | null;
  original_amount: number | null;
  /** ISO yyyy-mm-dd or '' */
  expiry: string;
  link: string;
  notes: string;
  status: VoucherStatus;
  source: string;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
  last_checked_at: string;
}

export type HistoryKind = 'create' | 'use' | 'set_balance' | 'edit' | 'archive' | 'restore' | 'delete';

export interface HistoryEntry {
  id: string;
  voucher_id: string;
  kind: HistoryKind;
  amount: number | null;
  balance_after: number | null;
  date: string;
  note: string;
  member_id: string;
  at: string;
}

export interface Me {
  id: string;
  name: string;
  role: 'admin' | 'member';
  groups: string[];
}

export interface Bootstrap {
  me: Me;
  groups: Group[];
  members: { id: string; name: string }[];
  types: VoucherType[];
  vouchers: Voucher[];
  history: HistoryEntry[];
  serverTime: string;
  apiVersion: number;
}

export interface MutationResult {
  voucher?: Voucher;
  type?: VoucherType;
  history?: HistoryEntry[];
}

export interface VoucherInput {
  group_id?: string;
  type_id?: string;
  code?: string;
  pin?: string;
  balance?: number | null;
  original_amount?: number | null;
  expiry?: string;
  link?: string;
  notes?: string;
  source?: 'manual' | 'scan';
  allowDuplicate?: boolean;
}

export interface TypeInput {
  name_he?: string;
  name_en?: string;
  balance_url?: string;
  url_per_voucher?: boolean;
  color?: string;
  notes?: string;
}
