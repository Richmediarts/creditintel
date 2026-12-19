import { expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import type { BureauReport, FicoScores } from '@/types'
import { computeGlobalSummary, simulateAction } from '@/lib/utils/credit-metrics'
import { parseDate } from '@/lib/utils/recurrence'
import { POST, PATCH } from '@/app/api/reports/route'

const run = vi.hoisted(() => vi.fn())
vi.mock('@/lib/auth', () => ({ verifyToken: () => ({ userId: 7 }) }))
vi.mock('@/lib/db', () => ({ getDb: () => ({ prepare: () => ({ run }) }) }))

const card = { accountType: 'Revolving', creditLimit: 1000, balance: 200 }
const report = {
  bureau: 'Experian',
  accounts: [card, { accountType: 'Installment', balance: 9000 }],
  summary: { totalAccounts: 2, totalBalance: 9200, creditUtilization: 20 },
} as BureauReport

it('keeps installment balances out of revolving utilization', () => {
  expect(computeGlobalSummary([report])).toMatchObject({ totalBalance: 9200, totalCreditUtilization: 20 })
})

it('uses a single labeled bureau in either input order', () => {
  const smaller = { ...report, accounts: report.accounts.slice(0, 1) }
  const larger = { bureau: 'Equifax', accounts: [card, { ...card, balance: 500 }],
    summary: { totalAccounts: 2, totalBalance: 700 } } as BureauReport
  for (const input of [[larger, smaller], [smaller, larger]]) {
    expect(computeGlobalSummary(input)).toMatchObject({
      sourceBureau: 'Equifax', totalBalance: 700, totalCreditUtilization: 35, totalAccounts: 2,
    })
  }
})

it('excludes missing scores and caps displayed gains', () => {
  const high = { ...report, summary: { ...report.summary, creditUtilization: 80 } }
  expect(simulateAction(['pay_down'], [high], {})).toEqual([])
  const scores = { Experian: { score: 840 } } as FicoScores
  expect(simulateAction(['pay_down'], [high], scores)).toMatchObject([{ newScore: 850, impact: 10 }])
})

function request(data: BureauReport, replace = false) {
  return new NextRequest('http://localhost/api/reports?bureau=Experian', {
    method: 'POST', headers: { cookie: 'credit-dashboard-token=test' },
    body: JSON.stringify({ bureau: data.bureau, data, replace }),
  })
}

it('rejects empty imports before writing', async () => {
  run.mockClear()
  expect((await POST(request({ ...report, accounts: [] }, true))).status).toBe(400)
  expect(run).not.toHaveBeenCalled()
})

it('reports conflicts and scopes restoration to the signed-in user', async () => {
  run.mockResolvedValueOnce({ changes: 0 })
  expect((await POST(request(report))).status).toBe(409)
  expect(run).toHaveBeenLastCalledWith(7, 'Experian', JSON.stringify(report), false)
  run.mockResolvedValueOnce({ changes: 1 })
  expect((await PATCH(request(report))).status).toBe(200)
  expect(run).toHaveBeenLastCalledWith(7, 'Experian')
})

it('rejects impossible dates while keeping leap days', () => {
  expect(parseDate('2026-02-30')).toBeNull()
  expect(parseDate('2024-02-29')?.getDate()).toBe(29)
})
