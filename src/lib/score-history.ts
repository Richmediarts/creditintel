import { validBillDate } from './utils/bill-dates'

export type Observation = { day: string, score: number }

export function validScore(score: unknown): score is number {
  return typeof score === 'number' && Number.isInteger(score) && score >= 300 && score <= 850
}

export function observations(history: Record<string, number>, day: string | null, score: number | null) {
  const entries = { ...history }
  if (day && validScore(score)) entries[day] = score
  return Object.entries(entries)
    .filter(([date, value]) => validBillDate(date) && validScore(value))
    .sort(([a],[b]) => a.localeCompare(b))
    .map(([day,score]) => ({day,score}))
}

// Merge under the row lock so concurrent saves for different days cannot lose points.
// Retain the previous current value on the first edit of a legacy row.
const writeObservation = (source: string) => `
  INSERT INTO fico_scores AS f (user_id,bureau,score,date_updated,history)
  SELECT uid,b,s,d,CASE WHEN s IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(to_char(d,'YYYY-MM-DD'),s) END
  FROM (${source}) input
  WHERE true
  ON CONFLICT(user_id,bureau) DO UPDATE SET
    history = f.history ||
      CASE WHEN f.score IS NOT NULL AND f.date_updated IS NOT NULL
        THEN jsonb_build_object(to_char(f.date_updated,'YYYY-MM-DD'),f.score)
        ELSE '{}'::jsonb END || excluded.history,
    score = CASE WHEN excluded.score IS NULL OR excluded.date_updated::date >= COALESCE(
      CASE WHEN f.score IS NULL THEN (SELECT max(k)::date FROM jsonb_object_keys(f.history) AS dates(k))
           ELSE f.date_updated::date END, '-infinity'::date) THEN excluded.score ELSE f.score END,
    date_updated = CASE WHEN excluded.score IS NULL OR excluded.date_updated::date >= COALESCE(
      CASE WHEN f.score IS NULL THEN (SELECT max(k)::date FROM jsonb_object_keys(f.history) AS dates(k))
           ELSE f.date_updated::date END, '-infinity'::date) THEN excluded.date_updated ELSE f.date_updated END
`

export const saveObservation = writeObservation('SELECT ?::integer uid, ?::text b, ?::integer s, ?::date d')

// Only a successful report insert or confirmed replacement produces a source row.
// Never overwrite a manual correction or an earlier import on the same day.
export const importObservation = writeObservation(
  'SELECT user_id uid, bureau b, ?::integer s, ?::date d FROM saved'
) + `
  WHERE NOT jsonb_exists(f.history,to_char(excluded.date_updated,'YYYY-MM-DD'))
    AND (f.score IS NULL OR f.date_updated::date IS DISTINCT FROM excluded.date_updated::date)
`
