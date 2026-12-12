import { describe,expect,it } from 'vitest'
import { matchUnlinkedCreditCard } from '@/lib/utils/credit-card-identity'
const capital={id:8,last_four:'4550',institution:'Capital One',name:'Platinum'}
const credit={id:88,last_four:'4550',institution:'Credit One',name:'Credit One Bank'}
describe('issuer-scoped credit card matching',()=>{
 it('keeps Capital One and Credit One separate despite identical last four digits',()=>{
  expect(matchUnlinkedCreditCard([capital,credit],'4550','Capital One')?.id).toBe(8)
  expect(matchUnlinkedCreditCard([capital,credit],'4550','Credit One Bank')?.id).toBe(88)
 })
 it('does not match a different issuer or an unknown institution',()=>{
  expect(matchUnlinkedCreditCard([capital],'4550','Credit One Bank')).toBeNull()
  expect(matchUnlinkedCreditCard([capital],'4550','')).toBeNull()
 })
 it('refuses ambiguous matches within the same issuer',()=>{
  expect(matchUnlinkedCreditCard([capital,{...capital,id:99}],'4550','Capital One')).toBeNull()
 })
 it('still requires exact last-four identity',()=>{
  expect(matchUnlinkedCreditCard([capital],'8259','Capital One')).toBeNull()
 })
})
