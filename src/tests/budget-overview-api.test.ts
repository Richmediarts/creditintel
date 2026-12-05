import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
const mocks = vi.hoisted(() => ({
  auth: { userId: 1, isExample: false }, owner: 1, read: vi.fn(), settings: vi.fn(), save: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ verifyToken: () => mocks.auth }))
vi.mock('@/lib/household-db', () => ({ resolveBudgetUserId: async () => mocks.owner }))
vi.mock('@/lib/budget-overview-data', () => ({ getRulePlan: mocks.read, getRuleSettings: mocks.settings, saveRuleSettings: mocks.save }))
import { GET, PATCH } from '@/app/api/budget/overview/route'
import { DEFAULT_RULE_SETTINGS } from '@/lib/utils/budget-overview'
const request = (method = 'GET', body?: unknown, authenticated = true) =>
  new NextRequest('http://localhost/api/budget/overview', {
    method, headers: { ...(authenticated ? { cookie: 'credit-dashboard-token=test' } : {}), 'content-type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
beforeEach(() => {
  vi.clearAllMocks(); mocks.auth = { userId: 1, isExample: false }; mocks.owner = 1
  mocks.settings.mockResolvedValue(structuredClone(DEFAULT_RULE_SETTINGS))
  mocks.read.mockResolvedValue({ items: [{ key: 'bill:12' }] })
})
describe('budget overview access and persistence', () => {
  it('requires authentication for reads and writes', async () => {
    expect((await GET(request('GET', undefined, false))).status).toBe(401)
    expect((await PATCH(request('PATCH', { view: 'weekly' }, false))).status).toBe(401)
    expect(mocks.read).not.toHaveBeenCalled()
  })
  it('resolves household data to its owner and exposes read-only status', async () => {
    mocks.owner = 4
    const response = await GET(request())
    expect(mocks.read).toHaveBeenCalledWith(4)
    expect((await response.json()).canEdit).toBe(false)
  })
  it('blocks demo and non-owner writes before touching preferences', async () => {
    mocks.auth.isExample = true
    expect((await PATCH(request('PATCH', { view: 'weekly' }))).status).toBe(403)
    mocks.auth.isExample = false; mocks.owner = 4
    expect((await PATCH(request('PATCH', { view: 'weekly' }))).status).toBe(403)
    expect(mocks.save).not.toHaveBeenCalled()
  })
  it('rejects invalid views, targets, unexpected keys, and malformed assignment IDs', async () => {
    for (const body of [{ view: 'daily' }, { targets: { needs: 50, wants: 20, savings: 20 } },
      { userId: 999, view: 'monthly' }, { assignment: { key: 'bill:0', bucket: 'needs' } },
      { assignment: { key: 'bill:12', bucket: 'other' } }, {}, null]) {
      expect((await PATCH(request('PATCH', body))).status).toBe(400)
    }
    expect(mocks.save).not.toHaveBeenCalled()
  })
  it('rejects assigning an item that does not belong to the resolved budget', async () => {
    expect((await PATCH(request('PATCH', { assignment: { key: 'bill:999', bucket: 'wants' } }))).status).toBe(404)
    expect(mocks.save).not.toHaveBeenCalled()
  })
  it('persists frequency and bucket assignment without changing the original expense', async () => {
    const response = await PATCH(request('PATCH', { view: 'semimonthly', assignment: { key: 'bill:12', bucket: 'savings' } }))
    expect(response.status).toBe(200)
    expect(mocks.save).toHaveBeenCalledWith(1, expect.objectContaining({ view: 'semimonthly', assignments: { 'bill:12': 'savings' } }))
  })
  it('allows a valid custom split and paycheck cadence', async () => {
    expect((await PATCH(request('PATCH', { targets: { needs: 60, wants: 20, savings: 20 }, paycheckFrequency: 'weekly' }))).status).toBe(200)
    expect(mocks.save).toHaveBeenCalledWith(1, expect.objectContaining({ paycheckFrequency: 'weekly', targets: { needs: 60, wants: 20, savings: 20 } }))
  })
})
