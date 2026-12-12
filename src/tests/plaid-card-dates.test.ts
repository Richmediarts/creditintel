import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlaidApi } from 'plaid'
const m=vi.hoisted(()=>({all:vi.fn(),run:vi.fn(),apply:vi.fn(),liabilities:vi.fn()}))
vi.mock('@/lib/db',()=>({getDb:()=>({prepare:()=>({all:m.all,run:m.run})})}))
vi.mock('@/lib/credit-card-dates',()=>({applyLenderCardDates:m.apply}))
import { syncItemCardDates } from '@/lib/plaid-card-dates'
const client={liabilitiesGet:m.liabilities} as unknown as Pick<PlaidApi,'liabilitiesGet'>
const item={id:8,access_token:'test-only'}
beforeEach(()=>{vi.clearAllMocks();m.all.mockResolvedValue([{id:3,plaid_account_id:'card-a'}]);m.liabilities.mockResolvedValue({data:{liabilities:{credit:[{account_id:'card-a',next_payment_due_date:'2027-01-02',last_payment_date:'2026-12-01',last_payment_amount:35}]}}})})
describe('linked statement refresh',()=>{
 it('matches statements by actual linked account id and scopes writes to the owner',async()=>{
  const result=await syncItemCardDates(client,1,item,true)
  expect(result.updated).toBe(1)
  expect(m.apply).toHaveBeenCalledWith(1,3,{dueDate:'2027-01-02',lastPaymentDate:'2026-12-01',lastPaymentAmount:35})
  expect(m.liabilities).toHaveBeenCalledWith({access_token:'test-only',options:{account_ids:['card-a']}})
  expect(m.all).toHaveBeenCalledWith(1,8)
 })
 it('does not assign another card statement to a local card',async()=>{
  m.liabilities.mockResolvedValue({data:{liabilities:{credit:[{account_id:'other',next_payment_due_date:'2027-01-09'}]}}})
  expect((await syncItemCardDates(client,1,item,true)).status).toBe('partial')
  expect(m.apply).not.toHaveBeenCalled()
 })
 it('preserves dates and balance on unsupported-product or connection errors',async()=>{
  m.liabilities.mockRejectedValue({response:{data:{error_code:'PRODUCT_NOT_SUPPORTED'}}})
  expect((await syncItemCardDates(client,1,item,true)).status).toBe('unavailable')
  expect(m.apply).not.toHaveBeenCalled()
  expect(m.run.mock.calls[0]).toEqual(['unavailable',1,8])
 })
 it('keeps nullable no-payment-due distinct from a missing account',async()=>{
  m.liabilities.mockResolvedValue({data:{liabilities:{credit:[{account_id:'card-a',next_payment_due_date:null}]}}})
  await syncItemCardDates(client,1,item,true)
  expect(m.apply).toHaveBeenCalledWith(1,3,expect.objectContaining({dueDate:null}))
 })
 it('avoids automatic repeat checks within six hours, but permits a forced refresh',async()=>{
  m.all.mockResolvedValue([{id:3,plaid_account_id:'card-a',lender_due_attempted_at:new Date()}])
  expect((await syncItemCardDates(client,1,item)).status).toBe('cached')
  expect(m.liabilities).not.toHaveBeenCalled()
  await syncItemCardDates(client,1,item,true)
  expect(m.liabilities).toHaveBeenCalledOnce()
 })
 it('identifies missing statement consent instead of calling it a generic sync failure',async()=>{
  m.liabilities.mockRejectedValue({response:{data:{error_code:'ADDITIONAL_CONSENT_REQUIRED'}}})
  expect((await syncItemCardDates(client,1,item,true)).status).toBe('requires_consent')
  expect(m.apply).not.toHaveBeenCalled()
 })

})
