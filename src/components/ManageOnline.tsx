'use client'

import React from 'react'
import { ExternalLink } from 'lucide-react'
import { cardLinks, mobileDevice } from '@/lib/utils/card-management'

export function normalizeUrl(url: string): string {
  const trimmed = url.trim()
  if (!trimmed) return ''
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

const subscribeDevice = () => () => {}

export function ManageOnline({ website, name, label = 'Manage online', heading = false }: {
  website: string
  name: string
  label?: string
  heading?: boolean
}) {
  const mobile = React.useSyncExternalStore(subscribeDevice, () => mobileDevice(navigator), () => false)
  const web = normalizeUrl(website)
  const platform = !mobile ? 'desktop' : /Android/i.test(navigator.userAgent) ? 'android' : 'ios'
  const chrome = platform === 'android' && /Chrome\//.test(navigator.userAgent) &&
    !/; wv|SamsungBrowser|EdgA|OPR\//.test(navigator.userAgent)
  const { href, store } = cardLinks(web, platform, chrome)
  // A direct tap on a normal anchor lets the OS resolve verified app links.
  return (
    <span className="inline-flex max-w-full [overflow-wrap:anywhere] flex-wrap items-center gap-x-4 text-sm text-blue-600 dark:text-blue-400">
      <a href={href} target={mobile ? '_self' : '_blank'} rel="noopener noreferrer"
        aria-label={label === name ? label : label + ' · ' + name}
        className="inline-flex max-w-full min-h-11 items-center gap-1 hover:underline">
        {label} <ExternalLink className="w-3 h-3 shrink-0" />
      </a>
      {!heading && store && (
        <a href={store} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline">
          {platform === 'ios' ? 'App Store' : 'Google Play'}
        </a>
      )}
      {!heading && (href !== web || (mobile && /^https:\/\/(?:www2?\.)?bridgecrest\.com\//i.test(web))) && (
        <a href={web} target="_blank" rel="noopener noreferrer" aria-label={'Website · ' + name}
          className="inline-flex min-h-11 items-center underline">Website</a>
      )}
    </span>
  )
}
