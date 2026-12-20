'use client'

import { computeGlobalSummary } from '@/lib/utils/credit-metrics'

import React, { createContext, useContext, useReducer, useCallback, useEffect } from 'react'
import type { Bureau, BureauReport, CreditData, MergedAccount, Account, AccountDiscrepancy } from '@/types'
import { parseFile } from '@/lib/parsers'
import { gzipBase64 } from '@/lib/gzip'
import { generateAIFindings } from '@/lib/utils/analysis'
import { generateDisputeItems } from '@/lib/utils/analysis'
import { useAuth } from '@/lib/auth-context'

const STORAGE_KEY = 'credit-dashboard-state'

interface CreditState {
  reports: BureauReport[]
  creditData: CreditData | null
  loading: boolean
  error: string | null
  isAnalyzing: boolean
}

type CreditAction =
  | { type: 'ADD_REPORT'; payload: BureauReport }
  | { type: 'REMOVE_REPORT'; payload: Bureau }
  | { type: 'SET_LOADING'; payload: boolean }
  | { type: 'SET_ANALYZING'; payload: boolean }
  | { type: 'SET_ERROR'; payload: string | null }
  | { type: 'RECOMPUTE' }
  | { type: 'REPLACE_STATE'; payload: { reports: BureauReport[]; creditData: CreditData | null } }
  | { type: 'HYDRATE'; payload: { reports: BureauReport[] } }

const initialState: CreditState = {
  reports: [],
  creditData: null,
  loading: false,
  error: null,
  isAnalyzing: false,
}

function computeCreditData(reports: BureauReport[]): CreditData {
  const mergedAccounts = mergeAccounts(reports)
  const globalSummary = computeGlobalSummary(reports)
  const aiFindings = generateAIFindings(reports, mergedAccounts, globalSummary)
  const disputeItems = generateDisputeItems(reports, mergedAccounts)

  return {
    reports,
    mergedAccounts,
    globalSummary,
    aiFindings,
    disputeItems,
  }
}

function mergeAccounts(reports: BureauReport[]): MergedAccount[] {
  const mergedMap = new Map<string, { creditorName: string; accountType: string; accounts: Partial<Record<Bureau, Account>> }>()

  for (const report of reports) {
    for (const account of report.accounts) {
      const key = account.creditorName.toLowerCase().replace(/[^a-z0-9]/g, '')
      const existing = mergedMap.get(key)
      if (existing) {
        existing.accounts[report.bureau] = account
      } else {
        mergedMap.set(key, {
          creditorName: account.creditorName,
          accountType: account.accountType,
          accounts: { [report.bureau]: account },
        })
      }
    }
  }

  const results: MergedAccount[] = []
  for (const [key, value] of mergedMap) {
    const discrepancies: AccountDiscrepancy[] = []
    const bureaus = Object.keys(value.accounts) as Bureau[]
    const accountEntries = Object.entries(value.accounts) as [Bureau, Account][]

    if (accountEntries.length > 1) {
      const first = accountEntries[0][1]
      for (const [bureau, acc] of accountEntries.slice(1)) {
        if (first.balance !== acc.balance) {
          discrepancies.push({
            field: 'Balance',
            values: [
              { bureau: accountEntries[0][0], value: first.balance },
              { bureau, value: acc.balance },
            ],
          })
        }
        if (first.payStatus !== acc.payStatus) {
          discrepancies.push({
            field: 'Pay Status',
            values: [
              { bureau: accountEntries[0][0], value: first.payStatus },
              { bureau, value: acc.payStatus },
            ],
          })
        }
        if (first.dateOpened !== acc.dateOpened) {
          discrepancies.push({
            field: 'Date Opened',
            values: [
              { bureau: accountEntries[0][0], value: first.dateOpened },
              { bureau, value: acc.dateOpened },
            ],
          })
        }
      }
    }

    const bestStatus = accountEntries
      .map(([, a]) => a.status)
      .sort((a, b) => {
        const order: Record<string, number> = { Open: 0, Paid: 1, Closed: 2, Derogatory: 3, Collection: 4, ChargeOff: 5 }
        return (order[a] || 0) - (order[b] || 0)
      })[0]

    results.push({
      id: `merged-${key}`,
      creditorName: value.creditorName,
      accountType: value.accountType,
      accounts: value.accounts,
      discrepancies,
      isDisputed: false,
      disputeReasons: [],
      bestStatus,
      reportedOn: bureaus,
    })
  }

  return results
}

