import { NextRequest, NextResponse } from 'next/server'
import { verifyToken } from '@/lib/auth'
import { getBills, getModifiedIncomes, getPaychecks, getReconciliationTransactions } from '@/lib/budget-db'
import { getIncomeSchedules, resolveBudgetUserId } from '@/lib/household-db'
import { scheduledPayDates } from '@/lib/payperiod-planner'
import { prettyCategory } from '@/lib/plaid-categories'
import { classifyTransaction } from '@/lib/utils/reconcile'

const headers = { 'Cache-Control': 'private, no-store' }

function date(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const parsed = new Date(value)
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value ? parsed : null
}

function addAmount(group: Map<string, number>, name: string, value: unknown, count = 1) {
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount <= 0 || count <= 0) return
  group.set(name, (group.get(name) || 0) + Math.round(amount * 100) * count)
}

export async function GET(request: NextRequest) {
  const token = request.cookies.get('credit-dashboard-token')?.value
  const auth = token ? verifyToken(token) : null
  if (!auth) return NextResponse.json({ error: 'Sign in to RetteeWealth first.' }, { status: 401, headers })
  if (auth.isExample) return NextResponse.json({ error: 'Sign in to your own account.' }, { status: 403, headers })

  const start = date(request.nextUrl.searchParams.get('start'))
  const end = date(request.nextUrl.searchParams.get('end'))
  if (!start || !end || end < start || +end - +start > 365 * 86_400_000) {
    return NextResponse.json({ error: 'Choose a valid period of up to 366 days.' }, { status: 400, headers })
  }

  try {
    const budgetUserId = await resolveBudgetUserId(auth.userId)
    const first = start.toISOString().slice(0, 10)
    const last = end.toISOString().slice(0, 10)
    const inPeriod = (day?: string | null) => !!day && day >= first && day <= last
    const [transactions, bills, paychecks, schedules] = await Promise.all([
      getReconciliationTransactions(budgetUserId, first, last),
      getBills(budgetUserId),
      getPaychecks(budgetUserId),
      getIncomeSchedules(budgetUserId),
    ])
    const totals = { income: new Map<string, number>(), expenses: new Map<string, number>() }
    let unresolved = 0
    for (const tx of transactions) {
      if (!tx.accountKind || !Number.isFinite(tx.amount)) {
        unresolved++
        continue
      }
      if (!tx.amount) continue
      const { kind, category } = classifyTransaction({
        ...tx, accountKind: tx.accountKind, accountName: tx.accountName || '',
      })
      if (kind !== 'income' && kind !== 'spending') continue
      const group = kind === 'income' ? totals.income : totals.expenses
      const label = prettyCategory(category)
      addAmount(group, label, Math.abs(tx.amount))
    }
    // Use source records only when transactions cannot already provide that
    // side of the budget. A paycheck deposit or bill payment must count once.
    let incomeSource = totals.income.size ? 'transactions' : 'paychecks'
    const expenseSource = totals.expenses.size ? 'transactions' : 'paid bills'
    if (incomeSource === 'paychecks') {
      const addPaychecks = (records: typeof paychecks) => {
        for (const paycheck of records) {
          if (inPeriod(paycheck.check_date || paycheck.pay_date)) {
            addAmount(totals.income, paycheck.company?.trim() || 'Paychecks', paycheck.net_pay)
          }
        }
      }
      addPaychecks(paychecks)
      // The Paychecks screen is scoped to the signed-in user, even when
      // the budget and transaction screens use the household owner's ID.
      if (!totals.income.size && auth.userId !== budgetUserId) {
        addPaychecks(await getPaychecks(auth.userId))
      }
      if (!totals.income.size) {
        incomeSource = 'modified income'
        // Modified / Extra Income is also personal. Keep notes private and
        // use these entries only in the absence of payroll or bank evidence.
        for (const entry of await getModifiedIncomes(auth.userId)) {
          if (inPeriod(entry.entry_date)) addAmount(totals.income, 'Modified / Extra Income', entry.amount)
        }
      }
    }
    const plannedIncome = new Map<string, number>()
    const plannedExpenses = new Map<string, number>()
    for (const schedule of schedules) {
      addAmount(plannedIncome, schedule.name, schedule.net_amount, scheduledPayDates(schedule, first, last).length)
    }
    for (const bill of bills) {
      const name = bill.payee_name?.trim() || 'Bills'
      if (inPeriod(bill.planned_payment_date || bill.due_date) && bill.amount_status !== 'missing') {
        addAmount(plannedExpenses, name, bill.amount)
      }
      if (expenseSource === 'paid bills' && inPeriod(bill.paid_date)) {
        const paid = Number(bill.paid_amount)
        addAmount(totals.expenses, name, paid > 0 ? paid : bill.amount_status !== 'missing' ? bill.amount : null)
      }
    }
    const rows = (actual: Map<string, number>, planned: Map<string, number>) =>
      [...new Set([...actual.keys(), ...planned.keys()])].sort((a, b) => a.localeCompare(b))
        .map(name => ({ name, actual: (actual.get(name) || 0) / 100, planned: (planned.get(name) || 0) / 100 }))
    return NextResponse.json({
      currency: 'USD', income: rows(totals.income, plannedIncome),
      expenses: rows(totals.expenses, plannedExpenses), unresolved,
      incomeSource: totals.income.size ? incomeSource : null,
      expenseSource: totals.expenses.size ? expenseSource : null,
    }, { headers })
  } catch (error) {
    console.error('Stillwater budget summary failed', error)
    return NextResponse.json({ error: 'Unable to load recorded amounts.' }, { status: 500, headers })
  }
}
