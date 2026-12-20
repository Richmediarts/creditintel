'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Bell, ChevronDown } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { todayEastern, formatCardDate } from '@/lib/utils/card-due-dates'
import { dueCards, type ReminderCard } from '@/lib/utils/card-reminders'

export function DashboardCardReminders() {
  const [cards,setCards] = useState<ReminderCard[]>([])
  const [failed,setFailed] = useState(false)
  useEffect(() => {
    let controller: AbortController | undefined
    async function refresh() {
      controller?.abort()
      const request = new AbortController()
      controller = request
      try {
        const res = await fetch('/api/budget/credit-cards',{cache:'no-store',signal:request.signal})
        if (!res.ok) throw new Error()
        const data = await res.json()
        if (!Array.isArray(data.cards)) throw new Error()
        if (!request.signal.aborted) { setCards(data.cards); setFailed(false) }
      } catch {
        if (!request.signal.aborted) setFailed(true)
      }
    }
    void refresh()
    window.addEventListener('focus',refresh)
    const timer = window.setInterval(() => { if (!document.hidden) void refresh() }, 300000)
    return () => {
      controller?.abort()
      window.removeEventListener('focus',refresh)
      window.clearInterval(timer)
    }
  },[])
  if (failed) return <p role="status" className="mb-4 text-sm">Card reminders unavailable. <Link className="underline" href="/budget/credit-cards">Check credit cards</Link></p>
  return <CardReminders cards={cards}/>
}

export function CardReminders({cards}: {cards: ReminderCard[]}) {
  const { user } = useAuth()
  const [today,setToday] = useState(todayEastern)
  const [all,setAll] = useState(false)
  const [hidden,setHidden] = useState('')
  const key = 'card-reminders:'+user?.id
  useEffect(() => {
    const update = () => {
      setToday(todayEastern())
      try { setHidden(localStorage.getItem(key) || '') } catch { /* Storage is optional. */ }
    }
    update()
    window.addEventListener('focus',update)
    const timer = window.setInterval(update,60000)
    return () => { window.clearInterval(timer); window.removeEventListener('focus',update) }
  },[key])
  const items = dueCards(cards,today)
  if (!items.length) return null
  const signature = today+'|'+items.map(({card,day}) => card.id+'-'+day).join(',')
  const folded = hidden === signature
  function toggle() {
    const value = folded ? '' : signature
    setHidden(value)
    try { localStorage.setItem(key,value) } catch { /* Keep the in-memory preference. */ }
  }
  const urgent = items.filter(item=>item.days<=0).length
  return <section aria-label="Credit card reminders" className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2 text-slate-950 dark:border-amber-700 dark:bg-slate-900 dark:text-white [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-x-4">
      <h2 className="flex items-center gap-2 font-semibold">
        <Bell className="shrink-0 text-amber-700 dark:text-amber-300" size={19}/>
        {items.length} {items.length===1?'card reminder':'card reminders'}
      </h2>
      <button type="button" onClick={toggle} aria-expanded={!folded} className="flex min-h-11 items-center gap-1 text-sm font-medium underline">
        {folded?'Show cards':'Collapse for today'}<ChevronDown size={16} className={folded?'':'rotate-180'}/>
      </button>
    </div>
    <p className="pb-2 text-sm" role="status">{urgent>0 && <strong className="text-red-800 dark:text-red-300">{urgent} due today or earlier. </strong>}Check payment dates through the next 7 days.</p>
    {!folded && <>
      <ul>
        {(all ? items : items.slice(0,3)).map(({card,day,days,label}) =>
          <li key={card.id} className="border-t border-amber-200 dark:border-slate-700">
            <Link prefetch={false} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm hover:underline" href={'/budget/credit-cards#credit-card-'+card.id}>
              <span className="font-semibold text-blue-800 dark:text-blue-300">{card.name}{card.last_four && ' ••'+card.last_four}</span>
              <span><strong className={days<=0?'text-red-800 dark:text-red-300':''}>{label}</strong> · {formatCardDate(day)}
                {(card.due_date_source==='linked_cached'||card.awaiting_lender) && ' · Verify with issuer'}</span>
            </Link>
          </li>)}
      </ul>
      {items.length>3 && <button type="button" aria-expanded={all} onClick={()=>setAll(!all)} className="min-h-11 text-sm font-semibold underline">{all?'Show fewer':'Show all '+items.length+' cards'}</button>}
    </>}
  </section>
}
