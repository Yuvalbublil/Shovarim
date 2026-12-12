import type { MonthlyGoal, MonthlyStatus, VoucherType } from '../api/types.ts';
import type { Lang } from '../i18n/index.tsx';
import { typeName } from './vouchers.ts';

export function goalTypeIds(goal: Pick<MonthlyGoal, 'type_ids'>): string[] {
  return goal.type_ids
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** The goal's label, or its types' names joined with " / ". */
export function goalName(goal: MonthlyGoal, types: VoucherType[], lang: Lang) {
  if (goal.label) return goal.label;
  const byId = new Map(types.map((t) => [t.id, t]));
  return goalTypeIds(goal)
    .map((id) => byId.get(id))
    .filter((t): t is VoucherType => !!t)
    .map((t) => typeName(t, lang))
    .join(' / ');
}

export interface GoalRow {
  goal: MonthlyGoal;
  name: string;
  bought: number;
  count: number;
  done: boolean;
}

/** Goals with this month's progress, in sheet order. */
export function goalRows(goals: MonthlyGoal[], monthly: MonthlyStatus | null | undefined, types: VoucherType[], lang: Lang): GoalRow[] {
  const progress = new Map((monthly?.progress || []).map((p) => [p.goal_id, p]));
  return goals
    .filter((g) => !g.deleted)
    .map((goal) => {
      const bought = progress.get(goal.id)?.bought ?? 0;
      return { goal, name: goalName(goal, types, lang), bought, count: goal.count, done: bought >= goal.count };
    });
}

/** The Wallet banner shows in the last 7 days of the month, while some goal is short. */
export function showReminder(monthly: MonthlyStatus | null | undefined, rows: GoalRow[]) {
  return !!monthly && monthly.in_window && rows.some((r) => !r.done);
}
