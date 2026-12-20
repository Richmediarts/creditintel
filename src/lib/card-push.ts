import { dueCards, type ReminderCard } from './utils/card-reminders'

export function paymentAlert(cards: ReminderCard[], today:string) {
  const due = dueCards(cards,today)
  const labels = [0,1,3,7].flatMap(days => {
    const count = due.filter(c=>c.days===days).length
    if (!count) return []
    return [count+' '+(days===0?'today':days===1?'tomorrow':'in '+days+' days')]
  })
  return labels.length ? { title:'Credit card reminders',body:'Due '+labels.join(', ')+'. Tap to review.',day:today } : null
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
