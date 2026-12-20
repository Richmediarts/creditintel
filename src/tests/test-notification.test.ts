import { expect, it, vi, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '../app/api/card-push/route'

const get=vi.hoisted(()=>vi.fn())
vi.mock('@/lib/auth',()=>({verifyToken:(token:string)=>token==='test'?{userId:42}:null}))
vi.mock('@/lib/db',()=>({getDb:()=>({prepare:()=>({get})})}))
const device={endpoint:'https://fcm.googleapis.com/test',keys:{auth:'a'.repeat(22),p256dh:'b'.repeat(87)}}
function request(token='test',origin='https://example.com',endpoint=device.endpoint){
  vi.stubEnv('VAPID_PUBLIC_KEY','test')
  return POST(new NextRequest('https://example.com/api/card-push',{
    method:'POST',headers:{origin,cookie:'credit-dashboard-token='+token},
    body:JSON.stringify({action:'test',device:{...device,endpoint}})
  }))
}
afterEach(()=>{get.mockReset();vi.unstubAllEnvs()})
it('limits test requests to this account and exact subscription',async()=>{
  get.mockResolvedValueOnce({test_status:'queued'})
  expect((await request()).status).toBe(202)
  expect(get).toHaveBeenCalledWith(device.endpoint,42,JSON.stringify(device.keys))
})
it('rejects unknown subscriptions and rate limits recent tests',async()=>{
  get.mockResolvedValueOnce(null).mockResolvedValueOnce(null)
  expect((await request()).status).toBe(404)
  get.mockResolvedValueOnce(null).mockResolvedValueOnce({})
  expect((await request()).status).toBe(429)
})
it('rejects unauthenticated, cross-site and invalid targets before enqueueing',async()=>{
  expect((await request('bad')).status).toBe(403)
  expect((await request('test','https://other.example')).status).toBe(403)
  expect((await request('test','https://example.com','https://localhost/test')).status).toBe(400)
  expect(get).not.toHaveBeenCalled()
})
