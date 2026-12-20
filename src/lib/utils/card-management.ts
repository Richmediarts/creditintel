export function mobileDevice(device: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'>) {
  return /Android|iPhone|iPad|iPod/i.test(device.userAgent) ||
    (device.platform === 'MacIntel' && device.maxTouchPoints > 1)
}

// Issuer-published HTTPS app links. Keep the original destination for specific
// account paths and never forward a saved query string to a different host.
export function managementUrl(website: string, mobile: boolean) {
  if (!mobile) return website
  let url: URL
  try { url = new URL(website) } catch { return website }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return website
  const path = url.pathname.replace(/\/$/, '')
  switch (url.hostname) {
    case 'digitalomni.navyfederal.org':
    case 'www.navyfederal.org':
    case 'navyfederal.org':
      if (['','/signin','/login'].includes(path)) return 'https://www.navyfederal.org/login'
      break
    case 'www.paypal.com':
    case 'paypal.com':
      if (['','/us/home','/home','/signin','/login','/myaccount'].includes(path)) return 'https://www.paypal.com/myaccount/summary'
      break
    case 'dashboard.missionlane.com':
      if (['','/login','/signin','/sign-in'].includes(path)) return 'https://dashboard.missionlane.com/app'
      break
  }
  return website
}

// Only fixed, issuer-associated destinations may become Chrome intents.
// No user-entered URL, query, or account ID is passed into an intent.
const androidApps: Record<string, { destination: string, packageId: string }> = {
  'myaccounts.capitalone.com': { destination:'www.capitalone.com/sign-in/', packageId:'com.konylabs.capitalone' },
  'www.brightway.onemainfinancial.com': { destination:'www.brightway.onemainfinancial.com/', packageId:'com.springleaf.omf.cards.prod' },
  'www2.bridgecrest.com': { destination:'www2.bridgecrest.com/account', packageId:'com.bridgecrest.customerportal' },
  'asc.syf.com': { destination:'www.synchrony.com/ul', packageId:'com.syf.mysynchrony' },
}

const listings: Record<string, { apple: string, google?: string }> = {
  'myaccounts.capitalone.com': { apple:'407558537' },
  'www.brightway.onemainfinancial.com': { apple:'1559021775' },
  'www.pnc.com': { apple:'303113127', google:'com.pnc.ecommerce.mobile' },
  'banking.firsttechfed.com': { apple:'1072402877', google:'com.firsttech.firsttech' },
  'mypennymac.pennymac.com': { apple:'1349950272', google:'com.pennymac.app' },
  'card.apple.com': { apple:'1160481993' },
  'access.creditonebank.com': { apple:'1128712763', google:'com.creditonebank.mobile' },
  'concoracredit.myfinanceservice.com': { apple:'6449258739', google:'org.genesis.fs.prod.MobileApplication' },
}

export function cardLinks(web: string, platform: 'desktop' | 'android' | 'ios', chrome = false) {
  const result: { href:string, store?:string } = { href:managementUrl(web,platform !== 'desktop') }
  if (platform === 'desktop') return result
  let url: URL
  try { url = new URL(web) } catch { return result }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return result
  const host = url.hostname
  // Bridgecrest already publishes universal links on its account host.
  // Keep any more specific loan destination intact.
  if (host === 'www2.bridgecrest.com' && !['/', '/account', '/account/'].includes(url.pathname)) return result
  const app = Object.hasOwn(androidApps,host) ? androidApps[host] : undefined
  if (app && (platform === 'android' || host === 'asc.syf.com')) {
    const https = 'https://' + app.destination
    result.href = platform === 'android' && chrome
      ? 'intent://' + app.destination + '#Intent;scheme=https;package=' + app.packageId +
        ';S.browser_fallback_url=' + encodeURIComponent(https) + ';end'
      : https
  } else if (Object.hasOwn(listings,host)) {
    const listing = listings[host]
    if (platform === 'ios') result.store = 'https://apps.apple.com/us/app/id' + listing.apple
    else if (listing.google) result.store = 'https://play.google.com/store/apps/details?id=' + listing.google
  }
  return result
}
