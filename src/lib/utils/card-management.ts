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
