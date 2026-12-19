'use client'

import React, { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { ArrowLeft } from 'lucide-react'

export default function SearchResultsPage() {
  return (
    <Suspense fallback={<div className="text-center py-20 text-gray-500">Loading...</div>}>
      <SearchContent />
    </Suspense>
  )
}

function SearchContent() {
  const searchParams = useSearchParams()
  const q = searchParams.get('q') || ''
  const [retry, setRetry] = useState(0)
  return <Results key={JSON.stringify([q, retry])} q={q} onRetry={() => setRetry(n => n + 1)} />
}

function Results({ q, onRetry }: { q: string, onRetry: () => void }) {
  const [results, setResults] = useState<Array<{ type: string; title: string; subtitle?: string; href: string }>>([])
  const [loading, setLoading] = useState(Boolean(q))
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!q) return
    const controller = new AbortController()
    const { signal } = controller
    fetch('/api/search?q=' + encodeURIComponent(q), { signal })
      .then(async res => {
        if (!res.ok) throw new Error('Search failed')
        const data = await res.json()
        if (!Array.isArray(data.results)) throw new Error('Invalid results')
        if (!signal.aborted) setResults(data.results)
      })
      .catch(() => { if (!signal.aborted) setFailed(true) })
      .finally(() => { if (!signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [q])

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">Search results for &quot;{q}&quot;</h1>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500 p-4">Searching...</p>
      ) : failed ? (
        <p role="alert">Search failed. <button className="underline" onClick={onRetry}>Retry</button></p>
      ) : results.length === 0 ? (
        <p className="text-sm text-gray-500 p-4">No results found.</p>
      ) : (
        <div className="space-y-2">
          {results.map((item, i) => (
            <Link key={i} href={item.href}>
              <Card className="hover:shadow-md transition-shadow">
                <CardContent className="p-4 flex items-center gap-3">
                  <Badge variant="info">{item.type}</Badge>
                  <div>
                    <p className="text-sm font-medium text-gray-900 dark:text-white">{item.title}</p>
                    {item.subtitle && <p className="text-xs text-gray-500 dark:text-gray-400">{item.subtitle}</p>}
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
