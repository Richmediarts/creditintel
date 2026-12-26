import { validateBillDates, BillDateError, validBillDate } from '@/lib/utils/bill-dates'
import { matchUnlinkedCreditCard } from '@/lib/utils/credit-card-identity'
import { cardDate, decorateCardDates, todayEastern, type CardDateFields } from '@/lib/utils/card-due-dates'
import { recordCardPayment } from '@/lib/credit-card-dates'
import { matchBillCard, DuplicateCardBillError } from '@/lib/utils/card-bill-links'
import { getDb } from '@/lib/db'
import { nextDueDate } from '@/lib/utils/recurrence'

export interface BudgetPaycheck {
  id: number
  pay_date?: string
  pay_period_begin?: string
  pay_period_end?: string
  check_date?: string
  check_number?: string
  employee_name?: string
  employee_id?: string
  company?: string
  hours_worked?: number
  gross_pay?: number
  pre_tax_deductions?: number
  employee_taxes?: number
  post_tax_deductions?: number
  net_pay?: number
  salary?: number
  salary_hours?: number
  salary_rate?: number
  biometric_credit?: number
  biometric_credit_hours?: number
  biometric_credit_rate?: number
  floating_holiday?: number
  floating_holiday_hours?: number
  floating_holiday_rate?: number
  holiday_pay?: number
  holiday_pay_hours?: number
  holiday_pay_rate?: number
  vacation_pay?: number
  vacation_hours?: number
  vacation_rate?: number
  group_term_life?: number
  group_term_life_hours?: number
  group_term_life_rate?: number
  spousal_biometric?: number
  spousal_biometric_hours?: number
  spousal_biometric_rate?: number
  other_earnings?: number
  other_earnings_hours?: number
  other_earnings_rate?: number
  oasdi?: number
  medicare?: number
  federal_tax?: number
  state_tax?: number
  state_name?: string
  social_security?: number
  retirement_401k?: number
  add_insurance?: number
  dental_plan?: number
  eye_plan?: number
  health_care_fsa?: number
  health_insurance?: number
  optional_life?: number
  hsa?: number
  loan_repayment?: number
  dependent_life?: number
  stock_purchase?: number
  spousal_life?: number
  employer_match?: number
  employer_hsa?: number
  federal_filing_status?: string
  state_filing_status?: string
  federal_allowances?: number
  dependent_amount?: number
  additional_withholding?: number
  bank_name?: string
  account_number?: string
  deposit_amount?: number
  bank2_name?: string
  account2_number?: string
  deposit2_amount?: number
  notes?: string
  raw_text?: string
  gross_pay_ytd?: number
  pre_tax_deductions_ytd?: number
  employee_taxes_ytd?: number
  post_tax_deductions_ytd?: number
  net_pay_ytd?: number
  hours_worked_ytd?: number
  retirement_401k_ytd?: number
  health_insurance_ytd?: number
  dental_plan_ytd?: number
  eye_plan_ytd?: number
  health_care_fsa_ytd?: number
  optional_life_ytd?: number
  add_insurance_ytd?: number
  federal_tax_ytd?: number
  state_tax_ytd?: number
  oasdi_ytd?: number
  medicare_ytd?: number
  employer_match_ytd?: number
  hsa_ytd?: number
  loan_repayment_ytd?: number
  dependent_life_ytd?: number
  stock_purchase_ytd?: number
  spousal_life_ytd?: number
  biometric_credit_ytd?: number
  spousal_biometric_ytd?: number
  group_term_life_ytd?: number
  floating_holiday_ytd?: number
  holiday_pay_ytd?: number
  vacation_pay_ytd?: number
  salary_ytd?: number
}

const PAYCHECK_COLUMNS = [
  'pay_date', 'pay_period_begin', 'pay_period_end', 'check_date', 'check_number',
  'employee_name', 'employee_id', 'company', 'hours_worked', 'gross_pay',
  'pre_tax_deductions', 'employee_taxes', 'post_tax_deductions', 'net_pay',
  'salary', 'salary_hours', 'salary_rate', 'biometric_credit', 'biometric_credit_hours', 'biometric_credit_rate',
  'floating_holiday', 'floating_holiday_hours', 'floating_holiday_rate', 'holiday_pay', 'holiday_pay_hours', 'holiday_pay_rate',
  'vacation_pay', 'vacation_hours', 'vacation_rate', 'group_term_life', 'group_term_life_hours', 'group_term_life_rate',
  'spousal_biometric', 'spousal_biometric_hours', 'spousal_biometric_rate', 'other_earnings', 'other_earnings_hours', 'other_earnings_rate',
  'oasdi', 'medicare',
  'federal_tax', 'state_tax', 'state_name', 'social_security', 'retirement_401k',
  'add_insurance', 'dental_plan', 'eye_plan', 'health_care_fsa', 'health_insurance',
  'optional_life', 'hsa', 'loan_repayment', 'dependent_life', 'stock_purchase',
  'spousal_life', 'employer_match', 'employer_hsa', 'federal_filing_status', 'state_filing_status',
  'federal_allowances', 'dependent_amount', 'additional_withholding',
  'bank_name', 'account_number', 'deposit_amount', 'bank2_name', 'account2_number',
  'deposit2_amount', 'notes',
  'gross_pay_ytd', 'pre_tax_deductions_ytd', 'employee_taxes_ytd', 'post_tax_deductions_ytd',
  'net_pay_ytd', 'hours_worked_ytd', 'retirement_401k_ytd', 'health_insurance_ytd',
  'dental_plan_ytd', 'eye_plan_ytd', 'health_care_fsa_ytd', 'optional_life_ytd',
  'add_insurance_ytd', 'federal_tax_ytd', 'state_tax_ytd', 'oasdi_ytd', 'medicare_ytd',
  'employer_match_ytd', 'hsa_ytd', 'loan_repayment_ytd', 'dependent_life_ytd',
  'stock_purchase_ytd', 'spousal_life_ytd', 'biometric_credit_ytd', 'spousal_biometric_ytd',
  'group_term_life_ytd', 'floating_holiday_ytd', 'holiday_pay_ytd', 'vacation_pay_ytd',
  'salary_ytd', 'raw_text',
] as const

export interface BudgetStats {
  total_bank: number
  total_loans: number
  total_credit: number
  total_income: number
  total_income_accounts: number
  last_paycheck_net: number
  total_expenses: number
  total_expenses_paid: number
  bills_before_next_pay: Array<{ id: number; payee_name?: string; amount: number; due_date: string }>
  bills_before_next_pay_total: number
  next_paycheck_date: string | null
  remaining: number
  upcoming_bills: Array<{ id: number; payee_name?: string; amount: number; due_date: string; is_paid: number }>
  last_paycheck: (BudgetPaycheck & { id: number }) | null
  last_paycheck_date: string | null
  current_period_income: (BudgetPaycheck & { id: number }) | null
  biweekly_income: number
  biweekly_expenses: number
  biweekly_remaining: number
  monthly_income: number
  monthly_expenses: number
  monthly_expenses_paid: number
  monthly_expenses_due: number
  monthly_remaining: number
}

export interface BudgetPayee {
  id: number
  user_id: number
  name: string
  category?: string
  account_number?: string
  notes?: string
  website?: string
  default_category_id?: number
}

export interface BudgetBankAccount {
  id: number
  user_id: number
  name: string
  account_type: string
  institution?: string
  account_number_last4?: string
  current_balance: number
  website?: string
  is_active: number
  is_income_account: number
  interest_rate: number | null
  loan_kind?: 'auto' | 'settlement' | 'mortgage' | 'other'
  liens?: { name: string; amount: number }[]
  principal_interest_payment?: number | null
  due_date?: string | null
  monthly_payment?: number | null
  plaid_account_id?: string
  plaid_item_id?: number
  last_synced_at?: string | null
}

export interface BudgetCreditCard extends CardDateFields {
  id: number
  user_id: number
  name: string
  last_four?: string
  institution?: string
  credit_limit: number
  current_balance: number
  interest_rate: number | null
  due_date?: string | null
  website?: string
  is_active: number
  plaid_account_id?: string
  plaid_item_id?: number
  due_date_source?: string
  manual_due_date?: string | null
  last_payment_date?: string | null
  awaiting_lender?: boolean

}

export interface BudgetBill {
  id: number
  user_id: number
  payee_id?: number
  payee_name?: string
  amount: number
  due_date: string
  is_paid: number
  paid_date?: string
  is_recurring: number
  recurrence_type?: string
  notes?: string
  category_id?: number
  account?: string
  credit_card_id?: number
  url?: string
  // Household / pay-period planning fields
  planned_payment_date?: string | null
  owner?: string
  responsible_user_id?: number | null
  share_percent?: number
  amount_status?: string
  due_date_status?: string
  payment_account_id?: number | null
  /** How much of the amount has actually been paid (partial payments). */
  paid_amount?: number
}

export interface BudgetCategory {
  id: number
  user_id: number
  name: string
  monthly_limit: number
  color: string
  parent_id?: number
  actual_spent: number
}

export interface BudgetTransaction {
  id: number
  user_id: number
  account_id: number
  date: string
  description: string
  amount: number
  balance: number
  created_at: string
}

export interface BudgetModifiedIncome {
  id: number
  user_id: number
  amount: number
  entry_date: string
  period_type: string
  notes: string
  created_at: string
}

