import { describe, expect, it, vi } from 'vitest'
import { validBillDate, validateBillDates, BillDateError } from '@/lib/utils/bill-dates'
import { filterBills, EMPTY_BILL_FILTERS } from '@/lib/utils/bill-filters'
import { addBill, updateBill, updateBillField, markBillPaid } from '@/lib/budget-db'

const db = vi.hoisted(() => ({ get: vi.fn(), run: vi.fn() }))
vi.mock('@/lib/db', () => ({ getDb: () => ({ prepare: () => db }) }))

describe('household bill calendar dates', () => {
  it.each(['2026-02-30','2025-02-29','2026-04-31','2026-13-01','2026-02-01extra'])('rejects %s', date => {
    expect(validBillDate(date)).toBe(false)
    expect(() => validateBillDates({ planned_payment_date: date })).toThrow(BillDateError)
    expect(filterBills([{ due_date: date }], { ...EMPTY_BILL_FILTERS, dueFrom: '2020-01-01' })).toEqual([])
  })
  it('allows unknown dates and leap day', () => {
    expect(validBillDate('2024-02-29')).toBe(true)
    expect(() => validateBillDates({ due_date: '', planned_payment_date: null })).not.toThrow()
  })
  it('blocks invalid creates, edits and payments before any write', async () => {
    const due_date = '2026-02-30'
    await expect(addBill(1, { due_date })).rejects.toThrow(BillDateError)
    await expect(updateBill(1, 2, { due_date })).rejects.toThrow(BillDateError)
    await expect(updateBillField(1, 2, 'planned_payment_date', due_date)).rejects.toThrow(BillDateError)
    db.get.mockResolvedValueOnce({ due_date, is_recurring: 1, recurrence_type: 'monthly' })
    await expect(markBillPaid(1, 2)).rejects.toThrow(BillDateError)
    expect(db.run).not.toHaveBeenCalled()
  })
})
