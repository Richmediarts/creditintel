import { describe, expect, it } from 'vitest'
import { cardDate, cardDueInfo, nextCardDueDate } from '@/lib/utils/card-due-dates'
describe('credit card due-date sources', () => {
  it('normalizes all saved calendar formats without UTC date shifts', () => {
    for (const date of ['01/02/2027','1/2/27','2027-01-02','2027-01-02T05:00:00.000Z',new Date('2027-01-02T05:00:00Z')]) expect(cardDate(date)).toBe('2027-01-02')
    for (const date of ['2026-02-30','02/29/2027','garbled','',null,undefined]) expect(cardDate(date)).toBeNull()
  })
  it('shows the next date already recorded by a paid household bill without adding another month', () => {
    const card={due_date:'2026-10-09',household_due_date:'2027-01-09T05:00:00Z',household_paid_date:'2026-12-05'}
    expect(cardDueInfo(card)).toMatchObject({due_date:'2027-01-09',due_date_source:'manual_payment',last_payment_date:'2026-12-05'})
  })
  it('uses verified linked issuer dates ahead of old manual entry', () => {
    expect(cardDueInfo({due_date:'09/01/26',plaid_account_id:'a',plaid_item_id:1,lender_due_date:'2027-01-02',lender_due_checked_at:'2026-12-12',lender_due_status:'synced'})).toMatchObject({due_date:'2027-01-02',due_date_source:'linked'})
  })
  it('does not roll back a paid cycle while the issuer still reports that old cycle', () => {
    expect(cardDueInfo({due_date:'2027-02-02',plaid_account_id:'a',plaid_item_id:1,lender_due_date:'2027-01-02',lender_due_checked_at:'2027-01-01',lender_due_status:'synced',last_manual_paid_due_date:'2027-01-02',last_manual_payment_date:'2027-01-01',manual_due_source:'manual_payment'})).toMatchObject({due_date:'2027-02-02',due_date_source:'manual_payment',awaiting_lender:true})
  })
  it('distinguishes no payment due from a missing or failed linked-date response', () => {
    const c={due_date:'2027-01-02',plaid_account_id:'a',plaid_item_id:1,lender_due_date:null,lender_due_checked_at:'2026-12-12'}
    expect(cardDueInfo({...c,lender_due_status:'synced'})).toMatchObject({due_date:null,due_date_source:'none'})
    expect(cardDueInfo({...c,lender_due_status:'unavailable',lender_due_checked_at:null})).toMatchObject({due_date:'2027-01-02',due_date_source:'manual'})
  })
  it('keeps cached issuer dates visibly separate when a refresh fails', () => {
    expect(cardDueInfo({plaid_account_id:'a',plaid_item_id:1,lender_due_date:'2027-01-02',lender_due_checked_at:'2026-12-11',lender_due_status:'unavailable'})).toMatchObject({due_date:'2027-01-02',due_date_source:'linked_cached'})
  })
  it('does not hide overdue dates or infer payment just because time passed', () => {
    expect(cardDueInfo({due_date:'2026-09-01'}).due_date).toBe('2026-09-01')
    expect(cardDueInfo({}).due_date).toBeNull()
  })
  it('clamps February and preserves the original cycle day for the following month', () => {
    expect(nextCardDueDate('2027-01-31')).toBe('2027-02-28')
    expect(nextCardDueDate('2027-02-28',31)).toBe('2027-03-31')
    expect(nextCardDueDate('2028-01-31')).toBe('2028-02-29')
  })
  it('keeps an explicitly corrected manual date ahead of an older bill payment record', () => {
    expect(cardDueInfo({due_date:'2027-02-03',manual_due_updated_at:'2026-12-12',household_due_date:'2027-01-02',household_paid_date:'2026-12-05'}).due_date).toBe('2027-02-03')
  })
  it('preserves a cached no-payment-due result and honors an explicit manual date removal', () => {
    expect(cardDueInfo({plaid_account_id:'a',plaid_item_id:1,lender_due_date:null,lender_due_checked_at:'2026-12-12',lender_due_status:'unavailable'}).due_date_source).toBe('none_cached')
    expect(cardDueInfo({due_date:'',manual_due_updated_at:'2026-12-12',household_due_date:'2027-01-02',household_paid_date:'2026-12-05'}).due_date).toBeNull()
  })

  it('protects a legacy paid household cycle from an issuer still reporting that paid due date', () => {
    expect(cardDueInfo({due_date:'09/01/26',plaid_account_id:'a',plaid_item_id:1,
      household_due_date:'2027-01-01',household_paid_date:'2026-11-29',
      lender_due_date:'2026-12-01',lender_due_checked_at:'2026-12-12',lender_due_status:'synced'}))
      .toMatchObject({due_date:'2027-01-01',due_date_source:'manual_payment',awaiting_lender:true})
  })

  it('uses an issuer-changed due day instead of an old stored day', () => {
    expect(nextCardDueDate('2027-01-15',1)).toBe('2027-02-15')
    expect(nextCardDueDate('2027-01-31',1)).toBe('2027-02-28')
  })

})