function ensureSchemaOnce(): void {
  // Schema is managed by Postgres (see db.ts ensureSchema)
}

// Paychecks
const PAYCHECK_DATE_FIELDS = new Set<string>(['pay_date', 'pay_period_begin', 'pay_period_end', 'check_date'])

function toDateString(v: unknown): string | undefined {
  if (v === null || v === undefined) return undefined
  if (v instanceof Date) return v.toISOString().split('T')[0]
  const s = String(v)
  const m = s.match(/^\d{4}-\d{2}-\d{2}/)
  return m ? m[0] : s
}

function addDaysToDateStr(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().split('T')[0]
}

function normalizePaycheckDates(row: Record<string, unknown>): Record<string, unknown> {
  for (const f of PAYCHECK_DATE_FIELDS) {
    if (row[f] !== undefined && row[f] !== null) {
      row[f] = toDateString(row[f])
    }
  }
  return row
}

// @vercel/postgres returns Postgres DATE columns as full ISO strings
// ("2026-08-07T04:00:00.000Z"), so strip every bill date down to YYYY-MM-DD.
function normalizeBillDates(row: Record<string, unknown>): Record<string, unknown> {
  for (const f of ['due_date', 'paid_date', 'planned_payment_date']) {
    if (row[f] !== undefined && row[f] !== null) {
      row[f] = toDateString(row[f])
    }
  }
  return row
}

export async function getPaychecks(userId: number): Promise<(BudgetPaycheck & { id: number })[]> {
  const db = getDb()
  const rows = (await db.prepare('SELECT * FROM budget_paychecks WHERE user_id = ? ORDER BY check_date DESC, pay_date DESC').all(userId)) as (BudgetPaycheck & { id: number })[]
  return rows.map((r) => normalizePaycheckDates(r as unknown as Record<string, unknown>) as unknown as BudgetPaycheck & { id: number })
}

export async function getPaycheck(userId: number, id: number): Promise<(BudgetPaycheck & { id: number }) | null> {
  const db = getDb()
  const row = ((await db.prepare('SELECT * FROM budget_paychecks WHERE user_id = ? AND id = ?').get(userId, id)) as (BudgetPaycheck & { id: number }) | undefined) ?? null
  return row ? (normalizePaycheckDates(row as unknown as Record<string, unknown>) as unknown as BudgetPaycheck & { id: number }) : null
}

const NUMERIC_COLUMNS = new Set<string>([
  'hours_worked', 'gross_pay', 'pre_tax_deductions', 'employee_taxes', 'post_tax_deductions',
  'net_pay', 'salary', 'salary_hours', 'salary_rate', 'biometric_credit', 'biometric_credit_hours', 'biometric_credit_rate',
  'floating_holiday', 'floating_holiday_hours', 'floating_holiday_rate', 'holiday_pay', 'holiday_pay_hours', 'holiday_pay_rate',
  'vacation_pay', 'vacation_hours', 'vacation_rate', 'group_term_life', 'group_term_life_hours', 'group_term_life_rate',
  'spousal_biometric', 'spousal_biometric_hours', 'spousal_biometric_rate', 'other_earnings', 'other_earnings_hours', 'other_earnings_rate',
  'oasdi', 'medicare', 'federal_tax',
  'state_tax', 'social_security', 'retirement_401k', 'add_insurance', 'dental_plan', 'eye_plan',
  'health_care_fsa', 'health_insurance', 'optional_life', 'hsa', 'loan_repayment', 'dependent_life',
  'stock_purchase', 'spousal_life', 'employer_match', 'employer_hsa', 'deposit_amount', 'deposit2_amount',
  'federal_allowances', 'dependent_amount', 'additional_withholding',
  'gross_pay_ytd', 'pre_tax_deductions_ytd', 'employee_taxes_ytd', 'post_tax_deductions_ytd',
  'net_pay_ytd', 'hours_worked_ytd', 'retirement_401k_ytd', 'health_insurance_ytd',
  'dental_plan_ytd', 'eye_plan_ytd', 'health_care_fsa_ytd', 'optional_life_ytd',
  'add_insurance_ytd', 'federal_tax_ytd', 'state_tax_ytd', 'oasdi_ytd', 'medicare_ytd',
  'employer_match_ytd', 'hsa_ytd', 'loan_repayment_ytd', 'dependent_life_ytd',
  'stock_purchase_ytd', 'spousal_life_ytd', 'biometric_credit_ytd', 'spousal_biometric_ytd',
  'group_term_life_ytd', 'floating_holiday_ytd', 'holiday_pay_ytd', 'vacation_pay_ytd',
  'salary_ytd',
])

const DATE_COLUMNS = new Set<string>(['pay_date', 'pay_period_begin', 'pay_period_end', 'check_date'])

function normalizePaycheckValue(c: string, v: unknown): string | number | null {
  if (v === undefined || v === null || v === '') {
    if (DATE_COLUMNS.has(c)) return null
    return NUMERIC_COLUMNS.has(c) ? 0 : ''
  }
  return NUMERIC_COLUMNS.has(c) ? Number(v) : String(v)
}

export async function addPaycheck(userId: number, data: Partial<BudgetPaycheck>): Promise<number> {
  const db = getDb()
  const cols = [...PAYCHECK_COLUMNS]
  const values = cols.map((c) => normalizePaycheckValue(c, (data as Record<string, unknown>)[c]))
  const placeholders = cols.map(() => '?').join(', ')
  const result = await db.prepare(
    `INSERT INTO budget_paychecks (user_id, ${cols.join(', ')}) VALUES (?, ${placeholders}) RETURNING id`
  ).run(userId, ...values)
  return Number(result.lastInsertRowid)
}

export async function updatePaycheck(userId: number, id: number, data: Partial<BudgetPaycheck>): Promise<void> {
  const db = getDb()
  const setClauses: string[] = []
  const values: unknown[] = []
  for (const c of PAYCHECK_COLUMNS) {
    if ((data as Record<string, unknown>)[c] !== undefined) {
      setClauses.push(`${c} = ?`)
      values.push(normalizePaycheckValue(c, (data as Record<string, unknown>)[c]))
    }
  }
  if (setClauses.length === 0) return
  values.push(id, userId)
  await db.prepare(`UPDATE budget_paychecks SET ${setClauses.join(', ')} WHERE id = ? AND user_id = ?`).run(...values)
}

export async function deletePaycheck(userId: number, id: number): Promise<void> {
  const db = getDb()
  await db.prepare('DELETE FROM budget_paychecks WHERE user_id = ? AND id = ?').run(userId, id)
}

export async function getNextPaycheckDate(userId: number): Promise<string | null> {
  const paychecks = await getPaychecks(userId)
  if (paychecks.length === 0) return null
  const latest = paychecks[0]
  if (!latest.check_date && !latest.pay_date) return null
  const lastDate = new Date(latest.check_date || latest.pay_date || '')
  if (isNaN(lastDate.getTime())) return null
  const next = new Date(lastDate.getTime() + 14 * 86400000)
  const now = new Date()
  while (next < now) {
    next.setTime(next.getTime() + 14 * 86400000)
  }
  return next.toISOString().split('T')[0]
}

