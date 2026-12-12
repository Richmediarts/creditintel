'use client'

import { useEffect, useRef, useState } from 'react'
import { usePlaidLink } from 'react-plaid-link'

export function PlaidStatementConsent({ itemId, onUpdated }: { itemId: number; onUpdated: () => Promise<void> }) {
  const [token, setToken] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const opened = useRef<string | null>(null)
  const { open, ready } = usePlaidLink({
    token: token || '',
    onSuccess: async () => {
      // Update-mode consent keeps the original access token and account ids.
      try {
        const response = await fetch('/api/budget/plaid/sync-due-dates', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itemId, force: true }),
        })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Unable to refresh issuer dates.')
        const result = data.results?.find((result: { itemId: number }) => result.itemId === itemId)
        setMessage(result?.status === 'ok' ? 'Issuer dates refreshed.' : result?.message || 'Permissions updated. Saved dates remain visible while issuer data becomes available.')
        await onUpdated()
      } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to refresh issuer dates.') }
      finally { setBusy(false) }
    },
    onExit: error => {
      setBusy(false)
      if (error) setMessage('Statement permission was not completed. Your saved dates are unchanged.')
    },
  })
  useEffect(() => {
    if (token && ready && opened.current !== token) { opened.current = token; open() }
  }, [token, ready, open])
  const begin = async () => {
    setBusy(true); setMessage('')
    try {
      const response = await fetch('/api/budget/plaid/statement-consent', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itemId }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Unable to open statement permissions.')
      setToken(data.link_token)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to open statement permissions.')
      setBusy(false)
    }
  }
  return <div className="mt-2">
    <button type="button" onClick={() => void begin()} disabled={busy} className="min-h-11 rounded-lg border border-blue-300 bg-white px-3 py-2 text-xs font-semibold text-blue-800 dark:border-blue-600 dark:bg-slate-800 dark:text-blue-200 disabled:opacity-60">
      {busy ? 'Opening bank permissions…' : 'Enable issuer dates'}
    </button>
    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">Approve statement access for this existing connection. No new account is created.</p>
    {message && <p role="status" className="mt-1 text-xs leading-relaxed">{message}</p>}
  </div>
}
