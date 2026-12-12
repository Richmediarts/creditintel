import { sql } from '@vercel/postgres'
import { ensureSchema } from '@/lib/db'
import { cardDate, cardDueInfo, cardCycleDay, nextCardDueDate, type CardDateFields } from '@/lib/utils/card-due-dates'

export class CardPaymentConflict extends Error {}
export interface ManualCardPayment {
  paidDate: string; coveredDueDate: string; nextDueDate?: string; amount?: number | null
}
interface StoredCard extends CardDateFields { id: number; name: string }
interface StoredBill { id: number; due_date: unknown; paid_date: unknown }

/** One transaction locks the card first, then its canonical bill. No money is moved. */
export async function recordCardPayment(userId: number, cardId: number, payment: ManualCardPayment) {
  await ensureSchema()
  const client = await sql.connect()
  try {
    await client.query('BEGIN')
    const card = (await client.query<StoredCard>('SELECT * FROM budget_credit_cards WHERE user_id=$1 AND id=$2 FOR UPDATE', [userId, cardId])).rows[0]
    if (!card) throw new CardPaymentConflict('Card not found.')
    const bill = (await client.query<StoredBill>('SELECT id,due_date,paid_date FROM budget_bills WHERE user_id=$1 AND credit_card_id=$2 AND is_recurring=1 ORDER BY id LIMIT 1 FOR UPDATE', [userId, cardId])).rows[0]
    if (cardDate(card.last_manual_paid_due_date) === payment.coveredDueDate) {
      await client.query('COMMIT')
      return { nextDueDate: cardDate(card.due_date), alreadyRecorded: true }
    }
    const current = cardDueInfo({ ...card, household_due_date: bill?.due_date, household_paid_date: bill?.paid_date }).due_date
    if (current && current !== payment.coveredDueDate) throw new CardPaymentConflict('The due date changed. Refresh the card before recording this paid cycle.')
    const expected = nextCardDueDate(payment.coveredDueDate, card.due_day)
    const next = payment.nextDueDate || expected
    if (!next || !cardDate(next) || next <= payment.coveredDueDate) throw new CardPaymentConflict('Enter a next due date after the paid billing cycle.')
    const anchor = next === expected ? cardCycleDay(payment.coveredDueDate,card.due_day)! : Number(next.slice(8))
    await client.query("UPDATE budget_credit_cards SET due_date=$1,manual_due_source='manual_payment',manual_due_updated_at=NOW(),last_manual_payment_date=$2,last_manual_paid_due_date=$3,last_manual_payment_amount=$4,due_day=$5 WHERE user_id=$6 AND id=$7",
      [next, payment.paidDate, payment.coveredDueDate, payment.amount ?? null, anchor, userId, cardId])
    if (bill) {
      await client.query("UPDATE budget_bills SET due_date=$1,due_date_status='confirmed',paid_date=$2,is_paid=0,paid_amount=0 WHERE user_id=$3 AND id=$4", [next, payment.paidDate, userId, bill.id])
    } else {
      await client.query("INSERT INTO budget_bills(user_id,payee_name,amount,amount_status,due_date,paid_date,is_paid,is_recurring,recurrence_type,credit_card_id) VALUES($1,$2,0,'missing',$3,$4,0,1,'monthly',$5) ON CONFLICT(user_id,credit_card_id) WHERE credit_card_id IS NOT NULL AND is_recurring=1 DO NOTHING",
        [userId, card.name, next, payment.paidDate, cardId])
    }
    await client.query('COMMIT')
    return { nextDueDate: next, alreadyRecorded: false }
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}

/** Issuer statement data updates only its matched account, never infers paid from balance. */
export async function applyLenderCardDates(userId: number, cardId: number, statement: {
  dueDate: string | null; lastPaymentDate?: string | null; lastPaymentAmount?: number | null
}) {
  await ensureSchema()
  const client = await sql.connect()
  try {
    await client.query('BEGIN')
    const card = (await client.query<StoredCard>('SELECT * FROM budget_credit_cards WHERE user_id=$1 AND id=$2 FOR UPDATE', [userId,cardId])).rows[0]
    if (!card) { await client.query('COMMIT'); return }
    const bill = (await client.query<StoredBill>('SELECT id,due_date,paid_date FROM budget_bills WHERE user_id=$1 AND credit_card_id=$2 AND is_recurring=1 ORDER BY id LIMIT 1 FOR UPDATE',[userId,cardId])).rows[0]
    await client.query("UPDATE budget_credit_cards SET lender_due_date=$1,lender_due_checked_at=NOW(),lender_due_attempted_at=NOW(),lender_due_status='synced',lender_last_payment_date=COALESCE($2,lender_last_payment_date),lender_last_payment_amount=COALESCE($3,lender_last_payment_amount) WHERE user_id=$4 AND id=$5",
      [statement.dueDate,statement.lastPaymentDate ?? null,statement.lastPaymentAmount ?? null,userId,cardId])
    const effective = cardDueInfo({ ...card, lender_due_date: statement.dueDate, lender_due_checked_at: new Date(),
      lender_due_status: 'synced', household_due_date: bill?.due_date, household_paid_date: bill?.paid_date }).due_date
    if (bill && effective) {
      await client.query('UPDATE budget_bills SET due_date=$1,due_date_status=$2 WHERE user_id=$3 AND id=$4',
        [effective,'confirmed',userId,bill.id])
    } else if (bill) {
      // The legacy due_date column is NOT NULL. Preserve its historical value,
      // but mark the date missing so no current payment date is invented.
      await client.query("UPDATE budget_bills SET due_date_status='missing' WHERE user_id=$1 AND id=$2", [userId,bill.id])
    } else if (effective) {
      await client.query("INSERT INTO budget_bills(user_id,payee_name,amount,amount_status,due_date,is_paid,is_recurring,recurrence_type,credit_card_id) VALUES($1,$2,0,'missing',$3,0,1,'monthly',$4) ON CONFLICT(user_id,credit_card_id) WHERE credit_card_id IS NOT NULL AND is_recurring=1 DO NOTHING",
        [userId,card.name,effective,cardId])
    }
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}