export async function getBudgetStats(userId: number): Promise<BudgetStats> {
  const db = getDb()

  const totalBank = (await db.prepare('SELECT COALESCE(SUM(current_balance), 0) as t FROM budget_bank_accounts WHERE user_id = ? AND is_active = 1 AND account_type != ?').get(userId, 'loan') as { t: number }).t
  const totalLoans = (await db.prepare("SELECT COALESCE(SUM(COALESCE(current_balance, 0) + COALESCE((SELECT SUM((lien->>'amount')::numeric) FROM jsonb_array_elements(liens) lien), 0)), 0) as t FROM budget_bank_accounts WHERE user_id = ? AND is_active = 1 AND account_type = 'loan'").get(userId) as { t: number }).t
  const totalCredit = (await db.prepare('SELECT COALESCE(SUM(current_balance), 0) as t FROM budget_credit_cards WHERE user_id = ? AND is_active = 1').get(userId) as { t: number }).t

  const totalIncomeAccounts = (await db.prepare('SELECT COALESCE(SUM(current_balance), 0) as t FROM budget_bank_accounts WHERE user_id = ? AND is_active = 1 AND is_income_account = 1').get(userId) as { t: number }).t

  const lastPaycheckRow = (await db.prepare(
    'SELECT * FROM budget_paychecks WHERE user_id = ? ORDER BY check_date DESC, pay_date DESC LIMIT 1'
  ).get(userId)) as (BudgetPaycheck & { id: number }) | undefined
  if (lastPaycheckRow) normalizePaycheckDates(lastPaycheckRow as unknown as Record<string, unknown>)
  const lastPaycheckNet = lastPaycheckRow?.net_pay || 0
  const lastPaycheckDate = lastPaycheckRow?.check_date || lastPaycheckRow?.pay_date || null

  const nextPaycheck = await getNextPaycheckDate(userId)

  let totalExpensesPaid = 0
  if (nextPaycheck && lastPaycheckDate) {
    totalExpensesPaid = (await db.prepare(
      'SELECT COALESCE(SUM(amount), 0) as t FROM budget_bills WHERE user_id = ? AND is_paid = 1 AND paid_date >= ? AND paid_date <= ?'
    ).get(userId, lastPaycheckDate, nextPaycheck) as { t: number }).t
  } else {
    totalExpensesPaid = (await db.prepare(
      'SELECT COALESCE(SUM(amount), 0) as t FROM budget_bills WHERE user_id = ? AND is_paid = 1'
    ).get(userId) as { t: number }).t
  }

  let billsBeforeNextPay: BudgetStats['bills_before_next_pay'] = []
  let billsBeforeNextPayTotal = 0
  if (nextPaycheck) {
    billsBeforeNextPay = ((await db.prepare(`
      SELECT b.id, COALESCE(b.payee_name, p.name) as payee_name, b.amount, b.due_date
      FROM budget_bills b
      LEFT JOIN budget_payees p ON b.payee_id = p.id
      WHERE b.user_id = ? AND b.is_paid = 0 AND b.due_date <= ?
      ORDER BY b.due_date ASC
    `).all(userId, nextPaycheck)) as BudgetStats['bills_before_next_pay']).map((b) => ({
      ...b,
      due_date: toDateString(b.due_date) || b.due_date,
    }))
    billsBeforeNextPayTotal = billsBeforeNextPay.reduce((s, b) => s + (Number(b.amount) || 0), 0)
  }

  const upcomingBills = ((await db.prepare(`
    SELECT b.id, COALESCE(b.payee_name, p.name) as payee_name, b.amount, b.due_date, b.is_paid
    FROM budget_bills b
    LEFT JOIN budget_payees p ON b.payee_id = p.id
    WHERE b.user_id = ? AND b.is_paid = 0
    ORDER BY b.due_date ASC LIMIT 5
  `).all(userId)) as BudgetStats['upcoming_bills']).map((b) => ({
    ...b,
    due_date: toDateString(b.due_date) || b.due_date,
  }))

  const totalExpenses = totalExpensesPaid + billsBeforeNextPayTotal

  const biweeklyIncome = lastPaycheckNet

  // Biweekly period = last paycheck date through next paycheck date
  let biweeklyExpenses = 0
  const biweeklyEnd = nextPaycheck || (lastPaycheckDate ? addDaysToDateStr(lastPaycheckDate, 14) : null)
  if (lastPaycheckDate && biweeklyEnd) {
    biweeklyExpenses = (await db.prepare(
      'SELECT COALESCE(SUM(amount), 0) as t FROM budget_bills WHERE user_id = ? AND due_date >= ? AND due_date <= ?'
    ).get(userId, lastPaycheckDate, biweeklyEnd) as { t: number }).t
  }
  const biweeklyRemaining = biweeklyIncome - biweeklyExpenses

  const monthlyIncome = lastPaycheckNet ? lastPaycheckNet * 26 / 12 : 0

  // Monthly period = last paycheck date through 30 days later
  let monthlyExpenses = 0
  const monthlyEnd = lastPaycheckDate ? addDaysToDateStr(lastPaycheckDate, 30) : null
  if (lastPaycheckDate && monthlyEnd) {
    monthlyExpenses = (await db.prepare(
      'SELECT COALESCE(SUM(amount), 0) as t FROM budget_bills WHERE user_id = ? AND due_date >= ? AND due_date <= ?'
    ).get(userId, lastPaycheckDate, monthlyEnd) as { t: number }).t
  }
  const monthlyRemaining = monthlyIncome - monthlyExpenses

  // Monthly expenses paid/due (30-day window)
  const thirtyDaysAgo = new Date()
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)
  const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().split('T')[0]
  const todayStr = new Date().toISOString().split('T')[0]
  const thirtyDaysFromNow = new Date()
  thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30)
  const thirtyDaysFromNowStr = thirtyDaysFromNow.toISOString().split('T')[0]

  const monthlyExpensesPaid = (await db.prepare(
    'SELECT COALESCE(SUM(amount), 0) as t FROM budget_bills WHERE user_id = ? AND is_paid = 1 AND paid_date >= ? AND paid_date <= ?'
  ).get(userId, thirtyDaysAgoStr, todayStr) as { t: number }).t

  const monthlyExpensesDue = (await db.prepare(
    'SELECT COALESCE(SUM(amount), 0) as t FROM budget_bills WHERE user_id = ? AND is_paid = 0 AND due_date >= ? AND due_date <= ?'
  ).get(userId, todayStr, thirtyDaysFromNowStr) as { t: number }).t

  // Current period income = last paycheck object
  const currentPeriodIncome = lastPaycheckRow || null

  // Total income = income accounts + last paycheck net
  const totalIncome = totalIncomeAccounts + lastPaycheckNet
  const remaining = totalIncome - totalExpenses

  return {
    total_bank: totalBank,
    total_loans: totalLoans,
    total_credit: totalCredit,
    total_income: totalIncome,
    total_income_accounts: totalIncomeAccounts,
    last_paycheck_net: lastPaycheckNet,
    total_expenses: totalExpenses,
    total_expenses_paid: totalExpensesPaid,
    bills_before_next_pay: billsBeforeNextPay,
    bills_before_next_pay_total: billsBeforeNextPayTotal,
    next_paycheck_date: nextPaycheck,
    remaining: remaining,
    upcoming_bills: upcomingBills,
    last_paycheck: lastPaycheckRow || null,
    last_paycheck_date: lastPaycheckDate,
    current_period_income: currentPeriodIncome,
    biweekly_income: biweeklyIncome,
    biweekly_expenses: biweeklyExpenses,
    biweekly_remaining: biweeklyRemaining,
    monthly_income: monthlyIncome,
    monthly_expenses: monthlyExpenses,
    monthly_expenses_paid: monthlyExpensesPaid,
    monthly_expenses_due: monthlyExpensesDue,
    monthly_remaining: monthlyRemaining,
  }
}

// Payees
export async function getPayees(userId: number): Promise<BudgetPayee[]> {
  const db = getDb()
  return (await db.prepare('SELECT * FROM budget_payees WHERE user_id = ? ORDER BY name').all(userId)) as BudgetPayee[]
}

export async function getPayee(userId: number, id: number): Promise<BudgetPayee | null> {
  const db = getDb()
  return ((await db.prepare('SELECT * FROM budget_payees WHERE user_id = ? AND id = ?').get(userId, id)) as BudgetPayee | undefined) ?? null
}

export async function addPayee(userId: number, data: Partial<BudgetPayee>): Promise<number> {
  const db = getDb()
  const result = await db.prepare(
    'INSERT INTO budget_payees (user_id, name, category, account_number, notes, website, default_category_id) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id'
  ).run(userId, data.name || '', data.category || '', data.account_number || '', data.notes || '', data.website || '', data.default_category_id || null)
  return Number(result.lastInsertRowid)
}

export async function updatePayee(userId: number, id: number, data: Partial<BudgetPayee>): Promise<void> {
  const db = getDb()
  await db.prepare(
    'UPDATE budget_payees SET name = ?, category = ?, account_number = ?, notes = ?, website = ?, default_category_id = ? WHERE user_id = ? AND id = ?'
  ).run(data.name || '', data.category || '', data.account_number || '', data.notes || '', data.website || '', data.default_category_id || null, userId, id)
}

export async function deletePayee(userId: number, id: number): Promise<void> {
  const db = getDb()
  await db.prepare('DELETE FROM budget_payees WHERE user_id = ? AND id = ?').run(userId, id)
}

export async function getPayeeByName(userId: number, name: string): Promise<BudgetPayee | null> {
  const db = getDb()
  return ((await db.prepare('SELECT * FROM budget_payees WHERE user_id = ? AND name = ?').get(userId, name)) as BudgetPayee | undefined) ?? null
}

// Bank Accounts
export async function getBankAccounts(userId: number): Promise<BudgetBankAccount[]> {
  const db = getDb()
  return (await db.prepare('SELECT a.*, a.last_synced_at AT TIME ZONE \'UTC\' AS last_synced_at FROM budget_bank_accounts a WHERE user_id = ? ORDER BY name').all(userId)) as BudgetBankAccount[]
}

export async function getBankAccount(userId: number, id: number): Promise<BudgetBankAccount | null> {
  const db = getDb()
  return ((await db.prepare('SELECT * FROM budget_bank_accounts WHERE user_id = ? AND id = ?').get(userId, id)) as BudgetBankAccount | undefined) ?? null
}

export async function getBankAccountByPlaidAccountId(userId: number, plaidAccountId: string): Promise<BudgetBankAccount | null> {
  const db = getDb()
  return ((await db.prepare('SELECT * FROM budget_bank_accounts WHERE user_id = ? AND plaid_account_id = ?').get(userId, plaidAccountId)) as BudgetBankAccount | undefined) ?? null
}

export async function getBankAccountByLastFour(userId: number, lastFour: string): Promise<BudgetBankAccount | null> {
  const db = getDb()
  return ((await db.prepare('SELECT * FROM budget_bank_accounts WHERE user_id = ? AND account_number_last4 = ? AND plaid_account_id IS NULL').get(userId, lastFour)) as BudgetBankAccount | null) ?? null
}

