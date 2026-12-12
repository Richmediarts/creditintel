import { NextRequest, NextResponse } from 'next/server'
import { verifyToken } from '@/lib/auth'
import { getCreditCard } from '@/lib/budget-db'
import { CardPaymentConflict, recordCardPayment } from '@/lib/credit-card-dates'
import { cardDate, todayEastern } from '@/lib/utils/card-due-dates'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.cookies.get('credit-dashboard-token')?.value
  const auth = token ? verifyToken(token) : null
  if (!auth) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (auth.isExample) return NextResponse.json({ error: 'The example account is read-only.' }, { status: 403 })
  try {
    const { id } = await params
    const cardId = Number(id)
    if (!Number.isSafeInteger(cardId) || cardId < 1) return NextResponse.json({ error: 'Invalid card.' }, { status: 400 })
    const body = await request.json()
    if (!body || typeof body.paidDate !== 'string' || typeof body.coveredDueDate !== 'string' || body.coversCycle !== true || cardDate(body.paidDate) !== body.paidDate ||
      cardDate(body.coveredDueDate) !== body.coveredDueDate || body.paidDate > todayEastern() ||
      (body.nextDueDate !== undefined && (typeof body.nextDueDate !== 'string' || cardDate(body.nextDueDate) !== body.nextDueDate || body.nextDueDate <= body.coveredDueDate)) ||
      (body.amount !== undefined && body.amount !== null && (typeof body.amount !== 'number' || !Number.isFinite(body.amount) || body.amount <= 0))) {
      return NextResponse.json({ error: 'Enter valid payment dates and confirm that this billing cycle is covered. Partial payments must not advance the due date.' }, { status: 400 })
    }
    if (!await getCreditCard(auth.userId,cardId)) return NextResponse.json({ error: 'Card not found.' }, { status: 404 })
    const result = await recordCardPayment(auth.userId,cardId,body)
    return NextResponse.json({ success: true, ...result, card: await getCreditCard(auth.userId,cardId) })
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: 'Send valid payment details.' }, { status: 400 })
    if (error instanceof CardPaymentConflict) return NextResponse.json({ error: error.message }, { status: 409 })
    console.error('record card payment failed', error)
    return NextResponse.json({ error: 'Unable to record the payment.' }, { status: 500 })
  }
}
