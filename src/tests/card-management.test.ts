import { expect, it } from 'vitest'
import { managementUrl, mobileDevice } from '../lib/utils/card-management'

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