export async function mergeBankAccountPlaid(userId: number, accountId: number, data: { plaid_account_id: string; plaid_item_id: number; name?: string; current_balance?: number }): Promise<void> {
  const db = getDb()
  const existing = ((await db.prepare('SELECT * FROM budget_bank_accounts WHERE user_id = ? AND id = ?').get(userId, accountId)) as BudgetBankAccount | undefined)
  if (!existing) return

  await db.prepare(
    'UPDATE budget_bank_accounts SET plaid_account_id = ?, plaid_item_id = ?, current_balance = ?, name = ? WHERE user_id = ? AND id = ?'
  ).run(
    data.plaid_account_id,
    data.plaid_item_id,
    data.current_balance ?? existing.current_balance ?? 0,
    data.name || existing.name || '',
    userId,
    accountId
  )
}

export async function addBankAccount(userId: number, data: Partial<BudgetBankAccount>): Promise<number> {
  const db = getDb()
  const result = await db.prepare(
    'INSERT INTO budget_bank_accounts (user_id, name, account_type, institution, account_number_last4, current_balance, website, is_active, is_income_account, interest_rate, plaid_account_id, plaid_item_id, loan_kind, due_date, monthly_payment, liens, principal_interest_payment) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id'
  ).run(
    userId,
    data.name || '',
    data.account_type || 'checking',
    data.institution || '',
    data.account_number_last4 || '',
    data.current_balance || 0,
    data.website || '',
    data.is_active !== undefined ? data.is_active : 1,
    data.is_income_account || 0,
    data.interest_rate === undefined ? (data.account_type === 'loan' ? null : 0) : data.interest_rate,
    data.plaid_account_id || null,
    data.plaid_item_id || null,
    data.loan_kind || 'other',
    data.due_date ?? null,
    data.monthly_payment ?? null,
    JSON.stringify(data.liens ?? []),
    data.principal_interest_payment ?? null
  )
  return Number(result.lastInsertRowid)
}

export async function updateBankAccount(userId: number, id: number, data: Partial<BudgetBankAccount>): Promise<void> {
  // Update only supplied fields so Plaid refreshes preserve manually entered liability terms.
  const columns = ['name', 'account_type', 'institution', 'account_number_last4', 'current_balance',
    'website', 'is_active', 'is_income_account', 'interest_rate', 'plaid_account_id', 'plaid_item_id',
    'loan_kind', 'due_date', 'monthly_payment', 'liens', 'principal_interest_payment'] as const
  const selected = columns.filter(column => data[column] !== undefined)
  if (!selected.length) return
  await getDb().prepare(
    `UPDATE budget_bank_accounts SET ${selected.map(column => column + ' = ?').join(', ')} WHERE user_id = ? AND id = ?`
  ).run(...selected.map(column => column === 'liens' ? JSON.stringify(data.liens) : data[column]), userId, id)
}

export async function deleteBankAccount(userId: number, id: number): Promise<void> {
  const db = getDb()
  await db.prepare('DELETE FROM budget_bank_accounts WHERE user_id = ? AND id = ?').run(userId, id)
}

export async function updateBankAccountBalance(userId: number, id: number, balance: number): Promise<void> {
  const db = getDb()
  await db.prepare('UPDATE budget_bank_accounts SET current_balance = ? WHERE user_id = ? AND id = ?').run(balance, userId, id)
}

export async function clearBankAccountPlaid(userId: number, id: number): Promise<void> {
  const db = getDb()
  await db.prepare('UPDATE budget_bank_accounts SET plaid_account_id = NULL, plaid_item_id = NULL, current_balance = 0 WHERE user_id = ? AND id = ?').run(userId, id)
  await db.prepare('DELETE FROM budget_transactions WHERE user_id = ? AND account_id = ?').run(userId, id)
}

// Credit Cards

const CARD_DATE_SELECT = `
  (SELECT b.due_date FROM budget_bills b WHERE b.user_id=c.user_id AND b.credit_card_id=c.id AND b.is_recurring=1 ORDER BY b.id LIMIT 1) AS household_due_date,
  (SELECT b.paid_date FROM budget_bills b WHERE b.user_id=c.user_id AND b.credit_card_id=c.id AND b.is_recurring=1 ORDER BY b.id LIMIT 1) AS household_paid_date
`
export async function getCreditCards(userId: number): Promise<BudgetCreditCard[]> {
  const db = getDb()
  const rows = await db.prepare(`
    SELECT c.*, ${CARD_DATE_SELECT},
      COALESCE((SELECT jsonb_agg(h.original_bill ORDER BY h.id) FROM budget_card_bill_history h WHERE h.user_id=c.user_id AND h.credit_card_id=c.id), '[]'::jsonb) AS bill_history,
      (SELECT b.id FROM budget_bills b WHERE b.user_id=c.user_id AND b.credit_card_id=c.id ORDER BY b.is_recurring DESC,b.id LIMIT 1) AS household_bill_id
    FROM budget_credit_cards c WHERE c.user_id=? ORDER BY c.name
  `).all(userId) as BudgetCreditCard[]
  return rows.map(decorateCardDates)
}

export async function getCreditCard(userId: number, id: number): Promise<BudgetCreditCard | null> {
  const row = await getDb().prepare(`SELECT c.*, ${CARD_DATE_SELECT} FROM budget_credit_cards c WHERE c.user_id=? AND c.id=?`).get(userId,id) as BudgetCreditCard | undefined
  return row ? decorateCardDates(row) : null
}

export async function getCreditCardByPlaidAccountId(userId: number, plaidAccountId: string): Promise<BudgetCreditCard | null> {
  const db = getDb()
  return ((await db.prepare('SELECT * FROM budget_credit_cards WHERE user_id = ? AND plaid_account_id = ?').get(userId, plaidAccountId)) as BudgetCreditCard | undefined) ?? null
}

export async function getCreditCardByLastFour(userId: number, lastFour: string, institution: string): Promise<BudgetCreditCard | null> {
  const cards = await getDb().prepare('SELECT * FROM budget_credit_cards WHERE user_id=? AND last_four=? AND plaid_account_id IS NULL AND plaid_item_id IS NULL').all(userId,lastFour) as BudgetCreditCard[]
  return matchUnlinkedCreditCard(cards,lastFour,institution)
}

export async function mergeCreditCardPlaid(userId: number, cardId: number, data: { plaid_account_id: string; plaid_item_id: number; name?: string; current_balance?: number; credit_limit?: number }): Promise<void> {
  const db = getDb()
  const existing = ((await db.prepare('SELECT * FROM budget_credit_cards WHERE user_id = ? AND id = ?').get(userId, cardId)) as BudgetCreditCard | undefined)
  if (!existing) return

  const mergedLimit = (data.credit_limit && data.credit_limit > 0) ? data.credit_limit : (existing.credit_limit || 0)

  await db.prepare(
    'UPDATE budget_credit_cards SET plaid_account_id = ?, plaid_item_id = ?, current_balance = ?, credit_limit = ?, name = ? WHERE user_id = ? AND id = ?'
  ).run(
    data.plaid_account_id,
    data.plaid_item_id,
    data.current_balance ?? existing.current_balance ?? 0,
    mergedLimit,
    data.name || existing.name || '',
    userId,
    cardId
  )
}

export async function addCreditCard(userId: number, data: Partial<BudgetCreditCard>): Promise<number> {
  const db = getDb()
  const result = await db.prepare(
    'INSERT INTO budget_credit_cards (user_id, name, last_four, institution, credit_limit, current_balance, interest_rate, due_date, website, is_active, plaid_account_id, plaid_item_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id'
  ).run(
    userId,
    data.name || '',
    data.last_four || '',
    data.institution || '',
    data.credit_limit || 0,
    data.current_balance || 0,
    data.interest_rate ?? null,
    cardDate(data.due_date) || '',
    data.website || '',
    data.is_active !== undefined ? data.is_active : 1,
    data.plaid_account_id || null,
    data.plaid_item_id || null
  )
  return Number(result.lastInsertRowid)
}


export async function updateCreditCard(userId: number, id: number, data: Partial<BudgetCreditCard>): Promise<void> {
  const db = getDb()
  const existing = await db.prepare('SELECT * FROM budget_credit_cards WHERE user_id=? AND id=?').get(userId,id) as BudgetCreditCard | undefined
  if (!existing) return
  // Omitted properties must never erase a Plaid connection or recorded payment.
  const fields = ['name','last_four','institution','credit_limit','current_balance','interest_rate','website','is_active','plaid_account_id','plaid_item_id'] as const
  const sets: string[] = []
  const values: unknown[] = []
  for (const field of fields) if (data[field] !== undefined) { sets.push(field + ' = ?'); values.push(data[field]) }
  const hasDate = data.due_date !== undefined
  const due = data.due_date ? cardDate(data.due_date) : ''
  if (hasDate && data.due_date && !due) throw new RangeError('Enter a valid credit-card due date.')
  const dateChanged = hasDate && due !== (cardDate(existing.due_date) || '')
  if (dateChanged) {
    sets.push("due_date = ?","due_day = ?","manual_due_source = 'manual'","manual_due_updated_at = NOW()")
    values.push(due,due ? Number(due.slice(8)) : null)
  }
  if (!sets.length) return
  await db.prepare('UPDATE budget_credit_cards SET ' + sets.join(', ') + ' WHERE user_id=? AND id=?').run(...values,userId,id)
  if (dateChanged) {
    const card = await getCreditCard(userId,id)
    if (card?.due_date) {
      await db.prepare("UPDATE budget_bills SET due_date=?,due_date_status='confirmed' WHERE user_id=? AND credit_card_id=? AND is_recurring=1")
        .run(card.due_date,userId,id)
    } else {
      await db.prepare("UPDATE budget_bills SET due_date_status='missing' WHERE user_id=? AND credit_card_id=? AND is_recurring=1").run(userId,id)
    }
  }
}

