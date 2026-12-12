import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
const m=vi.hoisted(()=>({auth:{userId:1,isExample:false},card:vi.fn(),record:vi.fn()}))
vi.mock('@/lib/auth',()=>({verifyToken:()=>m.auth}))
vi.mock('@/lib/budget-db',()=>({getCreditCard:m.card}))
vi.mock('@/lib/credit-card-dates',()=>({recordCardPayment:m.record,CardPaymentConflict:class extends Error{}}))
import { POST } from '@/app/api/budget/credit-cards/[id]/payment/route'
const body={paidDate:'2026-12-01',coveredDueDate:'2026-12-02',nextDueDate:'2027-01-02',coversCycle:true}
const req=(data:unknown=body,auth=true)=>new NextRequest('http://localhost/api/budget/credit-cards/3/payment',{method:'POST',headers:{'content-type':'application/json',...(auth?{cookie:'credit-dashboard-token=test'}:{})},body:JSON.stringify(data)})
const params={params:Promise.resolve({id:'3'})}
beforeEach(()=>{vi.clearAllMocks();m.auth={userId:1,isExample:false};m.card.mockResolvedValue({id:3});m.record.mockResolvedValue({nextDueDate:'2027-01-02'})})
describe('card payment authorization and validation',()=>{
 it('blocks anonymous and demo payment records',async()=>{
  expect((await POST(req(body,false),params)).status).toBe(401)
  m.auth.isExample=true;expect((await POST(req(),params)).status).toBe(403)
  expect(m.record).not.toHaveBeenCalled()
 })
 it('requires an explicit fully covered cycle and valid nonfuture payment dates',async()=>{
  for(const data of [{...body,coversCycle:false},{...body,paidDate:null},{...body,paidDate:'2999-01-01'},{...body,nextDueDate:'2026-11-02'},{...body,amount:-20}]){
   expect((await POST(req(data),params)).status).toBe(400)
  }
  expect(m.record).not.toHaveBeenCalled()
 })
 it('does not write a card belonging to another user',async()=>{
  m.card.mockResolvedValue(null);expect((await POST(req(),params)).status).toBe(404);expect(m.record).not.toHaveBeenCalled()
 })
 it('passes only the authenticated user and selected card to the recorder',async()=>{
  expect((await POST(req(),params)).status).toBe(200)
  expect(m.record).toHaveBeenCalledWith(1,3,body)
 })
})
