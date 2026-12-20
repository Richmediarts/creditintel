import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ScoreTrends } from '@/components/ScoreTrends'
import { ArrowUpRight, CalendarDays, ChartNoAxesCombined, CreditCard, Upload, Wallet, CircleAlert } from 'lucide-react'
import type { Bureau, CreditData, FicoScores } from '@/types'
import { useCredit } from '@/lib/store/creditStore'
import { computeGlobalSummary } from '@/lib/utils/credit-metrics'
import { upcoming, balanceChange, reportDay, type DueBill } from '@/lib/utils/overview'

const bureaus: Bureau[] = ['Experian','Equifax','TransUnion']
const cash = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format
const date = (day?: string) => day ? new Date(day+'T12:00:00').toLocaleDateString('en-US', {
  month:'short', day:'numeric', year:'numeric'
}) : 'Date unavailable'
const panel = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900'
const muted = 'text-sm text-slate-600 dark:text-slate-300'
const action = 'inline-flex min-h-11 items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-300'
const row = 'flex flex-wrap items-center justify-between gap-x-3 py-2 border-t border-slate-200 dark:border-slate-700'
const number = 'my-2 text-2xl xl:text-3xl font-semibold tracking-tight tabular-nums'

function Meter({ value }: {value:number}) {
  return <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
    <div className="h-full rounded-full bg-blue-500" style={{width: Math.max(0,Math.min(value,100))+'%'}} />
  </div>
}

function useResource<T>(url:string, key:string) {
  const [result,setResult] = useState<T | null>()
  useEffect(() => {
    const controller = new AbortController()
    fetch(url,{signal:controller.signal, cache:'no-store'}).then(async response => {
      if (!response.ok) throw new Error()
      const data = await response.json()
      if (!controller.signal.aborted) setResult(data[key] ?? null)
    }).catch(() => { if (!controller.signal.aborted) setResult(null) })
    return () => controller.abort()
  },[url,key])
  return result
}

