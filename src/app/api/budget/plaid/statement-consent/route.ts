import { NextRequest, NextResponse } from 'next/server'
import { CountryCode, Products } from 'plaid'
import { verifyToken } from '@/lib/auth'
import { getPlaidItems } from '@/lib/budget-db'
import { getPlaidConfig, getPlaidClient, requirePlaidConfig } from '@/lib/plaid-client'

export async function POST(request: NextRequest) {
  const token = request.cookies.get('credit-dashboard-token')?.value
  const auth = token ? verifyToken(token) : null
  if (!auth) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (auth.isExample) return NextResponse.json({ error: 'The example account is read-only.' }, { status: 403 })
  try {
    const body = await request.json()
    if (!Number.isSafeInteger(body?.itemId) || body.itemId < 1) return NextResponse.json({ error: 'Select a valid bank connection.' }, { status: 400 })
    const item = (await getPlaidItems(auth.userId)).find(item => item.id === body.itemId)
    if (!item) return NextResponse.json({ error: 'Connection not found.' }, { status: 404 })
    const config = await getPlaidConfig()
    if (!requirePlaidConfig(config)) return NextResponse.json({ error: 'Plaid is not configured.' }, { status: 400 })
    const response = await getPlaidClient(config).linkTokenCreate({
      client_name: 'RETTEEE CreditIntel', language: 'en', country_codes: [CountryCode.Us],
      user: { client_user_id: 'user-' + auth.userId },
      access_token: item.access_token,
      additional_consented_products: [Products.Liabilities],
      ...(process.env.PLAID_REDIRECT_URI ? { redirect_uri: process.env.PLAID_REDIRECT_URI } : {}),
    })
    // This token updates the EXISTING connection. Never exchange it for a new item.
    return NextResponse.json({ link_token: response.data.link_token })
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: 'Select a valid bank connection.' }, { status: 400 })
    return NextResponse.json({ error: 'Unable to open statement permissions for this connection. Your saved dates are unchanged.' }, { status: 502 })
  }
}
