'use client'

import { useState, type FormEvent } from 'react'
import { PlaidStatementConsent } from '@/components/budget/PlaidStatementConsent'
import { CalendarDays, Check, X } from 'lucide-react'
import { cardDate, formatCardDate, nextCardDueDate, todayEastern } from '@/lib/utils/card-due-dates'

export interface DueCard {
  id: number; name: string; due_date: string | null; due_day?: number | null
  due_date_source?: string; last_payment_date?: string | null
  lender_due_checked_at?: string | null; lender_due_status?: string | null
  plaid_account_id?: string | null; plaid_item_id?: number | null; awaiting_lender?: boolean
}
const sources: Record<string,string> = {
  linked: 'From linked issuer', linked_cached: 'Last linked statement',
  manual_payment: 'From recorded payment', manual: 'Manually entered',
  household_bill: 'From household bill', none: 'Issuer reports no payment due', none_cached: 'Last issuer check reported no payment due', unknown: 'Due date needed',
}
export function CardDueDetails({ card, onSaved, readOnly }: { card: DueCard; onSaved: () => Promise<void>; readOnly: boolean }) {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState({ paidDate: '', coveredDueDate: '', nextDueDate: '', amount: '', coversCycle: false })
  const start = () => {
    const due = cardDate(card.due_date) || ''
    setForm({ paidDate: todayEastern(), coveredDueDate: due, nextDueDate: nextCardDueDate(due,card.due_day) || '', amount: '', coversCycle: false })
    setError(''); setNotice(''); setOpen(!open)
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setSaving(true)
    try {
      const response = await fetch('/api/budget/credit-cards/' + card.id + '/payment', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, amount: form.amount ? Number(form.amount) : undefined }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Unable to record this paid cycle.')
      await onSaved()
      setOpen(false)
      setNotice(data.alreadyRecorded ? 'This cycle was already recorded; the date was not advanced again.' : 'Payment recorded. Next due: ' + formatCardDate(data.nextDueDate) + '.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to record the payment.') }
    finally { setSaving(false) }
  }
  const linked = !!card.plaid_account_id && !!card.plaid_item_id
  const input = 'w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white'
  return <section className="mt-3 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-sm text-slate-800 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" aria-label={'Payment dates for ' + card.name}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0"><p className="flex items-center gap-1.5 font-semibold"><CalendarDays size={16} className="shrink-0" />{card.due_date ? 'Next due: ' + formatCardDate(card.due_date) : card.due_date_source?.startsWith('none') ? 'No payment due reported' : 'Due date not set'}</p>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{sources[card.due_date_source || 'unknown'] || 'Manually entered'}{card.lender_due_checked_at && ['linked','linked_cached','none','none_cached'].includes(card.due_date_source || '') ? ' · Checked ' + formatCardDate(card.lender_due_checked_at) : ''}</p>
        {card.last_payment_date && <p className="mt-1 text-xs">Last recorded payment: {formatCardDate(card.last_payment_date)}</p>}
      </div>
      {!readOnly && <button type="button" onClick={start} disabled={saving} aria-expanded={open} className="min-h-11 rounded-lg border border-blue-300 bg-white px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-600 dark:bg-slate-800 dark:text-blue-200">{open ? 'Cancel' : 'Record payment'}</button>}
    </div>
    {card.awaiting_lender && <p className="mt-2 text-xs leading-relaxed">Your recorded payment covers the issuer&apos;s last reported cycle. Showing the next recorded due date until the issuer reports a new one.</p>}
    {linked && card.due_date_source !== 'linked' && card.due_date_source !== 'none' && !card.awaiting_lender && <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{card.lender_due_status === 'reconnect' ? 'Reconnect this account to check issuer dates.' : card.lender_due_status ? 'The link is not providing a current statement due date. The last known or manually recorded date is shown.' : 'Checking linked statement dates. If the issuer does not provide them, your recorded date stays visible.'}</p>}
    {linked && !readOnly && ['requires_consent','unavailable','reconnect'].includes(card.lender_due_status || '') && <PlaidStatementConsent itemId={card.plaid_item_id!} onUpdated={onSaved} />}
    {notice && <p role="status" className="mt-2 text-xs text-emerald-800 dark:text-emerald-300">{notice}</p>}
    {open && <form onSubmit={submit} className="mt-3 space-y-3 border-t border-blue-200 pt-3 dark:border-slate-600">
      <p className="text-xs leading-relaxed">Record a payment you already made. This does not send money or change the card balance. Only advance a cycle after its required payment is covered.</p>
      <fieldset disabled={saving} className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="min-w-0 text-xs font-medium">Payment date<input type="date" required max={todayEastern()} value={form.paidDate} onChange={event => setForm({ ...form, paidDate: event.target.value })} className={input} /></label>
          <label className="min-w-0 text-xs font-medium">Billing cycle due date<input type="date" required value={form.coveredDueDate} onChange={event => setForm({ ...form, coveredDueDate: event.target.value, nextDueDate: nextCardDueDate(event.target.value,card.due_day) || '' })} className={input} /></label>
          <label className="min-w-0 text-xs font-medium">Next due date<input type="date" required min={form.coveredDueDate || undefined} value={form.nextDueDate} onChange={event => setForm({ ...form, nextDueDate: event.target.value })} className={input} /></label>
          <label className="min-w-0 text-xs font-medium">Payment amount (optional)<input type="number" step="0.01" min="0.01" value={form.amount} onChange={event => setForm({ ...form, amount: event.target.value })} className={input} placeholder="Amount already paid" /></label>
        </div>
        <label className="flex items-start gap-2 text-xs leading-relaxed"><input type="checkbox" required checked={form.coversCycle} onChange={event => setForm({ ...form, coversCycle: event.target.checked })} className="mt-1 h-4 w-4 shrink-0" /><span>This payment covers the required payment for this billing cycle. A partial payment alone should not advance the due date.</span></label>
        <div className="flex flex-wrap gap-2"><button type="submit" className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"><Check size={16} />{saving ? 'Recording…' : 'Record paid cycle'}</button><button type="button" onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center gap-1 px-3 py-2 text-sm"><X size={16} />Cancel</button></div>
      </fieldset>
    </form>}
    {error && <p role="alert" className="mt-2 text-xs text-red-800 dark:text-red-300">{error}</p>}
  </section>
}
