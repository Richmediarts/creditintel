import { getDb } from '@/lib/db'
import { getBills, getPaychecks } from '@/lib/budget-db'
import { getIncomeSchedules, getReserves } from '@/lib/household-db'
import { buildRulePlan, DEFAULT_RULE_SETTINGS, isBudgetView, validTargets, isBucket, type RuleSettings } from '@/lib/utils/budget-overview'

export async function getRuleSettings(userId: number): Promise<RuleSettings> {
  const row = await getDb().prepare('SELECT preferences FROM budget_rule_preferences WHERE user_id = ?').get(userId) as { preferences: RuleSettings } | undefined
  const p = row?.preferences
  return {
    view: isBudgetView(p?.view) ? p.view : DEFAULT_RULE_SETTINGS.view,
    paycheckFrequency: isBudgetView(p?.paycheckFrequency) ? p.paycheckFrequency : DEFAULT_RULE_SETTINGS.paycheckFrequency,
    targets: validTargets(p?.targets) ? p.targets : { ...DEFAULT_RULE_SETTINGS.targets },
    assignments: Object.fromEntries(Object.entries(p?.assignments || {}).filter(([key, bucket]) => /^(bill|reserve):[1-9]\d*$/.test(key) && isBucket(bucket))),
  }
}
export async function saveRuleSettings(userId: number, settings: RuleSettings) {
  await getDb().prepare(
    'INSERT INTO budget_rule_preferences (user_id, preferences) VALUES (?, ?::jsonb) ON CONFLICT (user_id) DO UPDATE SET preferences = EXCLUDED.preferences, updated_at = NOW()'
  ).run(userId, JSON.stringify(settings))
}
export async function getRulePlan(userId: number) {
  const [bills, paychecks, schedules, reserves, settings] = await Promise.all([
    getBills(userId), getPaychecks(userId), getIncomeSchedules(userId), getReserves(userId), getRuleSettings(userId),
  ])
  const latest = [...paychecks].sort((a, b) =>
    (b.check_date || b.pay_date || '').localeCompare(a.check_date || a.pay_date || ''))[0]
  return buildRulePlan({ bills, schedules, reserves, settings,
    latestPaycheck: latest ? { net_pay: latest.net_pay, date: latest.check_date || latest.pay_date } : null })
}
