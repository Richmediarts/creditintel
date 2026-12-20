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

const bill={id:4,amount:100,payee_name:'Water',due_date:card.due_date}
it.each([0,1,2,3,4,5,6,7,8])('schedules household bills at the requested milestones, offset %i',days=>{
  const today=new Date(Date.parse(bill.due_date)-days*86400000).toISOString().slice(0,10)
  expect(!!paymentAlert([],today,[bill])).toBe([0,1,3,7].includes(days))
})
it('excludes settled bills and unavailable dates',()=>{
  expect(paymentAlert([],bill.due_date,[{...bill,is_paid:1},{...bill,paid_amount:100},
    {...bill,due_date_status:'missing'},{...bill,due_date:'2026-02-30'}])).toBeNull()
})
it('combines partial bills and cards once, suppressing linked and matched recurring bills',()=>{
  const alert=paymentAlert([card],bill.due_date,[{...bill,paid_amount:10},
    {...bill,id:5,credit_card_id:card.id},{...bill,id:6,is_recurring:1,payee_name:card.name}])
  expect(alert?.body).toBe('Due 1 card and 1 bill today. Tap to review.')
  expect(alert?.title).toBe('Bill and card reminders')
})
it('respects a newer issuer date and keeps unrelated household owners separate',()=>{
  expect(paymentAlert([{...card,due_date:'2026-04-15'}],bill.due_date,[{...bill,credit_card_id:card.id}])).toBeNull()
  expect(paymentAlert([card],bill.due_date,[{...bill,payee_name:card.name,owner:'wife',is_recurring:1}])?.body).toContain('1 card and 1 bill')
})
it('keeps payee and amount private and flags estimated dates',()=>{
  expect(paymentAlert([],bill.due_date,[{...bill,due_date_status:'estimated',amount_status:'missing'}]))
    .toEqual({title:'Bill reminders',body:'Due 1 bill today. Includes estimated dates. Tap to review.',bills:true,day:bill.due_date})
})
