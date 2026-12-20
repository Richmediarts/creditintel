import { reportFico } from '@/lib/parsers/reportFico'
import { importObservation } from '@/lib/score-history'
import { NextRequest, NextResponse } from 'next/server'
import { verifyToken } from '@/lib/auth'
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
  const rows = (await db.prepare('SELECT bureau, data, previous_data FROM reports WHERE user_id = ?').all(auth.userId)) as { bureau: string, data: string, previous_data: string | null }[]

  // Expose only comparison fields, never the previous document.
  const previousBalances: Record<string, { date: string, balance: number }> = {}
  for (const row of rows) {
    if (!row.previous_data) continue
    try {
      const old = JSON.parse(row.previous_data)
      if (old.bureau === row.bureau && typeof old.personalInfo?.reportDate === 'string' && Number.isFinite(old.summary?.totalBalance)) {
        previousBalances[row.bureau] = { date: old.personalInfo.reportDate, balance: old.summary.totalBalance }
      }
    } catch {
      // An unreadable older version must not hide the current report.
    }
  }
  const reports = rows.map(r => {
    try {
      return JSON.parse(r.data)
    } catch {
      return null
    }
  }).filter(Boolean)

  if (reports.length !== rows.length) return NextResponse.json({ error: "Unreadable saved report" }, { status: 500 })
  return NextResponse.json({ reports, previousBalances, restorable: rows.filter(r => r.previous_data).map(r => r.bureau) })
}

export async function POST(request: NextRequest) {
  const auth = getAuthUser(request)
  if (!auth) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  try {
    const { bureau, data, replace, skipScore } = await request.json()
    if (!['Experian', 'Equifax', 'TransUnion'].includes(bureau) || data?.bureau !== bureau || !Array.isArray(data.accounts) || !data.accounts.length || !data.summary) {
      return NextResponse.json({ error: 'Bureau and data required' }, { status: 400 })
    }

    const db = getDb()
    const saveReport = `
      INSERT INTO reports (user_id, bureau, data, updated_at)
      VALUES (?, ?, ?, NOW())
      ON CONFLICT(user_id, bureau) DO UPDATE SET previous_data = reports.data, data = excluded.data, updated_at = NOW() WHERE ? = TRUE
    `
    const args = [auth.userId, bureau, JSON.stringify(data), replace === true]
    const point = skipScore ? null : reportFico(data)
    if (point) {
      const row = await db.prepare(`
        WITH saved AS (${saveReport} RETURNING user_id, bureau),
        imported AS (${importObservation} RETURNING bureau)
        SELECT EXISTS(SELECT FROM saved) AS saved, EXISTS(SELECT FROM imported) AS imported
      `).get(...args,point.score,point.day)
      if (!row?.saved) return NextResponse.json({ error: 'Report exists. Reload and confirm replacement.' }, { status: 409 })
      return NextResponse.json({ success:true, fico:{ ...point, imported:row.imported } })
    }
    const result = await db.prepare(saveReport).run(...args)
    if (!result.changes) return NextResponse.json({ error: 'Report exists. Reload and confirm replacement.' }, { status: 409 })

    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: 'Failed to save report' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const auth = getAuthUser(request)
  if (!auth) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const bureau = request.nextUrl.searchParams.get('bureau')
  if (!bureau) {
    return NextResponse.json({ error: 'Bureau parameter required' }, { status: 400 })
  }

  const db = getDb()
  await db.prepare('DELETE FROM reports WHERE user_id = ? AND bureau = ?').run(auth.userId, bureau)

  return NextResponse.json({ success: true })
}

export async function PATCH(request: NextRequest) {
  const auth = getAuthUser(request)
  if (!auth) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const bureau = request.nextUrl.searchParams.get('bureau')
  const result = await getDb().prepare(
    'UPDATE reports SET data = previous_data, previous_data = data, updated_at = NOW() WHERE user_id = ? AND bureau = ? AND previous_data IS NOT NULL'
  ).run(auth.userId, bureau)
  return NextResponse.json({ success: !!result.changes }, { status: result.changes ? 200 : 409 })
}
