import { parseDate } from './recurrence'

export function validBillDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !!parseDate(value)
}

export class BillDateError extends Error {}

export function validateBillDates(data: { due_date?: unknown; planned_payment_date?: unknown; paid_date?: unknown }) {
  for (const field of ['due_date', 'planned_payment_date', 'paid_date'] as const) {
    const value = data[field]
    if (value != null && value !== '' && !validBillDate(value)) {
      throw new BillDateError('Enter a valid ' + field.replaceAll('_', ' ') + '.')
    }
  }
}
