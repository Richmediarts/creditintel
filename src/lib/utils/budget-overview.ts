import { categorize, type Bucket } from './budgetRule'

export const VIEW_OPTIONS = [
  { value: 'weekly', label: 'Weekly', count: 52, unit: 'week' },
  { value: 'biweekly', label: 'Biweekly', count: 26, unit: 'two weeks' },
  { value: 'semimonthly', label: 'Twice a month', count: 24, unit: 'half-month' },
  { value: 'monthly', label: 'Once a month', count: 12, unit: 'month' },
  { value: 'yearly', label: 'Once a year', count: 1, unit: 'year' },
] as const
export type BudgetView = typeof VIEW_OPTIONS[number]['value']
export type Targets = Record<Bucket, number>
export interface RuleSettings {
  view: BudgetView
  paycheckFrequency: BudgetView
  targets: Targets
  assignments: Record<string, Bucket>
}
export const DEFAULT_RULE_SETTINGS: RuleSettings = {
  view: 'monthly', paycheckFrequency: 'biweekly',
  targets: { needs: 50, wants: 30, savings: 20 }, assignments: {},
}
export const roundMoney = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export function isBudgetView(v: unknown): v is BudgetView {
  return VIEW_OPTIONS.some(option => option.value === v)
}
export function isBucket(v: unknown): v is Bucket {
  return v === 'needs' || v === 'wants' || v === 'savings'
}
export function validTargets(v: unknown): v is Targets {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const t = v as Targets
  return ['needs', 'wants', 'savings'].every(k => typeof t[k as Bucket] === 'number' &&
    Number.isFinite(t[k as Bucket]) && t[k as Bucket] >= 0 && t[k as Bucket] <= 100) &&
    Math.abs(t.needs + t.wants + t.savings - 100) < 0.00001
}
export function occurrencesPerYear(frequency: string | null | undefined): number | null {
  const view = VIEW_OPTIONS.find(option => option.value === frequency)
  if (view) return view.count
  return frequency === 'quarterly' ? 4 : frequency === 'semiannual' ? 2 : null
}
export interface OverviewBill {
  id: number; payee_name?: string; amount: number | null; amount_status?: string
  is_recurring: number; recurrence_type?: string; is_paid: number; due_date?: string
  credit_card_id?: number | null
}
export interface OverviewSchedule {
  id: number; name: string; frequency: string; net_amount: number; is_active: number
}
export interface OverviewReserve {
  id: number; name: string; per_period: number; status: string; bill_id?: number | null
}
export interface RuleItem {
  key: string; name: string; bucket: Bucket; annualAmount: number | null
  amount: number | null; frequency: string; source: 'bill' | 'reserve'
  estimated: boolean; assigned: boolean
}
export interface IncomeSource {
  name: string; amount: number; frequency: string; annualAmount: number; assumed: boolean
}
export interface RulePlan {
  annualIncome: number
  incomeSources: IncomeSource[]
  items: RuleItem[]
  oneTimeBills: { id: number; name: string; amount: number | null; dueDate: string | null }[]
  warnings: string[]
  settings: RuleSettings
}
const knownAmount = (amount: number | null, status?: string) =>
  amount !== null && Number.isFinite(Number(amount)) && Number(amount) >= 0 &&
  status !== 'missing' && status !== 'unknown'

/** Average recurring plan, not a dated cash-flow ledger. Never includes bank balances,
 * category limits, transactions, or savings already accumulated as fresh income. */
