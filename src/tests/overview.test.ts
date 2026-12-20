import { describe, expect, it } from 'vitest'
import { balanceChange, upcoming, reportDay } from '../lib/utils/overview'

describe('credit overview', () => {
  const bill = {id:1,amount:50,is_paid:0,due_date:'2026-02-28'}
  it('keeps overdue bills and deducts partial payments without sorting the input', () => {
    const bills = [{...bill,id:2,due_date:'2026-03-01'}, {...bill,paid_amount:12.21}]
    expect(upcoming(bills)).toMatchObject({bill:{id:1},remaining:37.79})
    expect(bills[0].id).toBe(2)
  })
  it('excludes settled bills and warns about impossible dates', () => {
    expect(upcoming([{...bill,is_paid:1},{...bill,paid_amount:50},{...bill,due_date:'2026-02-29'}]))
      .toEqual({bill:undefined,remaining:null,undated:1})
  })
  it('does not present missing amounts as zero', () => {
    expect(upcoming([{...bill,amount_status:'missing'}]).remaining).toBeNull()
  })
  it('requires strictly ordered valid calendar days', () => {
    const previous = {date:'Mar 1, 2026',balance:23.23}
    expect(reportDay('February 29, 2024')).toBe('2024-02-29')
    for (const day of ['3/1/2026','2025-12-31','2026-04-31','']) {
      expect(balanceChange(day,22,previous)).toBeNull()
    }
    expect(balanceChange('03/02/2026',21.21,previous)?.delta).toBe(-2.02)
  })
})