export async function deleteCreditCard(userId: number, id: number): Promise<void> {
  const db = getDb()
  await db.prepare('DELETE FROM budget_credit_cards WHERE user_id = ? AND id = ?').run(userId, id)
}

export async function clearCreditCardPlaid(userId: number, id: number): Promise<void> {
  const db = getDb()
  await db.prepare('UPDATE budget_credit_cards SET plaid_account_id = NULL, plaid_item_id = NULL, current_balance = 0 WHERE user_id = ? AND id = ?').run(userId, id)
}

export async function getBillsByCreditCard(userId: number, creditCardId: number): Promise<BudgetBill[]> {
  const db = getDb()
  return ((await db.prepare('SELECT * FROM budget_bills WHERE user_id = ? AND credit_card_id = ? ORDER BY due_date').all(userId, creditCardId)) as BudgetBill[]).map((b) => normalizeBillDates(b as unknown as Record<string, unknown>) as unknown as BudgetBill)
}

export async function ensureCreditCardBill(userId: number, cardId: number): Promise<void> {
  const db = getDb()
  const existing = await db.prepare('SELECT id FROM budget_bills WHERE user_id = ? AND credit_card_id = ? AND is_recurring = 1').get(userId, cardId)
  if (existing) return
  const card = await getCreditCard(userId, cardId)
  if (!card) return
  const cards = await getCreditCards(userId)
  const bills = await getBills(userId)
  const matches = bills.filter(b => b.is_recurring === 1 && !b.credit_card_id && matchBillCard(b, cards) === cardId)
  if (matches.length === 1) {
    await db.prepare('UPDATE budget_bills SET credit_card_id = ? WHERE user_id = ? AND id = ?').run(cardId, userId, matches[0].id)
    return
  }
  if (matches.length > 1) return // Never guess between separate bills with history.
  // Unknown card dates stay unknown; do not invent a date or insert invalid text.
  if (!card.due_date || !/^\d{4}-\d{2}-\d{2}$/.test(card.due_date)) return
  await db.prepare(`
    INSERT INTO budget_bills (user_id, payee_name, amount, amount_status, due_date, is_paid, is_recurring, recurrence_type, credit_card_id)
    VALUES (?, ?, 0, 'missing', ?, 0, 1, 'monthly', ?)
    ON CONFLICT (user_id, credit_card_id) WHERE credit_card_id IS NOT NULL AND is_recurring=1 DO NOTHING
  `).run(userId, card.name, card.due_date, cardId)
}

export async function syncAllCreditCardsToBills(userId: number): Promise<void> {
  const db = getDb()
  const cards = ((await db.prepare('SELECT id FROM budget_credit_cards WHERE user_id = ?').all(userId)) as any[]).map((r) => r.id)
  for (const cardId of cards) {
    await ensureCreditCardBill(userId, cardId)
  }
}

// Bills
export async function getBills(userId: number): Promise<BudgetBill[]> {
  const db = getDb()
  return ((await db.prepare(`
    SELECT b.*, COALESCE(b.payee_name, p.name) as payee_name
    FROM budget_bills b
    LEFT JOIN budget_payees p ON b.payee_id = p.id
    WHERE b.user_id = ?
    ORDER BY b.due_date
  `).all(userId)) as BudgetBill[]).map((b) => normalizeBillDates(b as unknown as Record<string, unknown>) as unknown as BudgetBill)
}

export async function getUnpaidBills(userId: number): Promise<BudgetBill[]> {
  const db = getDb()
  return ((await db.prepare(`
    SELECT b.*, COALESCE(b.payee_name, p.name) as payee_name
    FROM budget_bills b
    LEFT JOIN budget_payees p ON b.payee_id = p.id
    WHERE b.user_id = ? AND b.is_paid = 0
    ORDER BY b.due_date
  `).all(userId)) as BudgetBill[]).map((b) => normalizeBillDates(b as unknown as Record<string, unknown>) as unknown as BudgetBill)
}

export async function getBill(userId: number, id: number): Promise<BudgetBill | null> {
  const db = getDb()
  const row = ((await db.prepare('SELECT * FROM budget_bills WHERE user_id = ? AND id = ?').get(userId, id)) as BudgetBill | undefined) ?? null
  return row ? (normalizeBillDates(row as unknown as Record<string, unknown>) as unknown as BudgetBill) : null
}

