import { dueCards, type ReminderCard } from './utils/card-reminders'

import { matchBillCard, type LinkBill } from './utils/card-bill-links'
import { validBillDate } from './utils/bill-dates'

export type PushBill = LinkBill & {due_date:string|null, due_date_status?:string}

export function paymentAlert(cards: (ReminderCard & {owner?:string})[], today:string, bills: PushBill[] = []) {
  const due = dueCards(cards,today)
  const pending = bills.flatMap(bill=>{
    if (bill.is_paid || bill.due_date_status==='missing' || !validBillDate(bill.due_date)) return []
    if (bill.amount_status!=='missing' && Number(bill.amount)>0 && Number(bill.paid_amount)>=Number(bill.amount)) return []
    // A linked card owns the cycle, including cases where the issuer reports no payment due.
    if (matchBillCard(bill,cards)!=null) return []
    return [{days:(Date.parse(bill.due_date)-Date.parse(today))/86400000,estimated:bill.due_date_status==='estimated'}]
  })
  const labels = [0,1,3,7].flatMap(days => {
    const count = due.filter(c=>c.days===days).length
    const other = pending.filter(b=>b.days===days)
    if (!count && !other.length) return []
    const when=days===0?'today':days===1?'tomorrow':'in '+days+' days'
    const parts=[count && (count+(count===1?' card':' cards')),other.length && (other.length+(other.length===1?' bill':' bills'))].filter(Boolean)
    return [{count,bills:other.length,text:parts.join(' and ')+' '+when,when,estimated:other.some(b=>b.estimated)}]
  })
  if (!labels.length) return null
  if (!labels.some(item=>item.bills)) return {
    title:'Credit card reminders',body:'Due '+labels.map(item=>item.count+' '+item.when).join(', ')+'. Tap to review.',day:today
  }
  const mixed=labels.some(item=>item.count)
  return {
    title:mixed?'Bill and card reminders':'Bill reminders',
    body:'Due '+labels.map(item=>item.text).join(', ')+'.'+(labels.some(item=>item.estimated)?' Includes estimated dates.':'')+' Tap to review.',
    day:today, bills:true
  }
}

export interface Device {
  endpoint: string
  keys: { p256dh:string, auth:string }
}

export function validDevice(device:Device): boolean {
  if (typeof device?.endpoint !== 'string' || device.endpoint.length > 2000 ||
      typeof device.keys?.p256dh !== 'string' || typeof device.keys?.auth !== 'string' ||
      !/^[\w-]{87}$/.test(device.keys.p256dh) || !/^[\w-]{22}$/.test(device.keys.auth)) return false
  try {
    const url=new URL(device.endpoint)
    return url.protocol==='https:' && !url.username && !url.password && !url.port && !url.hash &&
      url.pathname.length>1 && (['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(url.hostname)
      || url.hostname.endsWith('.notify.windows.com') || url.hostname.endsWith('.push.apple.com'))
  } catch { return false }
}
