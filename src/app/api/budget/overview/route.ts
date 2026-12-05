import { NextRequest, NextResponse } from 'next/server'
import { verifyToken } from '@/lib/auth'
import { resolveBudgetUserId } from '@/lib/household-db'
import { getRulePlan, getRuleSettings, saveRuleSettings } from '@/lib/budget-overview-data'
import { isBudgetView, isBucket, validTargets } from '@/lib/utils/budget-overview'

function authenticate(request: NextRequest) {
  const token = request.cookies.get('credit-dashboard-token')?.value
  return token ? verifyToken(token) : null
}
export async function GET(request: NextRequest) {
  const auth = authenticate(request)
  if (!auth) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  try {
    const ownerId = await resolveBudgetUserId(auth.userId)
    const plan = await getRulePlan(ownerId)
    return NextResponse.json({ plan, canEdit: !auth.isExample && ownerId === auth.userId })
  } catch (error) {
    console.error('budget overview GET', error)
    return NextResponse.json({ error: 'Unable to load your budget. Please try again.' }, { status: 500 })
  }
}
export async function PATCH(request: NextRequest) {
  const auth = authenticate(request)
  if (!auth) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (auth.isExample) return NextResponse.json({ error: 'The demo is read-only.' }, { status: 403 })
  try {
    const ownerId = await resolveBudgetUserId(auth.userId)
    if (ownerId !== auth.userId) return NextResponse.json({ error: 'Only the budget owner can change the household plan.' }, { status: 403 })
    const body = await request.json()
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length === 0 ||
      Object.keys(body).some(key => !['view', 'paycheckFrequency', 'targets', 'assignment'].includes(key)) ||
      (body.view !== undefined && !isBudgetView(body.view)) ||
      (body.paycheckFrequency !== undefined && !isBudgetView(body.paycheckFrequency)) ||
      (body.targets !== undefined && !validTargets(body.targets)) ||
      (body.assignment !== undefined && (!body.assignment || typeof body.assignment.key !== 'string' ||
        !/^(bill|reserve):[1-9]\d*$/.test(body.assignment.key) || !isBucket(body.assignment.bucket)))) {
      return NextResponse.json({ error: 'Choose valid settings. Needs, Wants, and Savings must total 100%.' }, { status: 400 })
    }
    const settings = await getRuleSettings(ownerId)
    if (body.assignment) {
      const plan = await getRulePlan(ownerId)
      if (!plan.items.some(item => item.key === body.assignment.key)) {
        return NextResponse.json({ error: 'This recurring item was not found in your budget.' }, { status: 404 })
      }
      settings.assignments[body.assignment.key] = body.assignment.bucket
    }
    if (body.view !== undefined) settings.view = body.view
    if (body.paycheckFrequency !== undefined) settings.paycheckFrequency = body.paycheckFrequency
    if (body.targets !== undefined) settings.targets = body.targets
    await saveRuleSettings(ownerId, settings)
    return NextResponse.json({ plan: await getRulePlan(ownerId), canEdit: true })
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: 'Send valid budget settings.' }, { status: 400 })
    console.error('budget overview PATCH', error)
    return NextResponse.json({ error: 'Unable to save your budget settings. Please try again.' }, { status: 500 })
  }
}