export async function addBill(userId: number, data: Partial<BudgetBill>): Promise<number> {
  validateBillDates(data)
  const db = getDb()
  const linkedCardId = data.credit_card_id || (data.is_recurring
    ? matchBillCard({ ...data, id: 0 }, await getCreditCards(userId)) : null)
  if (linkedCardId && data.is_recurring) {
    const existing = await db.prepare('SELECT id FROM budget_bills WHERE user_id = ? AND credit_card_id = ? AND is_recurring = 1').get(userId, linkedCardId) as { id: number } | undefined
    if (existing) throw new DuplicateCardBillError(existing.id)
  }
  const today = new Date().toISOString().split('T')[0]
  const result = await db.prepare(
    `INSERT INTO budget_bills (user_id, payee_id, payee_name, amount, due_date, is_paid, paid_date,
      is_recurring, recurrence_type, notes, category_id, account, credit_card_id, url,
      planned_payment_date, owner, responsible_user_id, share_percent, amount_status, due_date_status, payment_account_id, paid_amount)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
  ).run(
    userId,
    data.payee_id || null,
    data.payee_name || '',
    data.amount === null || data.amount === undefined ? 0 : data.amount,
    data.due_date || today,
    data.is_paid || 0,
    data.paid_date || null,
    data.is_recurring || 0,
    data.recurrence_type || '',
    data.notes || '',
    data.category_id || null,
    data.account || '',
    linkedCardId || null,
    data.url || null,
    data.planned_payment_date || null,
    data.owner || 'me',
    data.responsible_user_id || null,
    data.share_percent ?? 50,
    data.amount_status || 'confirmed',
    data.due_date_status || 'confirmed',
    data.payment_account_id || null,
    data.paid_amount != null ? Math.max(0, Number(data.paid_amount) || 0) : 0
  )
  return Number(result.lastInsertRowid)
}

export async function updateBill(userId: number, id: number, data: Partial<BudgetBill>): Promise<void> {
  validateBillDates(data)
  const db = getDb()
  // Only touch columns the caller actually sent — richer household fields are
  // optional, so a plain edit from the old UI must not wipe them to defaults.
  const updates: string[] = []
  const values: unknown[] = []
  const setField = (col: string, value: unknown) => {
    updates.push(`${col} = ?`)
    values.push(value)
  }
  if (data.payee_id !== undefined) setField('payee_id', data.payee_id || null)
  if (data.payee_name !== undefined) setField('payee_name', data.payee_name || '')
  if (data.amount !== undefined) setField('amount', data.amount ?? 0)
  if (data.due_date !== undefined) setField('due_date', data.due_date || '')
  if (data.is_paid !== undefined) setField('is_paid', data.is_paid || 0)
  if (data.paid_date !== undefined) setField('paid_date', data.paid_date || null)
  if (data.is_recurring !== undefined) setField('is_recurring', data.is_recurring || 0)
  if (data.recurrence_type !== undefined) setField('recurrence_type', data.recurrence_type || '')
  if (data.notes !== undefined) setField('notes', data.notes || '')
  if (data.category_id !== undefined) setField('category_id', data.category_id || null)
  if (data.account !== undefined) setField('account', data.account || '')
  if (data.credit_card_id !== undefined) setField('credit_card_id', data.credit_card_id || null)
  if (data.url !== undefined) setField('url', data.url || null)
  if (data.planned_payment_date !== undefined) setField('planned_payment_date', data.planned_payment_date || null)
  if (data.owner !== undefined) setField('owner', data.owner || 'me')
  if (data.responsible_user_id !== undefined) setField('responsible_user_id', data.responsible_user_id || null)
  if (data.share_percent !== undefined) setField('share_percent', data.share_percent ?? 50)
  if (data.amount_status !== undefined) setField('amount_status', data.amount_status || 'confirmed')
  if (data.due_date_status !== undefined) setField('due_date_status', data.due_date_status || 'confirmed')
  if (data.payment_account_id !== undefined) setField('payment_account_id', data.payment_account_id || null)
  if (data.paid_amount !== undefined) setField('paid_amount', Math.max(0, Number(data.paid_amount) || 0))
  if (updates.length === 0) return
  values.push(userId, id)
  await db.prepare(`UPDATE budget_bills SET ${updates.join(', ')} WHERE user_id = ? AND id = ?`).run(...values)
}

export async function updateBillField(userId: number, id: number, field: string, value: unknown): Promise<void> {
  validateBillDates({ [field]: value })
  const db = getDb()
  const allowedFields = ['payee_id', 'payee_name', 'amount', 'due_date', 'is_paid', 'paid_date', 'is_recurring', 'recurrence_type', 'notes', 'category_id', 'account', 'credit_card_id', 'url', 'planned_payment_date', 'owner', 'responsible_user_id', 'share_percent', 'amount_status', 'due_date_status', 'payment_account_id', 'paid_amount']
  if (!allowedFields.includes(field)) return
  // Empty planned/due dates come in as '' — store NULL so the planner treats
  // them as "no date yet" instead of silently inventing one.
  if (value === '' && (field === 'planned_payment_date')) value = null
  await db.prepare(`UPDATE budget_bills SET ${field} = ? WHERE user_id = ? AND id = ?`).run(value, userId, id)
}

/**
 * Mark a bill paid and roll its due date forward by its own recurrence.
 *
 * A recurring bill is not "done" once paid — it comes back next cycle. Rolling
 * the date here (rather than only setting is_paid) keeps the unpaid queue
 * meaningful, which is what the biweekly pay-period tracker reads.
 */
export async function markBillPaid(userId: number, id: number): Promise<{ nextDueDate: string | null }> {
  const db = getDb()
  const today = new Date().toISOString().split('T')[0]
  const bill = (await db.prepare('SELECT due_date, is_recurring, recurrence_type, credit_card_id, amount, amount_status FROM budget_bills WHERE user_id = ? AND id = ?').get(userId, id)) as {
    due_date: string | null
    is_recurring: number | null
    recurrence_type: string | null
    credit_card_id?: number | null
    amount?: number | null
    amount_status?: string
  } | undefined

  if (!bill) {
    await db.prepare('UPDATE budget_bills SET is_paid = 1, paid_date = ? WHERE user_id = ? AND id = ?').run(today, userId, id)
    return { nextDueDate: null }
  }

  const due = toDateString(bill.due_date)
  if (due && !validBillDate(due)) throw new BillDateError('Correct the due date before recording payment.')
  if (bill.credit_card_id && bill.is_recurring && bill.recurrence_type === 'monthly' && cardDate(bill.due_date)) {
    return recordCardPayment(userId,bill.credit_card_id,{
      paidDate: todayEastern(), coveredDueDate: cardDate(bill.due_date)!,
      amount: bill.amount_status !== 'missing' && Number(bill.amount) > 0 ? Number(bill.amount) : null,
    })
  }

  // Roll the date only for recurring bills that have a recurrence set.
  const next = bill.is_recurring ? nextDueDate(due, bill.recurrence_type || '') : null
  if (bill.is_recurring && !next) throw new BillDateError('Check the due date and recurrence before recording payment.')

  if (next) {
    await db.prepare(
      'UPDATE budget_bills SET is_paid = 0, paid_date = ?, due_date = ? WHERE user_id = ? AND id = ?'
    ).run(today, next, userId, id)
  } else {
    await db.prepare('UPDATE budget_bills SET is_paid = 1, paid_date = ? WHERE user_id = ? AND id = ?').run(today, userId, id)
  }

  return { nextDueDate: next }
}

export async function markBillUnpaid(userId: number, id: number): Promise<void> {
  const db = getDb()
  await db.prepare('UPDATE budget_bills SET is_paid = 0, paid_date = NULL WHERE user_id = ? AND id = ?').run(userId, id)
}

export async function deleteBill(userId: number, id: number): Promise<void> {
  const db = getDb()
  await db.prepare('DELETE FROM budget_bills WHERE user_id = ? AND id = ?').run(userId, id)
}

// Budget Categories
export async function getBudgetCategories(userId: number): Promise<BudgetCategory[]> {
  const db = getDb()
  return (await db.prepare('SELECT * FROM budget_categories WHERE user_id = ? ORDER BY parent_id, name').all(userId)) as BudgetCategory[]
}

export async function getBudgetCategory(userId: number, id: number): Promise<BudgetCategory | null> {
  const db = getDb()
  return ((await db.prepare('SELECT * FROM budget_categories WHERE user_id = ? AND id = ?').get(userId, id)) as BudgetCategory | undefined) ?? null
}

export async function getAllBudgetCategoriesFlat(userId: number): Promise<BudgetCategory[]> {
  const db = getDb()
  return (await db.prepare('SELECT * FROM budget_categories WHERE user_id = ? ORDER BY name').all(userId)) as BudgetCategory[]
}

export async function addBudgetCategory(userId: number, data: Partial<BudgetCategory>): Promise<number> {
  const db = getDb()
  const result = await db.prepare(
    'INSERT INTO budget_categories (user_id, name, monthly_limit, color, parent_id, actual_spent) VALUES (?, ?, ?, ?, ?, ?) RETURNING id'
  ).run(userId, data.name || '', data.monthly_limit || 0, data.color || '#2E7D32', data.parent_id || null, data.actual_spent || 0)
  return Number(result.lastInsertRowid)
}

export async function updateBudgetCategory(userId: number, id: number, data: Partial<BudgetCategory>): Promise<void> {
  const db = getDb()
  await db.prepare(
    'UPDATE budget_categories SET name = ?, monthly_limit = ?, color = ?, parent_id = ?, actual_spent = ? WHERE user_id = ? AND id = ?'
  ).run(data.name || '', data.monthly_limit || 0, data.color || '#2E7D32', data.parent_id || null, data.actual_spent || 0, userId, id)
}

export async function deleteBudgetCategory(userId: number, id: number): Promise<void> {
  const db = getDb()
  await db.prepare('DELETE FROM budget_categories WHERE user_id = ? AND id = ?').run(userId, id)
}

// Modified Income
export async function getModifiedIncomes(userId: number): Promise<BudgetModifiedIncome[]> {
  const db = getDb()
  return ((await db.prepare('SELECT * FROM budget_modified_income WHERE user_id = ? ORDER BY entry_date DESC').all(userId)) as BudgetModifiedIncome[]).map((r) => {
    const row = r as unknown as Record<string, unknown>
    if (row.entry_date !== undefined && row.entry_date !== null) row.entry_date = toDateString(row.entry_date)
    return r
  })
}

export async function addModifiedIncome(userId: number, data: Partial<BudgetModifiedIncome>): Promise<number> {
  const db = getDb()
  const result = await db.prepare(
    'INSERT INTO budget_modified_income (user_id, amount, entry_date, period_type, notes) VALUES (?, ?, ?, ?, ?) RETURNING id'
  ).run(userId, data.amount || 0, data.entry_date || '', data.period_type || 'biweekly', data.notes || '')
  return Number(result.lastInsertRowid)
}

export async function deleteModifiedIncome(userId: number, id: number): Promise<void> {
  const db = getDb()
  await db.prepare('DELETE FROM budget_modified_income WHERE user_id = ? AND id = ?').run(userId, id)
}

// Pay Period History
function addDays(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00')
  if (isNaN(d.getTime())) return iso
  d.setDate(d.getDate() + days)
  return d.toISOString().split('T')[0]
}

export type PayPeriodGroup = 'weekly' | 'biweekly' | 'monthly'

export async function getPayPeriodHistory(userId: number, group: PayPeriodGroup = 'biweekly') {
  const db = getDb()
  const paychecks = (((await db.prepare('SELECT * FROM budget_paychecks WHERE user_id = ? ORDER BY check_date ASC').all(userId)) as (BudgetPaycheck & { id: number })[]).map((pc) => normalizePaycheckDates(pc as unknown as Record<string, unknown>) as unknown as BudgetPaycheck & { id: number })).filter((pc) => pc.check_date)
  const periods: Record<string, { income: number; expenses: number; dueExpenses: number; bills: BudgetBill[]; periodBegin: string; periodEnd: string }> = {}

  if (paychecks.length === 0) return periods

  if (group === 'biweekly') {
    // Biweekly: one period per paycheck, with a window covering the pay
    // period plus the NEXT two-week period so bills due shortly after
    // payday are captured.
    for (const pc of paychecks) {
      const periodKey = pc.check_date as string
      let periodBegin = pc.pay_period_begin || periodKey
      let periodEnd = pc.pay_period_end || addDays(periodKey, 13)
      const windowEnd = addDays(periodEnd, 14)

      const bills = ((await db.prepare(`
        SELECT b.*, COALESCE(b.payee_name, p.name) as payee_name
        FROM budget_bills b
        LEFT JOIN budget_payees p ON b.payee_id = p.id
        WHERE b.user_id = ? AND b.due_date >= ? AND b.due_date <= ?
        ORDER BY b.due_date
      `).all(userId, periodBegin, windowEnd)) as BudgetBill[]).map((b) => normalizeBillDates(b as unknown as Record<string, unknown>) as unknown as BudgetBill)

      const expenses = bills.reduce((s, b) => s + (b.is_paid ? (Number(b.amount) || 0) : 0), 0)
      const dueExpenses = bills.reduce((s, b) => s + (!b.is_paid ? (Number(b.amount) || 0) : 0), 0)
      periods[periodKey] = {
        income: pc.net_pay || 0,
        expenses,
        dueExpenses,
        bills,
        periodBegin,
        periodEnd,
      }
    }
    return periods
  }

  // Weekly / monthly: bucket income (by check date) and bills (by due date)
  // into consecutive time windows spanning the paycheck history.
  let start = paychecks[0].check_date as string
  let end = start
  for (const pc of paychecks) {
    const pb = pc.pay_period_begin || (pc.check_date as string)
    const pe = pc.pay_period_end || addDays(pc.check_date as string, 13)
    if (pb < start) start = pb
    const windowEnd = addDays(pe, 14)
    if (windowEnd > end) end = windowEnd
  }

  const buckets: { begin: string; end: string }[] = []
  if (group === 'monthly') {
    let cur = start.slice(0, 7) + '-01'
    while (cur <= end) {
      const nextMonth = addDays(cur, 32).slice(0, 7) + '-01'
      const last = addDays(nextMonth, -1)
      buckets.push({ begin: cur, end: last > end ? end : last })
      cur = nextMonth
    }
  } else {
    // weekly: consecutive 7-day windows
    for (let i = 0; ; i++) {
      const bBegin = addDays(start, i * 7)
      if (bBegin > end) break
      const bEnd = addDays(start, i * 7 + 6)
      buckets.push({ begin: bBegin, end: bEnd > end ? end : bEnd })
    }
  }

  for (const b of buckets) {
    const income = paychecks
      .filter((pc) => (pc.check_date as string) >= b.begin && (pc.check_date as string) <= b.end)
      .reduce((s, pc) => s + (pc.net_pay || 0), 0)
    const bills = ((await db.prepare(`
      SELECT b.*, COALESCE(b.payee_name, p.name) as payee_name
      FROM budget_bills b
      LEFT JOIN budget_payees p ON b.payee_id = p.id
      WHERE b.user_id = ? AND b.due_date >= ? AND b.due_date <= ?
      ORDER BY b.due_date
    `).all(userId, b.begin, b.end)) as BudgetBill[]).map((bill) => normalizeBillDates(bill as unknown as Record<string, unknown>) as unknown as BudgetBill)

    // Skip empty buckets so the report stays focused on periods with activity.
    if (income <= 0 && bills.length === 0) continue

    const expenses = bills.reduce((s, x) => s + (x.is_paid ? (Number(x.amount) || 0) : 0), 0)
    const dueExpenses = bills.reduce((s, x) => s + (!x.is_paid ? (Number(x.amount) || 0) : 0), 0)
    periods[b.begin] = {
      income: Number(income.toFixed(2)),
      expenses,
      dueExpenses,
      bills,
      periodBegin: b.begin,
      periodEnd: b.end,
    }
  }

  return periods
}

// Transactions
export async function getTransactions(userId: number, accountId?: number, startDate?: string, endDate?: string) {
  const db = getDb()
  let sql = 'SELECT * FROM budget_transactions WHERE user_id = ?'
  const params: unknown[] = [userId]
  if (accountId) { sql += ' AND account_id = ?'; params.push(accountId) }
  if (startDate) { sql += ' AND date >= ?'; params.push(startDate) }
  if (endDate) { sql += ' AND date <= ?'; params.push(endDate) }
  sql += ' ORDER BY date DESC'
  return (await db.prepare(sql).all(...params)) as { id: number; user_id: number; account_id: number; date: string; description: string; amount: number; balance: number; plaid_transaction_id: string | null }[]
}

export interface RecentTransaction {
  id: number
  account_id: number
  account_name: string
  date: string
  description: string
  amount: number
  balance: number
  plaid_transaction_id: string | null
}

export async function getRecentTransactions(userId: number, kind: 'bank' | 'credit', limit = 10): Promise<RecentTransaction[]> {
  const db = getDb()
  const table = kind === 'credit' ? 'budget_credit_cards' : 'budget_bank_accounts'
  const rows = (await db.prepare(`
    SELECT t.id, t.account_id, t.date, t.description, t.amount, t.balance, t.plaid_transaction_id, a.name AS account_name
    FROM budget_transactions t
    LEFT JOIN ${table} a ON a.id = t.account_id
    WHERE t.user_id = ? AND a.id IS NOT NULL
    ORDER BY t.date DESC, t.created_at DESC
    LIMIT ?
  `).all(userId, limit)) as RecentTransaction[]
  return rows.map((r) => ({ ...r, date: toDateString(r.date) || '' }))
}

export interface TransactionRow extends RecentTransaction {
  category: string | null
  category_detail: string | null
  account_kind: 'bank' | 'credit'
}

export async function getTransactionsFiltered(
  userId: number,
  opts: { accountId?: number; kind?: 'bank' | 'credit'; startDate?: string; endDate?: string; category?: string; limit?: number; offset?: number } = {}
): Promise<TransactionRow[]> {
  const db = getDb()
  let sqlText = `
    SELECT t.id, t.account_id, t.date, t.description, t.amount, t.balance, t.plaid_transaction_id, t.category, t.category_detail,
           CASE WHEN b.id IS NOT NULL THEN b.name ELSE c.name END AS account_name,
           CASE WHEN b.id IS NOT NULL THEN 'bank' ELSE 'credit' END AS account_kind
    FROM budget_transactions t
    LEFT JOIN budget_bank_accounts b ON b.id = t.account_id
    LEFT JOIN budget_credit_cards c ON c.id = t.account_id
    WHERE t.user_id = ?
  `
  const params: unknown[] = [userId]
  if (opts.accountId) {
    sqlText += ' AND t.account_id = ?'
    params.push(opts.accountId)
  }
  if (opts.kind === 'bank') {
    sqlText += ' AND b.id IS NOT NULL'
  } else if (opts.kind === 'credit') {
    sqlText += ' AND c.id IS NOT NULL'
  }
  if (opts.startDate) {
    sqlText += ' AND t.date >= ?'
    params.push(opts.startDate)
  }
  if (opts.endDate) {
    sqlText += ' AND t.date <= ?'
    params.push(opts.endDate)
  }
  if (opts.category) {
    sqlText += ' AND COALESCE(NULLIF(t.category, \'\'), \'UNCATEGORIZED\') = ?'
    params.push(opts.category)
  }
  const limit = opts.limit && opts.limit > 0 ? Math.min(opts.limit, 2000) : 2000
  sqlText += ' ORDER BY t.date DESC, t.created_at DESC LIMIT ?'
  params.push(limit)
  if (opts.offset && opts.offset > 0) {
    sqlText += ' OFFSET ?'
    params.push(opts.offset)
  }
  const rows = (await db.prepare(sqlText).all(...params)) as TransactionRow[]
  return rows.map((r) => ({ ...r, date: toDateString(r.date) || '' }))
}

export interface CategorySpend {
  category: string
  count: number
  spend: number
}

export async function getSpendingByCategory(userId: number, startDate: string, endDate: string): Promise<CategorySpend[]> {
  const db = getDb()
  const rows = (await db.prepare(`
    SELECT COALESCE(NULLIF(t.category, ''), 'UNCATEGORIZED') AS category,
           COUNT(*) AS count,
           ROUND((SUM(CASE WHEN t.amount < 0 THEN -t.amount ELSE 0 END))::numeric, 2) AS spend
    FROM budget_transactions t
    WHERE t.user_id = ? AND t.date >= ? AND t.date <= ?
    GROUP BY category
    ORDER BY spend DESC, count DESC
  `).all(userId, startDate, endDate)) as { category: string; count: number; spend: number }[]
  return rows.map((r) => ({ category: r.category, count: r.count, spend: Number(r.spend) || 0 }))
}

export async function getDistinctTransactionCategories(userId: number, startDate: string, endDate: string): Promise<string[]> {
  const db = getDb()
  const rows = (await db.prepare(`
    SELECT DISTINCT COALESCE(NULLIF(t.category, ''), 'UNCATEGORIZED') AS category
    FROM budget_transactions t
    WHERE t.user_id = ? AND t.date >= ? AND t.date <= ?
    ORDER BY category
  `).all(userId, startDate, endDate)) as { category: string }[]
  return rows.map((r) => r.category)
}

// ---------------------------------------------------------------------------
// Reconciliation (pay-period planned vs actual)
// ---------------------------------------------------------------------------

export interface ReconTxRow {
  id: number
  date: string
  description: string
  amount: number
  category: string | null
  categoryDetail: string | null
  accountKind: 'bank' | 'credit' | null
  accountName: string | null
  accountOwner: 'me' | 'wife' | 'shared' | null
}

/** Scope both account joins to this user. Legacy collisions stay unresolved
 * until a sync provides account_kind; guessing would misstate spending. */
export async function getReconciliationTransactions(
  userId: number, startDate: string, endDate: string
): Promise<ReconTxRow[]> {
  const rows = await getDb().prepare(`
    SELECT t.id, t.date, t.description, t.amount, t.category, t.category_detail,
      CASE WHEN t.account_kind = 'bank' THEN b.name
           WHEN t.account_kind = 'credit' THEN c.name
           WHEN b.id IS NOT NULL AND c.id IS NULL THEN b.name
           WHEN c.id IS NOT NULL AND b.id IS NULL THEN c.name END AS account_name,
      CASE WHEN t.account_kind = 'bank' AND b.id IS NOT NULL THEN 'bank'
           WHEN t.account_kind = 'credit' AND c.id IS NOT NULL THEN 'credit'
           WHEN t.account_kind IS NULL AND b.id IS NOT NULL AND c.id IS NULL THEN 'bank'
           WHEN t.account_kind IS NULL AND c.id IS NOT NULL AND b.id IS NULL THEN 'credit' END AS resolved_kind,
      CASE WHEN t.account_kind = 'bank' THEN b.owner
           WHEN t.account_kind = 'credit' THEN c.owner
           WHEN b.id IS NOT NULL AND c.id IS NULL THEN b.owner
           WHEN c.id IS NOT NULL AND b.id IS NULL THEN c.owner END AS account_owner
    FROM budget_transactions t
    LEFT JOIN budget_bank_accounts b ON b.id = t.account_id AND b.user_id = t.user_id
    LEFT JOIN budget_credit_cards c ON c.id = t.account_id AND c.user_id = t.user_id
    WHERE t.user_id = ? AND t.date >= ? AND t.date <= ?
    ORDER BY t.date, t.id
  `).all(userId, startDate, endDate) as {
    id: number; date: string; description: string; amount: number;
    category: string | null; category_detail: string | null;
    account_name: string | null; resolved_kind: 'bank' | 'credit' | null;
    account_owner: 'me' | 'wife' | 'shared' | null;
  }[]
  return rows.map(r => ({
    id: r.id, date: toDateString(r.date) || '', description: r.description,
    amount: Number(r.amount), category: r.category, categoryDetail: r.category_detail,
    accountName: r.account_name, accountKind: r.resolved_kind, accountOwner: r.account_owner,
  }))
}

export async function addTransactions(userId: number, accountId: number, transactionsList: { date: string; description: string; amount: number; balance: number }[]) {
  const db = getDb()
  const insert = db.prepare('INSERT INTO budget_transactions (user_id, account_id, date, description, amount, balance, account_kind) VALUES (?, ?, ?, ?, ?, ?, \'bank\')')
  let count = 0
  for (const tx of transactionsList) {
    if (tx.date && tx.amount !== 0) {
      await insert.run(userId, accountId, tx.date, tx.description, tx.amount, tx.balance || 0)
      count++
    }
  }
  return count
}

export async function clearTransactions(userId: number, accountId: number) {
  const db = getDb()
  await db.prepare('DELETE FROM budget_transactions WHERE user_id = ? AND account_id = ?').run(userId, accountId)
}

export async function deleteTransaction(userId: number, id: number) {
  const db = getDb()
  await db.prepare('DELETE FROM budget_transactions WHERE user_id = ? AND id = ?').run(userId, id)
}

export async function updateTransaction(userId: number, id: number, data: { date?: string; description?: string; amount?: number; balance?: number }) {
  const db = getDb()
  const sets: string[] = []
  const vals: unknown[] = []
  if (data.date !== undefined) { sets.push('date = ?'); vals.push(data.date) }
  if (data.description !== undefined) { sets.push('description = ?'); vals.push(data.description) }
  if (data.amount !== undefined) { sets.push('amount = ?'); vals.push(data.amount) }
  if (data.balance !== undefined) { sets.push('balance = ?'); vals.push(data.balance) }
  if (sets.length === 0) return
  vals.push(id, userId)
  await db.prepare(`UPDATE budget_transactions SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...vals)
}

