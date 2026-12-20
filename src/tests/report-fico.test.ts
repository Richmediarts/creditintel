import { expect,it } from 'vitest'
import { reportFico } from '../lib/parsers/reportFico'
import type { Bureau, PersonalInfo } from '@/types'

function extract(text:string, date='05/01/2025', bureau:Bureau='Experian') {
  return reportFico({bureau,rawText:bureau+'\n'+text,personalInfo:{reportDate:date} as PersonalInfo})
}
it.each(['Experian','Equifax','TransUnion'] as Bureau[])('reads a labeled %s score', b=>{
  expect(extract('Your FICO® Score 8\n721 Good\nAs of April 28, 2025','05/01/2025',b))
    .toEqual({score:721,day:'2025-04-28'})
})
it('accepts repeated matching fields and a dated header',()=>{
  expect(extract('Date generated: 2025-02-01\nFICO Score: 815\nFICO® Score 8: 815',''))
    .toEqual({score:815,day:'2025-02-01'})
})
it.each(['VantageScore: 722','FICO Score 8: 300-850','FICO Score: 851','FICO Score: 299',
  'FICO Score 8: 710\nFICO Score: 711','FICO Score: 725 as of 02/30/2025',
  'FICO Score: 760\nEquifax','Example\nFICO Score: 722','FICO Auto Score: 725',
  'FICO Score 8: 702.5','FICO Score 8: 725\nAs of 01/01/2999','Credit Score: 732',
  'FICO Score: 300\n- 850','FICO Score 9: 732','Balance: $726'
])('leaves uncertain input alone: %s',text=>expect(extract(text)).toBeNull())
it('never substitutes upload day',()=>expect(extract('FICO Score: 745','')).toBeNull())

it('respects a score-specific date preceding a split field',()=>{
  expect(extract('FICO Score Date: 04/10/2025\nFICO® Score 8\n819'))
    .toEqual({score:819,day:'2025-04-10'})
})
it.each(['FICO Score 8725','FICO Score 8\n300\n850','FICO Score: 700 as of 05/01/2025\nScore date: 05/02/2025'])(
  'rejects ambiguous dates and malformed fields: %s',text=>expect(extract(text)).toBeNull())
