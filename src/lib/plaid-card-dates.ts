import type { PlaidApi } from 'plaid'
import { getDb } from '@/lib/db'
import { applyLenderCardDates } from '@/lib/credit-card-dates'
import { cardDate } from '@/lib/utils/card-due-dates'

interface LinkedItem { id: number; access_token: string }
interface LinkedCard { id: number; plaid_account_id: string; lender_due_attempted_at?: string | Date | null }
export async function syncItemCardDates(client: Pick<PlaidApi, 'liabilitiesGet'>, userId: number, item: LinkedItem, force = false) {
  const db = getDb()
  const cards = await db.prepare('SELECT id,plaid_account_id,lender_due_attempted_at FROM budget_credit_cards WHERE user_id=? AND plaid_item_id=? AND plaid_account_id IS NOT NULL').all(userId,item.id) as LinkedCard[]
  if (!cards.length) return { status: 'skipped', updated: 0, message: 'No linked credit cards.' }
  if (!force && cards.every(card => card.lender_due_attempted_at &&
    Date.now() - new Date(card.lender_due_attempted_at).getTime() < 6 * 60 * 60 * 1000)) {
    return { status: 'cached', updated: 0, message: 'Using the last statement-date check.' }
  }
  try {
    const response = await client.liabilitiesGet({ access_token: item.access_token, options: { account_ids: cards.map(card => card.plaid_account_id) } })
    let updated = 0
    for (const card of cards) {
      const statement = response.data.liabilities.credit?.find(entry => entry.account_id === card.plaid_account_id)
      if (!statement || (statement.next_payment_due_date !== null && !cardDate(statement.next_payment_due_date))) {
        await db.prepare("UPDATE budget_credit_cards SET lender_due_status='unavailable',lender_due_attempted_at=NOW() WHERE user_id=? AND id=?").run(userId,card.id)
        continue
      }
      await applyLenderCardDates(userId,card.id,{
        dueDate: cardDate(statement.next_payment_due_date),
        lastPaymentDate: cardDate(statement.last_payment_date), lastPaymentAmount: statement.last_payment_amount,
      })
      updated++
    }
    return { status: updated === cards.length ? 'ok' : 'partial', updated, message: updated + ' card statement date(s) refreshed. Other cards keep their last known or manual dates.' }
  } catch (error) {
    const code = (error as { response?: { data?: { error_code?: string } } })?.response?.data?.error_code || ''
    const reconnect = ['ITEM_LOGIN_REQUIRED','ACCESS_NOT_GRANTED','INVALID_ACCESS_TOKEN','ITEM_NOT_FOUND','NO_ACCOUNTS'].includes(code)
    const status = code === 'ADDITIONAL_CONSENT_REQUIRED' ? 'requires_consent' : reconnect ? 'reconnect' : 'unavailable'
    await db.prepare('UPDATE budget_credit_cards SET lender_due_status=?,lender_due_attempted_at=NOW() WHERE user_id=? AND plaid_item_id=?').run(status,userId,item.id)
    return { status, updated: 0, message: status === 'requires_consent' ? 'Approve statement access using Enable issuer dates for this existing connection.' : reconnect ? 'Reconnect this institution to refresh statement dates.' : 'This link did not provide statement due dates. Last known or manually recorded dates are preserved.' }
  }
}
