// Linux scheduler entry point. The signing key lives outside the web deployment.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { sql } from '@vercel/postgres'
import { sendNotification } from 'web-push'
import { decorateCardDates, todayEastern, type CardDateFields } from '../src/lib/utils/card-due-dates'
import { paymentAlert, validDevice, type PushBill } from '../src/lib/card-push'
import type { ReminderCard } from '../src/lib/utils/card-reminders'

async function main(){
  const vapidDetails = {
    ...JSON.parse(readFileSync(homedir()+'/.config/retteepush/signing.json','utf8')),
    subject:'https://retteewealth.me'
  }
  const today=todayEastern()
  const users=await sql`SELECT DISTINCT user_id FROM card_push_devices WHERE last_sent_day IS DISTINCT FROM ${today}`
  let sent=0, failed=0
  for(const {user_id:id} of users.rows){
    const cards=await sql`
      SELECT c.id,c.name,c.owner,c.last_four,c.is_active,c.current_balance,c.due_date,c.manual_due_source,c.manual_due_updated_at,
        c.plaid_account_id,c.plaid_item_id,c.lender_due_date,c.lender_due_checked_at,c.lender_due_status,
        c.last_manual_payment_date,c.last_manual_paid_due_date,c.due_day,
        b.due_date AS household_due_date,b.paid_date AS household_paid_date
      FROM budget_credit_cards c LEFT JOIN LATERAL (
        SELECT due_date,paid_date FROM budget_bills
        WHERE user_id=c.user_id AND credit_card_id=c.id AND is_recurring=1 ORDER BY id LIMIT 1
      ) b ON TRUE WHERE c.user_id=${id}
    `
    const bills=await sql`
      SELECT b.id,b.credit_card_id,b.owner,b.is_recurring,b.amount,b.paid_amount,b.amount_status,
        b.due_date_status,to_char(b.due_date,'YYYY-MM-DD') AS due_date,COALESCE(b.payee_name,p.name) AS payee_name
      FROM budget_bills b LEFT JOIN budget_payees p ON p.id=b.payee_id AND p.user_id=b.user_id
      WHERE b.user_id=${id} AND b.is_paid=0 AND b.due_date BETWEEN ${today}::date AND ${today}::date+7
    `
    const alert=paymentAlert(cards.rows.map(row=>decorateCardDates(row as CardDateFields & ReminderCard)),today,bills.rows as PushBill[])
    if(!alert) continue
    const devices=await sql`SELECT endpoint, keys_json FROM card_push_devices WHERE user_id=${id} AND last_sent_day IS DISTINCT FROM ${today}`
    for(const {endpoint,keys_json} of devices.rows){
      const device={endpoint,keys:JSON.parse(keys_json)}
      if(!validDevice(device)) continue
      const claim=await sql`UPDATE card_push_devices SET claimed_at=NOW()
        WHERE endpoint=${endpoint} AND user_id=${id} AND last_sent_day IS DISTINCT FROM ${today}
        AND (claimed_at IS NULL OR claimed_at < NOW()-INTERVAL '15 minutes') RETURNING endpoint`
      if(!claim.rowCount) continue
      try {
        await sendNotification(device,JSON.stringify(alert),{vapidDetails,TTL:14400,timeout:15000,urgency:'normal'})
        await sql`UPDATE card_push_devices SET last_sent_day=${today},claimed_at=NULL WHERE endpoint=${endpoint} AND user_id=${id}`
        sent++
      } catch(e) {
        const status=(e as {statusCode?:number}).statusCode
        if(status===404||status===410) await sql`DELETE FROM card_push_devices WHERE endpoint=${endpoint} AND user_id=${id}`
        else failed++
      }
    }
  }
  console.log(today,{sent,failed})
  if(failed) process.exitCode=1
}
main().catch(()=>{ console.error('Payment push job failed'); process.exitCode=1 })
