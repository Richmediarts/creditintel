import { NextRequest, NextResponse } from 'next/server'
import { verifyToken } from '@/lib/auth'
import { getPlaidItems } from '@/lib/budget-db'
import { getPlaidConfig, getPlaidClient, requirePlaidConfig } from '@/lib/plaid-client'
import { syncItemCardDates } from '@/lib/plaid-card-dates'

export async function POST(request: NextRequest) {
  const token = request.cookies.get('credit-dashboard-token')?.value
  const auth = token ? verifyToken(token) : null
  if (!auth) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (auth.isExample) return NextResponse.json({ error: 'The example account is read-only.' }, { status: 403 })
  const config = await getPlaidConfig()
  if (!requirePlaidConfig(config)) return NextResponse.json({ error: 'Plaid is not configured. Manual payment dates remain available.' }, { status: 400 })
  try {
    const client = getPlaidClient(config)
    const body = await request.json().catch(() => ({}))
    if (body.itemId !== undefined && (!Number.isSafeInteger(body.itemId) || body.itemId < 1)) return NextResponse.json({ error: 'Select a valid bank connection.' }, { status: 400 })
    const owned = await getPlaidItems(auth.userId)
    const items = body.itemId === undefined ? owned : owned.filter(item => item.id === body.itemId)
    if (body.itemId !== undefined && !items.length) return NextResponse.json({ error: 'Connection not found.' }, { status: 404 })
    const results = []
    for (const item of items) results.push({ itemId: item.id, item: item.institution_name, ...await syncItemCardDates(client,auth.userId,item,body.force === true) })
    return NextResponse.json({ success: true, results })
  } catch {
    return NextResponse.json({ error: 'Unable to check linked statement dates.' }, { status: 500 })
  }
}
