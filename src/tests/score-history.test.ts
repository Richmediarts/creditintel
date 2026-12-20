import { it, expect } from 'vitest'
import { observations, validScore } from '../lib/score-history'

it('uses an existing score as a dated baseline only when its date is known',()=>{
  expect(observations({},'2024-02-29',650)).toEqual([{day:'2024-02-29',score:650}])
  expect(observations({},null,650)).toEqual([])
})
it('sorts backfills and deduplicates corrected dates',()=>{
  expect(observations({'2025-02-28':690,'2025-01-01':700},'2025-02-28',720))
    .toEqual([{day:'2025-01-01',score:700},{day:'2025-02-28',score:720}])
})
it('preserves dated points after clearing and skips invalid dates',()=>{
  expect(observations({'2025-02-29':700,'2025-01-01':675},'2025-02-28',null))
    .toEqual([{day:'2025-01-01',score:675}])
})
it('rejects invalid scores and accepts both endpoints',()=>{
  expect([299,300,850,851,600.4,'720',null].filter(validScore)).toEqual([300,850])
})
