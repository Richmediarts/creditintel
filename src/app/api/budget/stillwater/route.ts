import { NextRequest, NextResponse } from 'next/server'
import { verifyToken } from '@/lib/auth'
import { getReconciliationTransactions } from '@/lib/budget-db'
import { resolveBudgetUserId } from '@/lib/household-db'
import { prettyCategory } from '@/lib/plaid-categories'
import { classifyTransaction } from '@/lib/utils/reconcile'

const headers = { 'Cache-Control': 'private, no-store' }

function date(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const parsed = new Date(value)
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value ? parsed : null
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
    const transactions = await getReconciliationTransactions(
      budgetUserId, start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)
    )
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
      group.set(label, (group.get(label) || 0) + Math.round(Math.abs(tx.amount) * 100))
    }
    const rows = (group: Map<string, number>) => [...group]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, cents]) => ({ name, actual: cents / 100 }))
    return NextResponse.json({
      currency: 'USD', income: rows(totals.income), expenses: rows(totals.expenses), unresolved,
    }, { headers })
  } catch (error) {
    console.error('Stillwater budget summary failed', error)
    return NextResponse.json({ error: 'Unable to load recorded amounts.' }, { status: 500, headers })
  }
}