export async function clearAllTransactions(userId: number) {
  const db = getDb()
  await db.prepare('DELETE FROM budget_transactions WHERE user_id = ?').run(userId)
}

// Plaid Items
export async function addPlaidItem(userId: number, accessToken: string, itemId: string, institutionName: string) {
  const db = getDb()
  const existing = (await db.prepare('SELECT id FROM budget_plaid_items WHERE user_id = ? AND item_id = ?').get(userId, itemId)) as { id: number } | undefined
  if (existing) {
    await db.prepare('UPDATE budget_plaid_items SET access_token = ?, institution_name = ? WHERE id = ?').run(accessToken, institutionName, existing.id)
    return Number(existing.id)
  }
  const result = await db.prepare('INSERT INTO budget_plaid_items (user_id, access_token, item_id, institution_name) VALUES (?, ?, ?, ?) RETURNING id').run(userId, accessToken, itemId, institutionName)
  return Number(result.lastInsertRowid)
}

export async function getPlaidItems(userId: number) {
  const db = getDb()
  return (await db.prepare('SELECT * FROM budget_plaid_items WHERE user_id = ? ORDER BY id').all(userId)) as { id: number; user_id: number; access_token: string; item_id: string; institution_name: string; plaid_cursor: string | null; needs_reconnection: boolean }[]
}

