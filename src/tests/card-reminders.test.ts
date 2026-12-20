import { expect,it } from 'vitest'
import { dueCards } from '../lib/utils/card-reminders'
import { decorateCardDates } from '../lib/utils/card-due-dates'

const today = '2026-03-08'
const card = {id:1,name:'Demo',current_balance:100,due_date:today}
it('sorts overdue through day seven across daylight saving',()=>{
  const dates=['2026-03-16','2026-03-15','2026-03-07',today,'2026-03-09']
  expect(dueCards(dates.map((due_date,id)=>({...card,id,due_date})),today).map(x=>x.label))
    .toEqual(['Past due date','Due today','Due tomorrow','Due in 7 days'])
})
it('skips impossible, inactive, covered, no-payment and empty manual cycles',()=>{
  expect(dueCards([{...card,due_date:'2026-02-29'},{...card,is_active:0},{...card,due_date_source:'none_cached'},
    {...card,last_manual_paid_due_date:today},{...card,current_balance:0},{...card,due_date:null}],today)).toEqual([])
})
it('does not infer payment from a changed balance on a linked statement',()=>{
  expect(dueCards([{...card,current_balance:0,due_date_source:'linked'}],today)).toHaveLength(1)
})
it('uses the next cycle when the issuer has not yet refreshed',()=>{
  const updated=decorateCardDates({...card,due_date:'2026-04-08',last_manual_paid_due_date:today,
    plaid_account_id:'test',plaid_item_id:1,lender_due_date:today})
  expect(dueCards([updated],today)).toEqual([])
})