export function buildRulePlan(input: {
  bills: OverviewBill[]; schedules: OverviewSchedule[]; reserves: OverviewReserve[]
  latestPaycheck: { net_pay?: number | null; date?: string | null } | null
  settings: RuleSettings
}): RulePlan {
  const { bills, schedules, reserves, latestPaycheck, settings } = input
  const plan: RulePlan = { annualIncome: 0, incomeSources: [], items: [], oneTimeBills: [], warnings: [], settings }
  const active = schedules.filter(s => s.is_active)
  if (active.length) {
    for (const schedule of active) {
      const count = occurrencesPerYear(schedule.frequency)
      const amount = Number(schedule.net_amount)
      if (!count || !Number.isFinite(amount) || amount < 0) {
        plan.warnings.push('Review the income amount or frequency for ' + schedule.name + '.')
        continue
      }
      plan.incomeSources.push({ name: schedule.name, amount, frequency: schedule.frequency, annualAmount: amount * count, assumed: false })
    }
  } else if (latestPaycheck && Number(latestPaycheck.net_pay) > 0) {
    const amount = Number(latestPaycheck.net_pay)
    const count = occurrencesPerYear(settings.paycheckFrequency)!
    plan.incomeSources.push({
      name: 'Latest take-home paycheck' + (latestPaycheck.date ? ' · ' + latestPaycheck.date : ''),
      amount, frequency: settings.paycheckFrequency, annualAmount: amount * count, assumed: true,
    })
    plan.warnings.push('No active income schedule: the plan repeats your latest net paycheck using the paycheck frequency in Settings. Add income schedules for all household earners.')
  } else {
    plan.warnings.push('Add an income schedule or a take-home paycheck to calculate your targets. Income is not assumed.')
  }
  plan.annualIncome = plan.incomeSources.reduce((sum, source) => sum + source.annualAmount, 0)
  for (const bill of bills) {
    const name = bill.payee_name || 'Unnamed bill'
    const amount = knownAmount(bill.amount, bill.amount_status) ? Number(bill.amount) : null
    if (!bill.is_recurring) {
      if (!bill.is_paid) plan.oneTimeBills.push({ id: bill.id, name, amount, dueDate: bill.due_date || null })
      continue
    }
    const key = 'bill:' + bill.id
    const count = occurrencesPerYear(bill.recurrence_type)
    // Imported category labels may be unreliable. Suggest from the bill name.
    // A card minimum stays in Needs regardless of the card's branding.
    const bucket = settings.assignments[key] || (bill.credit_card_id ? 'needs' : categorize(name))
    plan.items.push({
      key, name, bucket, annualAmount: amount !== null && count !== null ? amount * count : null,
      amount, frequency: bill.recurrence_type || 'not set', source: 'bill',
      estimated: bill.amount_status === 'estimated', assigned: !!settings.assignments[key],
    })
  }
  let linked = 0
  for (const reserve of reserves) {
    if (reserve.bill_id && bills.some(bill => bill.id === reserve.bill_id && bill.is_recurring)) {
      linked++
      continue // Funding an included bill is not a second expense.
    }
    const key = 'reserve:' + reserve.id
    const amount = knownAmount(reserve.per_period, reserve.status) ? Number(reserve.per_period) : null
    plan.items.push({
      key, name: reserve.name, bucket: settings.assignments[key] || 'savings',
      annualAmount: amount === null ? null : amount * 26, amount, frequency: 'biweekly',
      source: 'reserve', estimated: reserve.status === 'estimated', assigned: !!settings.assignments[key],
    })
  }
  if (linked) plan.warnings.push(linked + ' reserve(s) fund bills already in the plan and are not counted a second time.')
  const unknown = plan.items.filter(item => item.annualAmount === null).length
  if (unknown) plan.warnings.push(unknown + ' recurring item(s) have an unknown amount or frequency. Totals are incomplete until these are filled in.')
  return plan
}
export function summarizeRulePlan(plan: RulePlan, view: BudgetView) {
  const count = occurrencesPerYear(view)!
  const income = roundMoney(plan.annualIncome / count)
  const buckets = (['needs', 'wants', 'savings'] as const).map(key => {
    const items = plan.items.filter(item => item.bucket === key)
    const planned = roundMoney(items.reduce((sum, item) => sum + (item.annualAmount ?? 0), 0) / count)
    const target = roundMoney(plan.annualIncome / count * plan.settings.targets[key] / 100)
    return {
      key, target, planned, difference: roundMoney(target - planned),
      percentOfIncome: income > 0 ? planned / income * 100 : null,
      unknownCount: items.filter(item => item.annualAmount === null).length,
      estimatedCount: items.filter(item => item.estimated).length, items,
    }
  })
  const allocated = roundMoney(buckets.reduce((sum, bucket) => sum + bucket.planned, 0))
  return { income, buckets, allocated, unassigned: roundMoney(income - allocated),
    incomplete: plan.items.some(item => item.annualAmount === null) }
}