export async function markPlaidItemReconnect(userId: number, itemId: number) {
  const db = getDb()
  await db.prepare('UPDATE budget_plaid_items SET needs_reconnection = TRUE WHERE user_id = ? AND id = ?').run(userId, itemId)
}

export async function clearPlaidItemReconnect(userId: number, itemId: number) {
  const db = getDb()
  await db.prepare('UPDATE budget_plaid_items SET needs_reconnection = FALSE WHERE user_id = ? AND id = ?').run(userId, itemId)
}

export async function deletePlaidItem(userId: number, itemId: number) {
  const db = getDb()
  await db.prepare('DELETE FROM budget_plaid_items WHERE user_id = ? AND id = ?').run(userId, itemId)
  await db.prepare('UPDATE budget_bank_accounts SET plaid_account_id = NULL, plaid_item_id = NULL WHERE user_id = ? AND plaid_item_id = ?').run(userId, itemId)
  await db.prepare('UPDATE budget_credit_cards SET plaid_account_id = NULL, plaid_item_id = NULL WHERE user_id = ? AND plaid_item_id = ?').run(userId, itemId)
}

export async function updatePlaidCursor(userId: number, itemPk: number, cursorVal: string) {
  const db = getDb()
  await db.prepare('UPDATE budget_plaid_items SET plaid_cursor = ? WHERE user_id = ? AND id = ?').run(cursorVal, userId, itemPk)
}

export async function getAccountsByPlaidItem(userId: number, itemPk: number) {
  const db = getDb()
  const banks = (await db.prepare('SELECT id, plaid_account_id, name, current_balance FROM budget_bank_accounts WHERE user_id = ? AND plaid_item_id = ? AND is_active = 1').all(userId, itemPk)) as { id: number; plaid_account_id: string; name: string; current_balance: number }[]
  const cards = (await db.prepare('SELECT id, plaid_account_id, name, current_balance FROM budget_credit_cards WHERE user_id = ? AND plaid_item_id = ? AND is_active = 1').all(userId, itemPk)) as { id: number; plaid_account_id: string; name: string; current_balance: number }[]
  return [...banks.map(b => ({ ...b, type: 'bank' as const })), ...cards.map(c => ({ ...c, type: 'credit' as const }))]
}

export async function upsertPlaidTransaction(userId: number, localAccountId: number, plaidTxId: string, date: string, description: string, amount: number, runningBalance: number, isCreditCard: boolean = false, category: string | null = null, categoryDetail: string | null = null) {
  const db = getDb()
  const existing = (await db.prepare('SELECT id FROM budget_transactions WHERE plaid_transaction_id = ?').get(plaidTxId)) as { id: number } | undefined
  if (existing) {
    await db.prepare('UPDATE budget_transactions SET date=?, description=?, amount=?, balance=?, category=?, category_detail=?, account_kind=?, account_id=? WHERE user_id=? AND plaid_transaction_id=?').run(date, description, amount, runningBalance, category, categoryDetail, isCreditCard ? 'credit' : 'bank', localAccountId, userId, plaidTxId)
  } else {
    await db.prepare('INSERT INTO budget_transactions (user_id, account_id, date, description, amount, balance, plaid_transaction_id, category, category_detail, account_kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(userId, localAccountId, date, description, amount, runningBalance, plaidTxId, category, categoryDetail, isCreditCard ? 'credit' : 'bank')
  }
}

export async function deletePlaidTransaction(plaidTxId: string) {
  const db = getDb()
  await db.prepare('DELETE FROM budget_transactions WHERE plaid_transaction_id = ?').run(plaidTxId)
}

// Dashboard stats helper: total budget
export async function getTotalBudget(userId: number): Promise<number> {
  const db = getDb()
  return (await db.prepare('SELECT COALESCE(SUM(monthly_limit), 0) as t FROM budget_categories WHERE user_id = ?').get(userId) as { t: number }).t
}

// Goals helper: get all debt accounts
export async function getDebtAccounts(userId: number) {
  const db = getDb()
  const creditCards = await db.prepare('SELECT id, name, current_balance as balance, interest_rate as rate FROM budget_credit_cards WHERE user_id = ? AND is_active = 1').all(userId)
  const loans = await db.prepare("SELECT id, name, current_balance as balance, interest_rate as rate FROM budget_bank_accounts WHERE user_id = ? AND is_active = 1 AND account_type = 'loan'").all(userId)
  return { creditCards, loans }
}

// Bills with payees (for interactive budget, reports, etc.)
export async function getBillsWithPayees(userId: number) {
  const db = getDb()
  return ((await db.prepare(`
    SELECT b.*, COALESCE(b.payee_name, p.name) as payee_name
    FROM budget_bills b
    LEFT JOIN budget_payees p ON b.payee_id = p.id
    WHERE b.user_id = ?
    ORDER BY b.due_date
  `).all(userId)) as (BudgetBill & { payee_name: string })[]).map((b) => normalizeBillDates(b as unknown as Record<string, unknown>) as unknown as BudgetBill & { payee_name: string })
}

export async function initBudgetDb(): Promise<void> {
  // No-op: schema managed by Postgres
}
