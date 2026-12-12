import { beforeEach, describe, expect, it, vi } from 'vitest'
const m=vi.hoisted(()=>({query:vi.fn(),release:vi.fn(),ensure:vi.fn()}))
vi.mock('@vercel/postgres',()=>({sql:{connect:async()=>({query:m.query,release:m.release})}}))
vi.mock('@/lib/db',()=>({ensureSchema:m.ensure}))
import { applyLenderCardDates, CardPaymentConflict, recordCardPayment } from '@/lib/credit-card-dates'
beforeEach(()=>{vi.clearAllMocks()})
const setup=(card:Record<string,unknown>={},bill:Record<string,unknown>|null={id:12,due_date:'2027-01-31',paid_date:null})=>{
 m.query.mockImplementation(async(sql:string)=>{
  if(sql.startsWith('SELECT * FROM budget_credit_cards'))return{rows:[{id:3,name:'Card',due_date:'2027-01-31',...card}]}
  if(sql.startsWith('SELECT id,due_date,paid_date'))return{rows:bill?[bill]:[]}
  return{rows:[]}
 })
}
describe('recorded credit card cycles',()=>{
 it('updates card and canonical bill atomically without changing balance or bill amount',async()=>{
  setup()
  expect(await recordCardPayment(1,3,{paidDate:'2027-01-25',coveredDueDate:'2027-01-31',amount:40})).toMatchObject({nextDueDate:'2027-02-28',alreadyRecorded:false})
  const writes=m.query.mock.calls.filter(([q])=>q.startsWith('UPDATE'))
  expect(writes).toHaveLength(2)
  expect(writes[0][1]).toEqual(['2027-02-28','2027-01-25','2027-01-31',40,31,1,3])
  expect(writes.map(([q])=>q).join(' ')).not.toContain('current_balance')
  expect(m.query).toHaveBeenCalledWith('COMMIT');expect(m.release).toHaveBeenCalledOnce()
 })
 it('makes repeated submissions for the same paid cycle idempotent',async()=>{
  setup({due_date:'2027-02-28',last_manual_paid_due_date:'2027-01-31'})
  expect((await recordCardPayment(1,3,{paidDate:'2027-01-25',coveredDueDate:'2027-01-31'})).alreadyRecorded).toBe(true)
  expect(m.query.mock.calls.filter(([q])=>q.startsWith('UPDATE'))).toHaveLength(0)
 })
 it('rejects a stale cycle and rolls back instead of advancing a different bill',async()=>{
  setup({due_date:'2027-02-28',manual_due_updated_at:'2027-01-25'})
  await expect(recordCardPayment(1,3,{paidDate:'2027-01-25',coveredDueDate:'2027-01-31'})).rejects.toBeInstanceOf(CardPaymentConflict)
  expect(m.query).toHaveBeenCalledWith('ROLLBACK')
  expect(m.query.mock.calls.filter(([q])=>q.startsWith('UPDATE'))).toHaveLength(0)
 })
 it('never updates one-time extra payments when storing issuer due dates',async()=>{
  setup({plaid_account_id:'a',plaid_item_id:1})
  await applyLenderCardDates(1,3,{dueDate:'2027-02-28'})
  const update=m.query.mock.calls.find(([q])=>q.startsWith('UPDATE budget_bills'))!
  expect(update[1]).toEqual(['2027-02-28','confirmed',1,12])
  expect(update[0]).not.toContain('is_paid')
  expect(update[0]).not.toContain('paid_date')
 })
 it('does not overwrite a manually paid cycle with an unadvanced linked statement',async()=>{
  setup({due_date:'2027-02-28',manual_due_source:'manual_payment',last_manual_paid_due_date:'2027-01-31'}, {id:12,due_date:'2027-02-28',paid_date:'2027-01-25'})
  await applyLenderCardDates(1,3,{dueDate:'2027-01-31'})
  expect(m.query.mock.calls.find(([q])=>q.startsWith('UPDATE budget_bills'))![1][0]).toBe('2027-02-28')
 })
 it('handles issuer no-payment-due without writing NULL into the legacy NOT NULL bill date',async()=>{
  setup({plaid_account_id:'a',plaid_item_id:1})
  await applyLenderCardDates(1,3,{dueDate:null})
  const write=m.query.mock.calls.find(([q])=>q.startsWith('UPDATE budget_bills'))!
  expect(write[0]).toContain("due_date_status='missing'")
  expect(write[0]).not.toContain('due_date=')
  expect(write[1]).toEqual([1,12])
 })

 it('keeps an existing manually paid household cycle ahead of a lagging issuer date',async()=>{
  setup({due_date:'2026-10-09',plaid_account_id:'a',plaid_item_id:1}, {id:12,due_date:'2027-01-09',paid_date:'2026-12-05'})
  await applyLenderCardDates(1,3,{dueDate:'2026-12-09'})
  expect(m.query.mock.calls.find(([q])=>q.startsWith('UPDATE budget_bills'))![1][0]).toBe('2027-01-09')
 })

})
