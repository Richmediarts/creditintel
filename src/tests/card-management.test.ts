import { expect, it } from 'vitest'
import { cardLinks, managementUrl, mobileDevice } from '../lib/utils/card-management'

it.each([
  ['iPhone','iPhone',5,true], ['iPad','iPad',5,true], ['Macintosh','MacIntel',5,true],
  ['Android','Linux',1,true], ['Macintosh','MacIntel',0,false], ['Windows','Win32',10,false],
] as const)('detects %s on %s with %i touch points',(userAgent,platform,maxTouchPoints,expected)=>{
  expect(mobileDevice({userAgent,platform,maxTouchPoints})).toBe(expected)
})

it.each([
  ['https://digitalomni.navyfederal.org/signin/','https://www.navyfederal.org/login'],
  ['https://www.paypal.com/signin?ref=test','https://www.paypal.com/myaccount/summary'],
  ['https://dashboard.missionlane.com/','https://dashboard.missionlane.com/app'],
])('routes %s only on mobile',(web,app)=>{
  expect(managementUrl(web,false)).toBe(web)
  expect(managementUrl(web,true)).toBe(app)
})

it.each(['https://www.paypal.com.example.org/', 'https://dashboard.missionlane.com/account/123/details',
  'https://www.paypal.com/myaccount/credit/rewards-card/', 'https://card.apple.com/',
  'https://www.paypal.com@other.example/', 'https://www.paypal.com:1234/', 'invalid'
])('keeps specific paths and unrecognized links intact: %s',web=>{
  expect(managementUrl(web,true)).toBe(web)
})

it.each([
  ['myaccounts.capitalone.com','com.konylabs.capitalone','www.capitalone.com/sign-in/'],
  ['www.brightway.onemainfinancial.com','com.springleaf.omf.cards.prod','www.brightway.onemainfinancial.com/'],
  ['asc.syf.com','com.syf.mysynchrony','www.synchrony.com/ul'],
])('uses fixed Android destinations for %s', (host,id,destination)=>{
  const web = 'https://'+host+'/path?private=123'
  expect(cardLinks(web,'desktop')).toEqual({href:web})
  expect(cardLinks(web,'android')).toEqual({href:'https://'+destination})
  const {href} = cardLinks(web,'android',true)
  expect(href).toContain('intent://'+destination+'#Intent;scheme=https;package='+id+';')
  expect(href).toContain('S.browser_fallback_url='+encodeURIComponent('https://'+destination)+';end')
  expect(href).not.toContain('private')
})
it('uses Synchrony universal links on iOS and preserves PayPal routing',()=>{
  expect(cardLinks('https://asc.syf.com/','ios').href).toBe('https://www.synchrony.com/ul')
  expect(cardLinks('https://www.paypal.com/signin','android',true).href).toBe('https://www.paypal.com/myaccount/summary')
})
it.each(['concoracredit.myfinanceservice.com','access.creditonebank.com'])('keeps %s on web with optional store links',host=>{
  const web='https://'+host+'/'
  expect(cardLinks(web,'ios')).toEqual({href:web,store:expect.stringContaining('https://apps.apple.com/')})
  expect(cardLinks(web,'android',true)).toEqual({href:web,store:expect.stringContaining('https://play.google.com/')})
})
it('does not use Wallet on Android or trust lookalike hosts',()=>{
  expect(cardLinks('https://card.apple.com/','ios').store).toContain('1160481993')
  for(const web of ['https://card.apple.com/','https://asc.syf.com.fake.com','https://foo@asc.syf.com','http://asc.syf.com','https://constructor']){
    expect(cardLinks(web,'android',true)).toEqual({href:web})
  }
})

it.each([
  ['www.pnc.com','303113127','com.pnc.ecommerce.mobile'],
  ['banking.firsttechfed.com','1072402877','com.firsttech.firsttech'],
  ['mypennymac.pennymac.com','1349950272','com.pennymac.app'],
])('keeps the original %s account URL and offers official mobile listings',(host,apple,google)=>{
  const web='https://'+host+'/user/login?return=overview'
  expect(cardLinks(web,'desktop')).toEqual({href:web})
  expect(cardLinks(web,'ios')).toEqual({href:web,store:'https://apps.apple.com/us/app/id'+apple})
  expect(cardLinks(web,'android',true)).toEqual({href:web,store:'https://play.google.com/store/apps/details?id='+google})
})
it('routes Bridgecrest and preserves specific loan paths',()=>{
  const web='https://www2.bridgecrest.com/account'
  expect(cardLinks(web,'desktop').href).toBe(web)
  expect(cardLinks(web,'ios').href).toBe(web)
  expect(cardLinks(web,'android',true).href).toBe('intent://www2.bridgecrest.com/account#Intent;scheme=https;package=com.bridgecrest.customerportal;S.browser_fallback_url='+encodeURIComponent(web)+';end')
  for(const other of [web+'/details','https://www2.bridgecrest.com.example.org/account','https://banking.firsttechfed.com.example.org/']){
    expect(cardLinks(other,'android',true)).toEqual({href:other})
  }
})
