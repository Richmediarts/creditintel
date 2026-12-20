import { NextRequest, NextResponse } from 'next/server'
import { verifyToken } from '@/lib/auth'
import { observations, validScore, saveObservation } from '@/lib/score-history'
import { validBillDate } from '@/lib/utils/bill-dates'
import type { Bureau, FicoScores } from '@/types'
import { getDb } from '@/lib/db'

function getAuthUser(request: NextRequest) {
  const token = request.cookies.get('credit-dashboard-token')?.value
  if (!token) return null
  return verifyToken(token)
}

export async function GET(request: NextRequest) {
  const auth = getAuthUser(request)
  if (!auth) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const db = getDb()
  const rows = await db.prepare(`
    SELECT bureau, score, to_char(date_updated,'YYYY-MM-DD') AS day, history
    FROM fico_scores WHERE user_id = ?
  `).all(auth.userId) as {bureau:Bureau, score:number|null, day:string|null, history:Record<string,number>}[]
  const scores: FicoScores = {}
  for (const r of rows) {
    scores[r.bureau] = { score: r.score, dateUpdated: r.score != null && r.day ? r.day + 'T12:00:00' : null, history: observations(r.history,r.day,r.score) }
  }

  return NextResponse.json({ scores })
}

export async function POST(request: NextRequest) {
  const auth = getAuthUser(request)
  if (!auth) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  try {
    const today = new Date().toISOString().slice(0,10)
    const { bureau, score, day = today } = await request.json()
    // Allow tomorrow UTC only when it is already today in the easternmost time zone.
    const lastDay = new Date(Date.now()+14*3600000).toISOString().slice(0,10)
    if (!['Experian','Equifax','TransUnion'].includes(bureau) ||
        (score !== null && !validScore(score)) || !validBillDate(day) || day > lastDay) {
      return NextResponse.json({ error: 'Check the bureau, score and observation date.' }, { status: 400 })
    }
    await getDb().prepare(saveObservation).run(auth.userId, bureau, score, day)
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: 'Failed to save score' }, { status: 500 })
  }
}