export function CreditOverview({data}: {data: CreditData}) {
  const {previousBalances} = useCredit()
  const bills = useResource<DueBill[]>('/api/budget/bills?unpaid=true','bills')
  const scores = useResource<FicoScores>('/api/fico-scores','scores')
  const {bill,remaining,undated} = upcoming(bills || [])
  const billLink = bill ? '/budget/bills?bill='+bill.id : '/budget/bills'
  const {reports, globalSummary:g, mergedAccounts, aiFindings} = data
  const source = reports.find(r => r.bureau === g.sourceBureau)!
  const stamp = g.sourceBureau+' · '+date(reportDay(source.personalInfo.reportDate))
  const usage = g.totalCreditUtilization
  const changes = reports.flatMap(r => {
    const change = balanceChange(r.personalInfo.reportDate,r.summary.totalBalance,previousBalances[r.bureau])
    return change ? [{...change,bureau:r.bureau}] : []
  })
  const unmatched = reports.length > 1 ? mergedAccounts.filter(a => a.reportedOn.length === 1).length : 0
  const differences = mergedAccounts.filter(a => a.discrepancies.length).length
  const urgent = aiFindings.filter(f => f.severity === 'high').length
  const tasks = [
    unmatched && [unmatched+(unmatched === 1 ? ' account' : ' accounts')+' on only one report','Compare','/comparison'],
    differences && [differences+(differences === 1 ? ' account' : ' accounts')+' with conflicting details','Compare','/comparison'],
    urgent && [urgent+(urgent === 1 ? ' high-priority finding' : ' high-priority findings'),'Review','/ai-analysis'],
    undated && [undated+(undated === 1 ? ' unpaid bill' : ' unpaid bills')+' without a valid date','Check bills','/budget/bills'],
    bill && [(bill.payee_name || 'Bill')+' · '+(bill.due_date_status === 'estimated' ? 'estimated ' : '')+date(bill.due_date),'View bill',billLink],
  ].filter((t): t is string[] => Array.isArray(t))
  const changed = changes.filter(c => c.delta !== 0).length
  const warning = bills === null || scores === null
  return <div className="space-y-4 text-base text-slate-950 dark:text-slate-50 [overflow-wrap:anywhere] [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-blue-500">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Credit overview</h1>
      <Link href="/upload" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-700 px-4 font-medium text-white hover:bg-blue-800"><Upload size={18}/>Upload report</Link>
    </div>
    {(warning || changed > 0 || unmatched + differences + urgent + undated > 0) &&
      <div className="flex flex-wrap items-center gap-x-3 rounded-xl bg-amber-50 px-4 py-2 text-amber-950 dark:bg-amber-950 dark:text-amber-100">
        <CircleAlert size={20}/><span className="flex-1 basis-40">{warning ? 'Some data could not load' : 'Needs review'}
          {changed > 0 && ' · Balance changed on '+changed+(changed === 1 ? ' report' : ' reports')}</span>
        <a href={changed ? '#changes' : scores === null ? '#bureaus' : warning ? '#metrics' : '#attention'} className="inline-flex min-h-11 items-center font-semibold underline">Review</a>
      </div>}
    <div id="metrics" className="scroll-mt-24 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <section className={panel}>
        <h2 className="flex items-center gap-2 font-medium"><CreditCard size={20} className="text-blue-500"/>Revolving use</h2>
        <p className={number}>{g.totalCreditLimit ? usage.toFixed(1)+'%' : 'No limit reported'}</p>
        {g.totalCreditLimit > 0 && <><p>{cash(usage*g.totalCreditLimit/100)} of {cash(g.totalCreditLimit)}</p><Meter value={usage}/></>}
        <p className={muted+' mt-3'}>{stamp}</p>
      </section>
      <section className={panel}>
        <h2 className="flex items-center gap-2 font-medium"><Wallet size={20} className="text-blue-500"/>Reported balance</h2>
        <p className={number}>{cash(g.totalBalance)}</p>
        <p>{g.totalAccounts} accounts · most reported</p>
        <p className={muted+' mt-3'}>{stamp}</p>
      </section>
      <Link href={billLink} className="order-first rounded-2xl bg-blue-950 p-5 text-white hover:bg-blue-900 sm:order-last sm:col-span-2 xl:col-span-1">
        <h2 className="flex items-center gap-2 font-medium"><CalendarDays size={20}/>Next payment<ArrowUpRight className="ml-auto" size={18}/></h2>
        <p className={number}>{bills === null ? 'Bills unavailable' : !bills ? 'Loading…' : !bill ? 'No dated bills' : remaining === null ? 'Amount unknown' : (bill.amount_status === 'estimated' ? '≈ ' : '')+cash(remaining)}</p>
        {bill && <p>{bill.payee_name || 'Unpaid bill'}</p>}
        <p className="mt-3 text-sm text-blue-100">{bill ? (bill.due_date_status === 'estimated' ? 'Estimated due ' : 'Due ')+date(bill.due_date) : 'View budget bills'}</p>
      </Link>
    </div>
    <div className="grid gap-4 md:grid-cols-[1.25fr_1fr]">
      <section id="attention" className={panel+' scroll-mt-24'}>
        <h2 className="mb-3 text-lg font-semibold">Needs attention</h2>
        {tasks.map(([label,title,href]) => <div key={label} className={row}>
          <span>{label}</span><Link className={action} href={href}>{title}<ArrowUpRight size={16}/></Link>
        </div>)}
        {!tasks.length && <p className={muted}>{bills ? 'No open tasks from available reports.' : 'Check bills for payment details.'}</p>}
      </section>
      <section id="changes" className={panel+' scroll-mt-24'}>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold"><ChartNoAxesCombined size={20}/>Changes since last report</h2>
        {changes.map(c => <div key={c.bureau} className={row}>
          <span>{c.bureau} balance</span><strong className="tabular-nums">{c.delta > 0 ? '+' : ''}{cash(c.delta)}</strong>
          <p className={muted+' w-full'}>{date(c.start)} → {date(c.end)}</p>
        </div>)}
        {!changes.length && <p className={muted}>Balance changes appear after two dated reports from the same bureau.</p>}
        <Link href="/fico-scores" className={action}>Manage FICO scores <ArrowUpRight size={16}/></Link>
      </section>
    </div>
    <section id="bureaus" className={panel+' scroll-mt-24'}>
      <h2 className="mb-3 text-lg font-semibold">Bureau reports</h2>
      {bureaus.map(b => {
        const report = reports.find(r => r.bureau === b)
        const metrics = report && computeGlobalSummary([report])
        const score = scores?.[b]
        return <div key={b} className="grid items-center gap-3 border-t border-slate-200 py-4 last:pb-0 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_auto] dark:border-slate-700">
          <div><h3 className="font-semibold">{b}</h3><p className={muted}>{report ? date(reportDay(report.personalInfo.reportDate)) : 'No report'}</p></div>
          <div>{score?.score != null ? <><p>FICO {score.score}</p><p className={muted}>Updated {date(reportDay(score.dateUpdated?.slice(0,10)))}</p></> :
            <Link href="/fico-scores" className={action}>{scores === null ? 'Scores unavailable' : scores ? 'Add score' : 'Loading…'}</Link>}</div>
          <div>{metrics?.totalCreditLimit ? <>Revolving use {metrics.totalCreditUtilization.toFixed(1)}%<Meter value={metrics.totalCreditUtilization}/></> : <span className={muted}>Utilization unavailable</span>}</div>
          <Link aria-label={(report ? 'Review ' : 'Upload ')+b} className={action} href={report ? '/report-viewer?bureau='+b : '/upload'}>{report ? 'Review' : 'Upload'}<ArrowUpRight size={16}/></Link>
        </div>
      })}
    </section>
    {scores && <ScoreTrends scores={scores}/>}
    <nav aria-label="Credit shortcuts" className={panel+' flex flex-wrap justify-between gap-x-4 !py-2'}>
      {[['Accounts','summary'],['Inquiries','inquiries'],['Disputes','disputes'],['Letters','letters'],['Export','export']].map(([label,path]) =>
        <Link className={action} key={path} href={'/'+path}>{label}<ArrowUpRight size={16}/></Link>)}
    </nav>
  </div>
}
