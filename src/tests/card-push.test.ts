import { expect,it } from 'vitest'
import { paymentAlert, validDevice } from '../lib/card-push'
const card={id:1,name:'Private card',last_four:'4567',current_balance:199,due_date:'2026-03-15'}
it.each([0,1,2,3,4,5,6,7,8,9])('schedules only requested offsets %i',days=>{
  const today=new Date(Date.parse(card.due_date)-days*86400000).toISOString().slice(0,10)
  expect(!!paymentAlert([card],today)).toBe([0,1,3,7].includes(days))
})
it('groups per device without card details',()=>{
  const cards=[15,16,18,22,22].map((d,id)=>({...card,id,due_date:'2026-03-'+d}))
  expect(paymentAlert(cards,card.due_date)?.body).toBe('Due 1 today, 1 tomorrow, 1 in 3 days, 2 in 7 days. Tap to review.')
})
it('skips inactive and covered cycles',()=>{
  expect(paymentAlert([{...card,last_manual_paid_due_date:card.due_date},{...card,is_active:0}],card.due_date)).toBeNull()
})
it('limits delivery to recognized push services',()=>{
  const keys={p256dh:'a'.repeat(87),auth:'a'.repeat(22)}
  for(const host of ['fcm.googleapis.com','web.push.apple.com','updates.push.services.mozilla.com'])
    expect(validDevice({endpoint:'https://'+host+'/subscription',keys})).toBe(true)
  for(const endpoint of ['https://localhost/','https://fcm.googleapis.com.example.com/p','http://web.push.apple.com/p'])
    expect(validDevice({endpoint,keys})).toBe(false)
})
