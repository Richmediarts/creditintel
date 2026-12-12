import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
const m=vi.hoisted(()=>({auth:{userId:1,isExample:false},items:vi.fn(),link:vi.fn()}))
vi.mock('@/lib/auth',()=>({verifyToken:()=>m.auth}))
vi.mock('@/lib/budget-db',()=>({getPlaidItems:m.items}))
vi.mock('@/lib/plaid-client',()=>({getPlaidConfig:async()=>({}),requirePlaidConfig:()=>true,getPlaidClient:()=>({linkTokenCreate:m.link})}))
import { POST } from '@/app/api/budget/plaid/statement-consent/route'
const req=(itemId=8,auth=true)=>new NextRequest('http://localhost/api/budget/plaid/statement-consent',{method:'POST',headers:{'content-type':'application/json',...(auth?{cookie:'credit-dashboard-token=test'}:{})},body:JSON.stringify({itemId})})
beforeEach(()=>{vi.clearAllMocks();m.auth={userId:1,isExample:false};m.items.mockResolvedValue([{id:8,access_token:'test-only'}]);m.link.mockResolvedValue({data:{link_token:'link-test-only'}})})
describe('statement-data consent',()=>{
 it('blocks anonymous and demo requests',async()=>{expect((await POST(req(8,false))).status).toBe(401);m.auth.isExample=true;expect((await POST(req())).status).toBe(403);expect(m.link).not.toHaveBeenCalled()})
 it('only opens a connection owned by the authenticated user',async()=>{expect((await POST(req(99))).status).toBe(404);expect(m.items).toHaveBeenCalledWith(1);expect(m.link).not.toHaveBeenCalled()})
 it('uses existing-item update mode with additional consent and no new-item products',async()=>{
  const response=await POST(req());expect(response.status).toBe(200)
  const input=m.link.mock.calls[0][0]
  expect(input.access_token).toBe('test-only');expect(input.additional_consented_products).toEqual(['liabilities']);expect(input.products).toBeUndefined()
  expect(await response.json()).toEqual({link_token:'link-test-only'})
 })
})