function reducer(state: CreditState, action: CreditAction): CreditState {
  let next: CreditState
  switch (action.type) {
    case 'ADD_REPORT': {
      const filtered = state.reports.filter(r => r.bureau !== action.payload.bureau)
      const reports = [...filtered, action.payload]
      next = { ...state, reports, creditData: computeCreditData(reports), error: null }
      break
    }
    case 'REMOVE_REPORT': {
      const reports = state.reports.filter(r => r.bureau !== action.payload)
      next = { ...state, reports, creditData: reports.length > 0 ? computeCreditData(reports) : null }
      break
    }
    case 'SET_LOADING': next = { ...state, loading: action.payload }; break
    case 'SET_ANALYZING': next = { ...state, isAnalyzing: action.payload }; break
    case 'SET_ERROR': next = { ...state, error: action.payload }; break
    case 'RECOMPUTE': next = { ...state, creditData: state.reports.length > 0 ? computeCreditData(state.reports) : null }; break
    case 'REPLACE_STATE': {
      const reports = action.payload.reports
      next = { ...state, reports, creditData: reports.length > 0 ? computeCreditData(reports) : null }
      break
    }
    default: return state
  }
  return next
}

async function requestReports(url: string, options?: RequestInit) {
  const response = await fetch(url, options)
  if (!response.ok) throw new Error(response.status === 409
    ? 'The saved report changed. Reload before trying again.'
    : 'Report request failed (' + response.status + '). Please retry.')
  const body = await response.json()
  if (options?.method && !body.success) throw new Error('Change not confirmed. Reload to check.')
  return body
}

type PreviousBalances = Partial<Record<Bureau, { date: string, balance: number }>>

async function fetchServerReports(): Promise<{ reports: BureauReport[], previousBalances?: PreviousBalances, restorable: Bureau[] }> {
  const data = await requestReports('/api/reports')
  if (!Array.isArray(data.reports)) throw new Error('Invalid reports response')
  return data
}

async function saveReportToServer(report: BureauReport, replace = false, skipScore = false) {
  const payload = { ...report }
  if (payload.fileData && !payload.fileDataGzip) {
    payload.fileData = await gzipBase64(payload.fileData)
    payload.fileDataGzip = true
  }
  return requestReports('/api/reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bureau: report.bureau, data: payload, replace, skipScore }),
  })
}

interface CreditContextType {
  scoreNotices: Partial<Record<Bureau,string>>
  removed: BureauReport[]
  undoRemoval: (report: BureauReport) => Promise<void>
  previousBalances: PreviousBalances
  restorable: Bureau[]
  restoreReport: (bureau: Bureau) => Promise<void>
  state: CreditState
  initialized: boolean
  uploadFile: (file: File) => Promise<void>
  removeReport: (bureau: Bureau) => void
  clearAll: () => void
}

const CreditContext = createContext<CreditContextType | null>(null)

export function CreditProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  return <ReportSession key={user?.id ?? 'guest'}>{children}</ReportSession>
}

