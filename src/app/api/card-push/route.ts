import { NextRequest, NextResponse } from 'next/server'
import { verifyToken } from '@/lib/auth'
import { getDb } from '@/lib/db'
import { validDevice } from '@/lib/card-push'

export async function POST(request:NextRequest) {
  const auth = verifyToken(request.cookies.get('credit-dashboard-token')?.value || '')
  if (!auth || auth.isExample) return NextResponse.json({error:'Sign in required'},{status:403})
  if (request.headers.get('origin') !== request.nextUrl.origin) return new NextResponse(null,{status:403})
  const body = await request.json().catch(()=>null)
  const device = body?.device
  const publicKey = process.env.VAPID_PUBLIC_KEY
  if (!publicKey) return new NextResponse(null,{status:503})
  if (body?.action==='status' && !device) return NextResponse.json({publicKey,enabled:false})
  if (!validDevice(device)) return new NextResponse(null,{status:400})
  const db = getDb()
  const keys=JSON.stringify({auth:device.keys.auth,p256dh:device.keys.p256dh})
  const params=[device.endpoint,auth.userId,keys]
  if (body.action==='status') {
    const row=await db.prepare('SELECT 1 FROM card_push_devices WHERE endpoint=? AND user_id=? AND keys_json=?').get(...params)
    return NextResponse.json({publicKey,enabled:!!row})
  }
  if (body.action==='enable') {
    const result=await db.prepare(`
      INSERT INTO card_push_devices(endpoint,user_id,keys_json) VALUES(?,?,?)
      ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,
        last_sent_day=CASE WHEN card_push_devices.user_id=excluded.user_id THEN card_push_devices.last_sent_day END
      WHERE card_push_devices.keys_json=excluded.keys_json
    `).run(...params)
    return NextResponse.json({enabled:!!result.changes},{status:result.changes?200:409})
  }
  if (body.action==='disable') {
    await db.prepare('DELETE FROM card_push_devices WHERE endpoint=? AND user_id=? AND keys_json=?').run(...params)
    return NextResponse.json({enabled:false})
  }
  return new NextResponse(null,{status:400})
}
