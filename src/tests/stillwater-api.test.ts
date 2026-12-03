import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { GET } from '@/app/api/budget/stillwater/route'

const mocks = vi.hoisted(() => ({
  auth: { userId: 4, isExample: false },
  resolve: vi.fn(),
  transactions: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ verifyToken: () => mocks.auth }))
vi.mock('@/lib/household-db', () => ({ resolveBudgetUserId: mocks.resolve }))
vi.mock('@/lib/budget-db', () => ({ getReconciliationTransactions: mocks.transactions }))

function request(query = 'start=2026-10-01&end=2026-10-31', authenticated = true) {
  return new NextRequest('http://localhost/api/budget/stillwater?' + query, {
    headers: authenticated ? { cookie: 'credit-dashboard-token=test' } : {},
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.auth.isExample = false
  mocks.resolve.mockResolvedValue(14)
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
    const response = await GET(request())
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.json()).toEqual({
      currency: 'USD',
      income: [{ name: 'Income', actual: 1000.01 }],
      expenses: [{ name: 'Food & Drink', actual: 42.30 }],
      unresolved: 1,
    })
    expect(mocks.resolve).toHaveBeenCalledWith(4)
    expect(mocks.transactions).toHaveBeenCalledWith(14, '2026-10-01', '2026-10-31')
  })
})
