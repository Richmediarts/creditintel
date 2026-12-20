import { validBillDate } from './bill-dates'

export interface DueBill {
  id: number
  payee_name?: string
  due_date: string
  amount: number
  paid_amount?: number
  is_paid: number
  amount_status?: string
  due_date_status?: string
}

export function upcoming(bills: DueBill[]) {
  const pending = bills.filter(b => !b.is_paid && (b.amount_status === 'missing' ||
    !(Number(b.amount) > 0) || Number(b.amount) > Number(b.paid_amount || 0)))
  const dated = pending.filter(b => b.due_date_status !== 'missing' && validBillDate(b.due_date))
  const bill = dated.sort((a,b) => a.due_date.localeCompare(b.due_date))[0]
  const remaining = bill && bill.amount_status !== 'missing' && Number(bill.amount) > 0
    ? (Math.round(Number(bill.amount)*100) - Math.round(Number(bill.paid_amount || 0)*100))/100 : null
  return { bill, remaining, undated: pending.length - dated.length }
}

export function reportDay(raw?: string) {
  const value = raw?.trim() || ''
  if (validBillDate(raw?.trim())) return value
  const parts = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  const named = value.match(/^([a-z]+) (\d{1,2}),? (\d{4})$/i)
  const month = named && ['january','february','march','april','may','june','july','august','september','october','november','december']
    .findIndex(m => [m,m.slice(0,3)].includes(named[1].toLowerCase()))
  const iso = parts ? [parts[3],parts[1],parts[2]] : named && month != null ? [named[3],String(month+1),named[2]] : []
  const day = iso.map(x => x.padStart(2,'0')).join('-')
  return validBillDate(day) ? day : undefined
}

export function balanceChange(date: string, total: number, old?: {date:string, balance:number}) {
  const start = reportDay(old?.date), end = reportDay(date)
  if (!old || !start || !end || start >= end || !Number.isFinite(total) || !Number.isFinite(old.balance)) return null
  return { start, end, delta: (Math.round(total*100)-Math.round(old.balance*100))/100 }
}
