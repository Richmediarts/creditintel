import { cardDate } from './card-due-dates'

export interface ReminderCard {
  id: number
  name: string
  last_four?: string
  is_active?: number
  current_balance: number
  due_date: string | null
  due_date_source?: string
  last_manual_paid_due_date?: string | null
  awaiting_lender?: boolean
}

// Dates are the same resolved payment cycles used on the Credit Cards page.
export function dueCards(cards: ReminderCard[], today: string) {
  return cards.flatMap(card => {
    const day = cardDate(card.due_date)
    if (!day || card.is_active === 0 || card.due_date_source?.startsWith('none')) return []
    if (day <= (cardDate(card.last_manual_paid_due_date) || '')) return []
    // A lender statement can still have a due date even when the balance changed.
    const linked = card.due_date_source?.startsWith('linked')
    if (!linked && Number(card.current_balance) <= 0) return []
    const days = (Date.parse(day) - Date.parse(today)) / 86400000
    if (days > 7) return []
    const label = days < 0 ? 'Past due date' : days === 0 ? 'Due today' :
      days === 1 ? 'Due tomorrow' : 'Due in '+days+' days'
    return [{card,day,days,label}]
  }).sort((a,b) => a.days-b.days || a.card.id-b.card.id)
}
