import { describe, expect, it } from 'vitest'
import { buildRulePlan, DEFAULT_RULE_SETTINGS, summarizeRulePlan, validTargets, type OverviewBill, type RuleSettings } from '@/lib/utils/budget-overview'
import { BUCKETS } from '@/lib/utils/budgetRule'

const settings = (): RuleSettings => structuredClone(DEFAULT_RULE_SETTINGS)
const bill = (change: Partial<OverviewBill> = {}): OverviewBill => ({
  id: 1, payee_name: 'Rent', amount: 1000, is_recurring: 1, recurrence_type: 'monthly', is_paid: 0, ...change,
})
const make = (changes: Partial<Parameters<typeof buildRulePlan>[0]> = {}) =>
  buildRulePlan({ bills: [], schedules: [], reserves: [], latestPaycheck: { net_pay: 2000 }, settings: settings(), ...changes })

describe('live 50/30/20 overview', () => {
  it('uses the standard 50 needs / 30 wants / 20 savings split everywhere', () => {
    expect(BUCKETS.map(b => [b.key, b.percent])).toEqual([['needs', 50], ['wants', 30], ['savings', 20]])
    const p = make()
    expect(summarizeRulePlan(p, 'biweekly').buckets.map(b => b.target)).toEqual([1000, 600, 400])
  })
  it('distinguishes 26 biweekly periods from 24 twice-monthly periods', () => {
    const p = make()
    expect(summarizeRulePlan(p, 'weekly').income).toBe(1000)
    expect(summarizeRulePlan(p, 'biweekly').income).toBe(2000)
    expect(summarizeRulePlan(p, 'semimonthly').income).toBe(2166.67)
    expect(summarizeRulePlan(p, 'monthly').income).toBe(4333.33)
    expect(summarizeRulePlan(p, 'yearly').income).toBe(52000)
  })
  it('annualizes each bill using its own recurrence rather than multiplying the selected view', () => {
    const p = make({ bills: [
      bill(), bill({ id: 2, amount: 10, recurrence_type: 'weekly' }),
      bill({ id: 3, amount: 20, recurrence_type: 'biweekly' }),
      bill({ id: 4, amount: 30, recurrence_type: 'semimonthly' }),
      bill({ id: 5, amount: 60, recurrence_type: 'quarterly' }),
      bill({ id: 6, amount: 100, recurrence_type: 'semiannual' }),
      bill({ id: 7, amount: 120, recurrence_type: 'yearly' }),
    ] })
    expect(summarizeRulePlan(p, 'yearly').allocated).toBe(14320)
    expect(summarizeRulePlan(p, 'monthly').allocated).toBe(1193.33)
  })
  it('prefers active household income schedules and does not also add the paycheck', () => {
    const p = make({ schedules: [
      { id: 1, name: 'Weekly', net_amount: 500, frequency: 'weekly', is_active: 1 },
      { id: 2, name: 'Spouse', net_amount: 1000, frequency: 'semimonthly', is_active: 1 },
      { id: 3, name: 'Inactive', net_amount: 100000, frequency: 'monthly', is_active: 0 },
    ] })
    expect(p.annualIncome).toBe(50000)
    expect(p.incomeSources).toHaveLength(2)
    expect(p.incomeSources.every(source => !source.assumed)).toBe(true)
  })
  it('does not silently fall back when an active income schedule is invalid', () => {
    const p = make({ schedules: [{ id: 1, name: 'Review me', frequency: 'invalid', net_amount: 500, is_active: 1 }] })
    expect(p.annualIncome).toBe(0)
    expect(p.warnings.join(' ')).toContain('Review me')
  })
  it('flags missing amounts and frequencies instead of treating them as confirmed zero', () => {
    const p = make({ bills: [
      bill({ amount: null }), bill({ id: 2, amount: 0, amount_status: 'missing' }),
      bill({ id: 3, amount: 20, recurrence_type: '' }), bill({ id: 4, amount: 0 }),
    ] })
    const s = summarizeRulePlan(p, 'monthly')
    expect(s.incomplete).toBe(true)
    expect(s.buckets[0].unknownCount).toBe(3)
    expect(p.items[3].annualAmount).toBe(0)
  })
  it('keeps negative cash gaps visible without automatically assigning the remainder to savings', () => {
    const s = summarizeRulePlan(make({ bills: [bill({ amount: 5000 })] }), 'monthly')
    expect(s.unassigned).toBe(-666.67)
    expect(s.buckets.find(b => b.key === 'savings')!.planned).toBe(0)
  })
  it('counts recurring bills even after payment and keeps unpaid one-time bills separate', () => {
    const p = make({ bills: [
      bill({ is_paid: 1 }), bill({ id: 2, is_recurring: 0, amount: 125 }),
      bill({ id: 3, is_recurring: 0, is_paid: 1, amount: 80 }),
    ] })
    expect(summarizeRulePlan(p, 'monthly').allocated).toBe(1000)
    expect(p.oneTimeBills).toHaveLength(1)
    expect(p.oneTimeBills[0].amount).toBe(125)
  })
  it('uses reserves as contributions, not their accumulated balances, and avoids linked-bill double counting', () => {
    const p = make({ bills: [bill()], reserves: [
      { id: 1, name: 'Emergency fund', per_period: 100, status: 'confirmed' },
      { id: 2, name: 'Rent reserve', per_period: 500, status: 'confirmed', bill_id: 1 },
    ] })
    expect(summarizeRulePlan(p, 'biweekly').buckets.find(b => b.key === 'savings')!.planned).toBe(100)
    expect(p.items).toHaveLength(2)
    expect(p.warnings.join(' ')).toContain('not counted a second time')
  })
  it('keeps card minimums in Needs and lets saved user assignments override suggestions', () => {
    const prefs = settings()
    prefs.assignments['bill:2'] = 'wants'
    const p = make({ settings: prefs, bills: [
      bill({ payee_name: 'Amazon card', credit_card_id: 8 }),
      bill({ id: 2, payee_name: 'Internet' }),
      bill({ id: 3, payee_name: 'Netflix' }),
    ] })
    expect(p.items.map(item => item.bucket)).toEqual(['needs', 'wants', 'wants'])
    expect(p.items[1].assigned).toBe(true)
  })
  it('does not invent income or percentages for an empty household', () => {
    const p = make({ latestPaycheck: null })
    const s = summarizeRulePlan(p, 'monthly')
    expect(s.income).toBe(0)
    expect(s.buckets.every(b => b.percentOfIncome === null && b.target === 0)).toBe(true)
  })
  it('accepts customized targets only if all three valid percentages sum to 100', () => {
    expect(validTargets({ needs: 60, wants: 20, savings: 20 })).toBe(true)
    for (const value of [null, [], {}, { needs: 50, wants: 50, savings: 20 }, { needs: -1, wants: 81, savings: 20 }, { needs: 50, wants: 30, savings: NaN }]) expect(validTargets(value)).toBe(false)
  })
})