function ReportSession({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth()
  const [state, dispatch] = useReducer(reducer, initialState)
  const [initialized, setInitialized] = React.useState(false)

  const [removed, setRemoved] = React.useState<BureauReport[]>([])
  const [scoreNotices,setScoreNotices] = React.useState<Partial<Record<Bureau,string>>>({})
  const [previousBalances, setPreviousBalances] = React.useState<PreviousBalances>({})
  const [restorable, setRestorable] = React.useState<Bureau[]>([])
  const [readFailed, setReadFailed] = React.useState(false)
  const [retry, setRetry] = React.useState(0)
  // Hydrate on auth state change
  useEffect(() => {
    if (authLoading) return
    let cancelled = false

    if (user) {
      fetchServerReports().then(({ reports, restorable, previousBalances }) => {
        if (cancelled) return
        setScoreNotices({})
        setPreviousBalances(previousBalances || {})
        setRestorable(restorable || [])
        setReadFailed(false)
        dispatch({ type: 'REPLACE_STATE', payload: { reports, creditData: null } })
      }).catch(() => {
        if (!cancelled) setReadFailed(true)
      }).finally(() => { if (!cancelled) setInitialized(true) })
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
    return () => { cancelled = true }
  }, [user, authLoading, retry])

  const uploadFile = useCallback(async (file: File) => {
    dispatch({ type: 'SET_LOADING', payload: true })
    dispatch({ type: 'SET_ERROR', payload: null })

    try {
      const result = await parseFile(file)
      if (!result.success || !result.data) {
        dispatch({ type: 'SET_ERROR', payload: result.error || 'Failed to parse file' })
        return
      }

      const fileName = file.name
      const data = { ...result.data, filename: fileName }

      if (!data.accounts.length) throw new Error('No accounts detected. Your existing report was kept.')
      const previous = state.reports.find(r => r.bureau === data.bureau)
      if (previous && !window.confirm(
        'Replace ' + data.bureau + ' (' + previous.accounts.length + ' accounts) with ' + data.accounts.length +
        ' accounts from ' + fileName + '? Only the last previous version will be retained.'
      )) return

      if (user) {
        const { fico } = await saveReportToServer(data, !!previous)
        const message = !fico ? 'No unambiguous dated FICO score found.' :
          fico.imported ? 'FICO '+fico.score+' saved for '+fico.day+'.' :
          'Kept existing FICO entry for '+fico.day+'.'
        setScoreNotices(list => ({ ...list, [data.bureau]: message }))
        if (previous) setPreviousBalances(list => ({ ...list, [data.bureau]: { date: previous.personalInfo.reportDate, balance: previous.summary.totalBalance } }))
        if (previous) setRestorable(list => [...new Set([...list, data.bureau])])
      }
      setRemoved(list => list.filter(r => r.bureau !== data.bureau))
      dispatch({ type: 'ADD_REPORT', payload: data })
    } catch (e: unknown) {
      dispatch({ type: 'SET_ERROR', payload: e instanceof Error ? e.message : 'Upload failed' })
    } finally {
      dispatch({ type: 'SET_LOADING', payload: false })
    }
  }, [user, state.reports])

  async function restoreReport(bureau: Bureau) {
    if (!window.confirm('Swap the current and previous ' + bureau + ' reports?')) return
    dispatch({ type: 'SET_ERROR', payload: null })
    try {
      await requestReports('/api/reports?bureau=' + bureau, { method: 'PATCH' })
      setRetry(n => n + 1)
    } catch {
      dispatch({ type: 'SET_ERROR', payload: 'Restore not confirmed. Reload to check.' })
    }
  }

  async function removeReports(bureaus: Bureau[]) {
    if (!bureaus.length || !window.confirm('Remove ' + bureaus.join(', ') +
      '? Saved versions will be deleted. You can undo the current reports until you reload or sign out.')) return
    const failed: Bureau[] = []
    for (const bureau of bureaus) {
      try {
        if (user) await requestReports('/api/reports?bureau=' + bureau, { method: 'DELETE' })
        const current = state.reports.find(r => r.bureau === bureau)
        if (current) setRemoved(list => [...list.filter(r => r.bureau !== bureau), current])
        dispatch({ type: 'REMOVE_REPORT', payload: bureau })
        setScoreNotices(list => ({ ...list, [bureau]: undefined }))
        setPreviousBalances(list => ({ ...list, [bureau]: undefined }))
        setRestorable(list => list.filter(b => b !== bureau))
      } catch {
        failed.push(bureau)
      }
    }
    dispatch({ type: 'SET_ERROR', payload: failed.length ? 'Removal not confirmed for ' + failed.join(', ') + '. Retry or reload.' : null })
  }
  async function undoRemoval(report: BureauReport) {
    try {
      if (user) await saveReportToServer(report, false, true)
      dispatch({ type: 'ADD_REPORT', payload: report })
      setRemoved(list => list.filter(r => r.bureau !== report.bureau))
    } catch {
      dispatch({ type: 'SET_ERROR', payload: 'Unable to undo removal. Retry or check for a newer report.' })
    }
  }

  const removeReport = (bureau: Bureau) => removeReports([bureau])
  const clearAll = () => removeReports(state.reports.map(r => r.bureau))

  return (
    <CreditContext.Provider value={{ state, initialized: user ? initialized : !authLoading, uploadFile, removeReport, clearAll, scoreNotices, previousBalances, restorable, restoreReport, removed, undoRemoval }}>
      {readFailed && <div role="alert" className="p-3 text-center">Unable to load saved reports. <button className="underline" onClick={() => setRetry(n => n + 1)}>Retry</button></div>}
      {children}
    </CreditContext.Provider>
  )
}

export function useCredit() {
  const ctx = useContext(CreditContext)
  if (!ctx) throw new Error('useCredit must be used within CreditProvider')
  return ctx
}
