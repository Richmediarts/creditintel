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
    const items = await getPlaidItems(auth.userId)
    const results = []
    for (const item of items) results.push({ item: item.institution_name, ...await syncItemCardDates(client,auth.userId,item) })
    return NextResponse.json({ success: true, results })
  } catch {
    return NextResponse.json({ error: 'Unable to check linked statement dates.' }, { status: 500 })
  }
}
