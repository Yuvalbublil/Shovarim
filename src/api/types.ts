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
  /** Suggested amount for new vouchers (null = none). Missing until Setup adds the column. */
  default_amount?: number | null;
  /** Expiry for imported vouchers when the email does not say (ISO or ''). */
  default_expiry?: string;
  /** Comma-separated words that mark a Hever (email) voucher name as this type. */
  email_match?: string;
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
  /** How to show the code at the register (scanner names: ean_13, code_128, qr_code…); '' = automatic.
   *  Missing from scripts older than this column. */
  barcode_format?: string;
}

export type HistoryKind = 'create' | 'import_email' | 'use' | 'set_balance' | 'edit' | 'archive' | 'restore' | 'delete';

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

/** A member as admins see it in Settings ▸ People (never the token hash). */
export interface Member {
  id: string;
  name: string;
  role: 'admin' | 'member';
  /** Group ids; may include groups the admin is not in. */
  groups: string[];
  /** false = revoked */
  active: boolean;
  created_at: string;
}

export interface MembersList {
  members: Member[];
  /** The groups the admin can assign (the admin's own). */
  groups: Group[];
}

export interface MemberResult {
  member: Member;
}

/** A new personal link: the token is returned once and never stored. */
export interface MemberLinkResult extends MemberResult {
  token: string;
  /** The group the member was invited to (inviteMember only). */
  group?: Group;
}

export interface InviteInput {
  name: string;
  /** Exactly one of group_id and new_group_name. */
  group_id?: string;
  new_group_name?: string;
  admin?: boolean;
}

/** Something to buy every calendar month: any of `type_ids`, `count` times. */
export interface MonthlyGoal {
  id: string;
  /** '' = named after its types */
  label: string;
  /** Comma-separated type ids */
  type_ids: string;
  count: number;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

/** This month's progress (worked out by the script, Israel time). */
export interface MonthlyStatus {
  /** yyyy-MM */
  month: string;
  today: string;
  /** Days after today until the month ends (0 on the last day). */
  days_left: number;
  /** In the last 7 days of the month. */
  in_window: boolean;
  complete: boolean;
  /** The once-a-month reminder email is on. */
  email_on: boolean;
  /** This month's reminder email was sent. */
  email_sent: boolean;
  /** When Gmail was last read for this month ('' = not yet). */
  checked_at: string;
  progress: { goal_id: string; bought: number; count: number }[];
}

export interface GoalInput {
  label?: string;
  type_ids?: string[];
  count?: number;
}

export interface Bootstrap {
  me: Me;
  groups: Group[];
  members: { id: string; name: string }[];
  types: VoucherType[];
  vouchers: Voucher[];
  history: HistoryEntry[];
  /** Missing from scripts older than monthly goals. */
  goals?: MonthlyGoal[];
  monthly?: MonthlyStatus | null;
  serverTime: string;
  apiVersion: number;
  /** SCRIPT_BUILD of the deployed script; missing or '' from scripts older than build ids. */
  scriptBuild?: string;
}

export interface MutationResult {
  voucher?: Voucher;
  type?: VoucherType;
  types?: VoucherType[];
  goal?: MonthlyGoal;
  goals?: MonthlyGoal[];
  monthly?: MonthlyStatus;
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
  barcode_format?: string;
  allowDuplicate?: boolean;
}

export interface TypeInput {
  name_he?: string;
  name_en?: string;
  balance_url?: string;
  url_per_voucher?: boolean;
  color?: string;
  notes?: string;
  default_amount?: number | null;
  default_expiry?: string;
  email_match?: string;
}
