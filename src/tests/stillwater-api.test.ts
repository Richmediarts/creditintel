import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { GET } from '@/app/api/budget/stillwater/route'

const mocks = vi.hoisted(() => ({
  auth: { userId: 4, isExample: false },
  resolve: vi.fn(),
  transactions: vi.fn(),
  bills: vi.fn(),
  paychecks: vi.fn(),
  schedules: vi.fn(),
  accounts: vi.fn(),
}))
vi.mock('@/lib/available-accounts', () => ({ getAvailableAccounts: mocks.accounts }))
vi.mock('@/lib/auth', () => ({ verifyToken: () => mocks.auth }))
vi.mock('@/lib/household-db', () => ({ resolveBudgetUserId: mocks.resolve, getIncomeSchedules: mocks.schedules }))
vi.mock('@/lib/budget-db', () => ({ getReconciliationTransactions: mocks.transactions, getBills: mocks.bills, getPaychecks: mocks.paychecks }))

function request(query = 'start=2026-10-01&end=2026-10-31', authenticated = true) {
  return new NextRequest('http://localhost/api/budget/stillwater?' + query, {
    headers: authenticated ? { cookie: 'credit-dashboard-token=test' } : {},
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.auth.isExample = false
  mocks.resolve.mockResolvedValue(14)
  for (const source of [mocks.transactions, mocks.bills, mocks.paychecks, mocks.schedules, mocks.accounts]) source.mockResolvedValue([])
})

describe('Stillwater summary', () => {
  it('rejects unsigned and example users before retrieving transactions', async () => {
    expect((await GET(request(undefined, false))).status).toBe(401)
    mocks.auth.isExample = true
    expect((await GET(request())).status).toBe(403)
    expect(mocks.transactions).not.toHaveBeenCalled()
  })

  it.each(['start=2026-02-30&end=2026-03-10', 'start=2026-11-01&end=2026-10-31', 'start=2024-10-01&end=2026-10-31'])(
    'rejects an invalid period %s', async query => {
      expect((await GET(request(query))).status).toBe(400)
      expect(mocks.transactions).not.toHaveBeenCalled()
    }
  )

  it('shares only classified totals and leaves unresolved accounts visible as a count', async () => {
    mocks.transactions.mockResolvedValue([
      { accountKind: 'bank', amount: 1000.01, category: 'INCOME', description: 'Paycheck' },
      { accountKind: 'bank', amount: 120, category: 'TRANSFER_IN' },
      { accountKind: 'bank', amount: -32.28, category: 'TRANSFER_OUT', categoryDetail: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT' },
      { accountKind: 'credit', amount: -32.28, category: 'FOOD_AND_DRINK' },
      { accountKind: 'credit', amount: 32.28, category: 'TRANSFER_IN' },
      { accountKind: 'bank', amount: -10.02, category: 'FOOD_AND_DRINK' },
      { accountKind: null, amount: -50 },
    ])
    mocks.paychecks.mockResolvedValue([{ company: "Employer", net_pay: 1000, check_date: "2026-10-01" }])
    mocks.bills.mockResolvedValue([{ payee_name: "Rent", amount: 500, paid_date: "2026-10-01" }])
    const response = await GET(request())
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.json()).toEqual({
      currency: 'USD', availableCash: 0,
      income: [{ name: 'Income', actual: 1000.01, planned: 0 }],
      expenses: [{ name: 'Food & Drink', actual: 42.30, planned: 0 }],
      unresolved: 1, incomeSource: "transactions", expenseSource: "transactions",
    })
    expect(mocks.resolve).toHaveBeenCalledWith(4)
    expect(mocks.transactions).toHaveBeenCalledWith(14, '2026-10-01', '2026-10-31')
  })

  it('uses saved paychecks and dated bills when the requested period has no transactions', async () => {
    mocks.paychecks.mockResolvedValue([
      { company: 'Employer', net_pay: 1200, check_date: '2026-11-27' },
      { company: 'Employer', net_pay: 1200, check_date: '2026-12-11' },
    ])
    mocks.schedules.mockResolvedValue([{ name: 'Employer', net_amount: 1250, frequency: 'biweekly', pay_start_date: '2026-11-13' }])
    mocks.bills.mockResolvedValue([
      { payee_name: 'Rent', amount: 800, due_date: '2026-12-01', paid_date: '2026-12-01', paid_amount: 700 },
      { payee_name: 'Internet', amount: 65, due_date: '2026-12-11', planned_payment_date: '2026-12-10' },
      { payee_name: 'Unknown', amount: 70, due_date: '2026-12-03', amount_status: 'missing' },
    ])
    mocks.accounts.mockResolvedValue([
      { included: true, balance: 632.27 },
      { included: true, balance: -14.29 },
      { included: false, balance: 9000 },
    ])
    const response = await GET(request('start=2026-11-27&end=2026-12-10'))
    expect(await response.json()).toEqual({
      currency: 'USD', availableCash: 617.98,
      income: [{ name: 'Employer', actual: 1200, planned: 1250 }],
      expenses: [
        { name: 'Internet', actual: 0, planned: 65 },
        { name: 'Rent', actual: 700, planned: 800 },
      ],
      unresolved: 0, incomeSource: 'paychecks', expenseSource: 'paid bills',
    })
    expect(mocks.accounts).toHaveBeenCalledWith(14)
  })
})
