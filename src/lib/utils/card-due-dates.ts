export type DueSource = 'linked' | 'linked_cached' | 'manual_payment' | 'manual' | 'household_bill' | 'none' | 'none_cached' | 'unknown'
export interface CardDateFields {
  due_date?: unknown; manual_due_source?: string | null; manual_due_updated_at?: unknown
  plaid_account_id?: string | null; plaid_item_id?: number | null
  lender_due_date?: unknown; lender_due_checked_at?: unknown; lender_due_status?: string | null
  lender_last_payment_date?: unknown; lender_last_payment_amount?: number | null
  last_manual_payment_date?: unknown; last_manual_paid_due_date?: unknown; last_manual_payment_amount?: number | null
  household_due_date?: unknown; household_paid_date?: unknown; due_day?: number | null
}
/** Strict calendar dates; also accepts imported MM/DD/YYYY and database Date values. */
export function cardDate(value: unknown): string | null {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : null
  if (typeof value !== 'string' || !value.trim()) return null
  const text = value.trim()
  let match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/)
  if (!match) {
    const us = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/)
    if (!us) return null
    match = [us[0], us[3].length === 2 ? '20' + us[3] : us[3], us[1], us[2]]
  }
  const [year, month, day] = match.slice(1).map(Number)
  if (year < 1900 || year > 9999 || month < 1 || month > 12 || day < 1) return null
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0') : null
}
export function cardCycleDay(date: unknown, dueDay?: number | null): number | null {
  const iso = cardDate(date)
  if (!iso) return null
  const [year,month,day] = iso.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year,month,0)).getUTCDate()
  const validAnchor = Number.isInteger(dueDay) && dueDay! >= 1 && dueDay! <= 31
  // A short-month clamp retains its original day. An actual issuer change
  // to another day takes precedence over the old stored cycle day.
  return validAnchor && (dueDay === day || (day === lastDay && dueDay! > day)) ? dueDay! : day
}
export function nextCardDueDate(date: unknown, dueDay?: number | null): string | null {
  const iso = cardDate(date)
  if (!iso) return null
  const [year, month] = iso.split('-').map(Number)
  const anchor = cardCycleDay(iso,dueDay)!
  const end = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(anchor, end))).toISOString().slice(0, 10)
}
function previousCardDueDate(value: unknown, dueDay?: number | null): string | null {
  const iso = cardDate(value)
  if (!iso) return null
  const [year, month, day] = iso.split('-').map(Number)
  const anchor = Number.isInteger(dueDay) && dueDay! >= 1 && dueDay! <= 31 ? dueDay! : day
  const end = new Date(Date.UTC(year,month - 1,0)).getUTCDate()
  return new Date(Date.UTC(year,month - 2,Math.min(anchor,end))).toISOString().slice(0,10)
}
export function formatCardDate(value: unknown): string {
  const iso = cardDate(value)
  return iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }) : 'Not set'
}
export function cardDueInfo(card: CardDateFields) {
  const manual = cardDate(card.due_date)
  const billDue = cardDate(card.household_due_date)
  const billPaid = cardDate(card.household_paid_date)
  const manualPaid = cardDate(card.last_manual_payment_date)
  const paidCycle = cardDate(card.last_manual_paid_due_date)
  // A paid household bill already holds the NEXT cycle date. Do not advance it again.
  const legacyPayment = !card.manual_due_updated_at && billPaid && billDue
  const fallback = legacyPayment ? billDue : card.manual_due_updated_at ? manual : manual || billDue
  const fallbackSource: DueSource = !fallback ? 'unknown' : legacyPayment || card.manual_due_source === 'manual_payment'
    ? 'manual_payment' : manual ? 'manual' : billDue ? 'household_bill' : 'unknown'
  const linked = !!card.plaid_account_id && !!card.plaid_item_id
  const lender = cardDate(card.lender_due_date)
  const lastPaid = [manualPaid, billPaid, cardDate(card.lender_last_payment_date)].filter((v): v is string => !!v).sort().at(-1) || null
  const checked = cardDate(card.lender_due_checked_at)
  // Legacy bills have a paid date and an already-advanced next date, but no
  // explicit covered-cycle column. Recover just that one paid cycle; never
  // infer payments from today's date, the balance, or arbitrary transactions.
  const legacyCovered = legacyPayment && billDue
    ? previousCardDueDate(billDue,card.due_day || (manual ? Number(manual.slice(8)) : null)) : null
  const covered = paidCycle || legacyCovered
  const manualCoversLenderCycle = lender && fallback && fallback > lender && covered && lender <= covered

  const manualChangedAfterCheck = card.manual_due_updated_at && card.lender_due_checked_at &&
    new Date(String(card.manual_due_updated_at)).getTime() > new Date(String(card.lender_due_checked_at)).getTime()
  if (linked && checked && !lender && !manualChangedAfterCheck) {
    return { due_date: null, due_date_source: (card.lender_due_status === 'synced' ? 'none' : 'none_cached') as DueSource, last_payment_date: lastPaid, awaiting_lender: false }
  }
  if (linked && lender && !manualCoversLenderCycle) {
    return { due_date: lender, due_date_source: (card.lender_due_status === 'synced' ? 'linked' : 'linked_cached') as DueSource, last_payment_date: lastPaid, awaiting_lender: false }
  }
  return { due_date: fallback, due_date_source: fallbackSource, last_payment_date: lastPaid, awaiting_lender: !!manualCoversLenderCycle }
}
export function decorateCardDates<T extends CardDateFields>(card: T) {
  return { ...card, manual_due_date: cardDate(card.due_date), ...cardDueInfo(card) }
}
export function todayEastern(): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const part = (name: string) => parts.find(p => p.type === name)?.value
  return part('year') + '-' + part('month') + '-' + part('day')
}
