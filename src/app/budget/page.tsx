'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, Check, ChevronDown, Home, Info, PiggyBank, RefreshCw, Settings2, Sparkles, Wallet } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import {
  DEFAULT_RULE_SETTINGS, VIEW_OPTIONS, occurrencesPerYear, roundMoney, summarizeRulePlan, validTargets,
  type BudgetView, type RulePlan, type Targets,
} from '@/lib/utils/budget-overview'
import type { Bucket } from '@/lib/utils/budgetRule'
import './budget-overview.css'

const PayPeriodDetails = dynamic(() => import('@/components/budget/PayPeriodDetails'), {
  loading: () => <p className="rule-muted">Loading your pay-period tools…</p>,
})
const money = (value: number) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const labels: Record<Bucket, string> = { needs: 'Needs', wants: 'Wants', savings: 'Savings' }
const descriptions: Record<Bucket, string> = {
  needs: 'Your essentials: home, food, utilities, and minimum debt payments.',
  wants: 'Room for enjoyment: dining out, subscriptions, and the things you choose.',
  savings: 'Build your future: savings contributions and extra debt payoff.',
}
const icons = { needs: Home, wants: Sparkles, savings: PiggyBank }
const frequencyLabel = (value: string) => VIEW_OPTIONS.find(option => option.value === value)?.label ??
  ({ quarterly: 'Quarterly', semiannual: 'Every six months', 'not set': 'Frequency not set' }[value] || value)

export default function BudgetDashboardPage() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const [plan, setPlan] = useState<RulePlan | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [view, setView] = useState<BudgetView>('monthly')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [showSettings, setShowSettings] = useState(false)
  const [targets, setTargets] = useState<Targets>({ ...DEFAULT_RULE_SETTINGS.targets })
  const [paycheckFrequency, setPaycheckFrequency] = useState<BudgetView>('biweekly')
  const [filter, setFilter] = useState<Bucket | 'all'>('all')
  const [search, setSearch] = useState('')
  const [listOpen, setListOpen] = useState(false)
  const [cashPlanOpen, setCashPlanOpen] = useState(false)

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/budget/overview', { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Unable to load your budget.')
      setError('')
      setPlan(data.plan)
      setCanEdit(data.canEdit)
      setView(data.plan.settings.view)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load your budget.')
    } finally { setLoading(false) }
  }, [])
  useEffect(() => {
    if (!authLoading && !user) { router.push('/login'); return }
    if (!user) return
    const controller = new AbortController()
    fetch('/api/budget/overview', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Unable to load your budget.')
        return data
      })
      .then(data => {
        if (controller.signal.aborted) return
        setPlan(data.plan); setCanEdit(data.canEdit); setView(data.plan.settings.view)
      })
      .catch(reason => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Unable to load your budget.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [user, authLoading, router, load])

  const save = async (changes: object): Promise<boolean> => {
    if (!canEdit || saving) return false
    setSaving(true); setError(''); setNotice('')
    try {
      const response = await fetch('/api/budget/overview', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Unable to save your settings.')
      setPlan(data.plan); setView(data.plan.settings.view)
      setNotice('Saved to your household budget.')
      return true
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save your settings.')
      return false
    } finally { setSaving(false) }
  }
  const changeView = async (next: BudgetView) => {
    if (saving) return
    if (!canEdit) { setView(next); return }
    await save({ view: next })
  }
  const openSettings = () => {
    if (plan) { setTargets({ ...plan.settings.targets }); setPaycheckFrequency(plan.settings.paycheckFrequency) }
    setShowSettings(!showSettings)
  }
  const saveSettings = async (event: FormEvent) => {
    event.preventDefault()
    if (!validTargets(targets)) { setError('Your three percentages must total 100%.'); return }
    if (await save({ targets, paycheckFrequency })) setShowSettings(false)
  }

  if (authLoading || !user || loading) return <div className="rule-loading" role="status">Loading your household budget…</div>
  if (!plan) return <section className="rule-dashboard rule-empty"><h1>Your budget is unavailable</h1><p role="alert">{error}</p><button type="button" onClick={() => void load()}>Try again</button></section>

  const summary = summarizeRulePlan(plan, view)
  const option = VIEW_OPTIONS.find(item => item.value === view)!
  const items = plan.items.filter(item => (filter === 'all' || item.bucket === filter) && item.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name))
  const savings = summary.buckets.find(bucket => bucket.key === 'savings')!
  const needs = summary.buckets.find(bucket => bucket.key === 'needs')!
  const wants = summary.buckets.find(bucket => bucket.key === 'wants')!
  const split = [plan.settings.targets.needs, plan.settings.targets.wants, plan.settings.targets.savings].join(' / ')
  const oneTimeTotal = plan.oneTimeBills.reduce((sum, bill) => sum + (bill.amount ?? 0), 0)
  const selectedTotal = roundMoney(items.reduce((sum, item) => sum + (item.annualAmount ?? 0), 0) / option.count)

  return (
    <div className="rule-dashboard">
      <header className="rule-header">
        <div><p className="rule-eyebrow">YOUR HOUSEHOLD · YOUR PRIORITIES</p><h1>Needs. Wants. Savings.</h1>
          <p className="rule-muted">A clear {split} plan, built from your current income and recurring expenses.</p></div>
        <div className="rule-actions">
          <button type="button" onClick={() => void load()} disabled={saving} aria-label="Refresh budget"><RefreshCw size={17} /> Refresh</button>
          <button type="button" onClick={openSettings} aria-expanded={showSettings}><Settings2 size={17} /> Settings</button>
        </div>
      </header>

      <section className="rule-toolbar" aria-label="Budget view settings">
        <div><span className="rule-kicker">SEE YOUR BUDGET</span><label className="rule-view-label" htmlFor="budget-view">Choose a timeframe</label></div>
        <select id="budget-view" value={view} disabled={saving} onChange={event => void changeView(event.target.value as BudgetView)}>
          {VIEW_OPTIONS.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}
        </select>
        <p>{view === 'biweekly' ? 'Every 14 days · 26 periods per year' : view === 'semimonthly' ? 'Two periods each month · 24 per year' : 'Average recurring amounts · ' + option.count + ' period' + (option.count === 1 ? '' : 's') + ' per year'}</p>
      </section>

      {error && <div className="rule-message rule-warning" role="alert">{error}</div>}
      <div className="rule-save-status" role="status" aria-live="polite">{saving ? 'Saving…' : notice ? <><Check size={15} /> {notice}</> : null}</div>

      {showSettings && <section className="rule-panel rule-settings" aria-label="Budget settings">
        <h2>Make the plan yours</h2>
        <p className="rule-muted">The standard split is 50% Needs, 30% Wants, and 20% Savings. Your targets must add up to 100%.</p>
        {!canEdit && <p className="rule-message">Only the budget owner can save settings. You can still switch timeframes and explore the plan.</p>}
        <form onSubmit={saveSettings}>
          <fieldset disabled={!canEdit || saving}>
            <div className="rule-settings-grid">
              {(['needs', 'wants', 'savings'] as const).map(key => <label key={key}>{labels[key]} target (%)<input type="number" min="0" max="100" step="1" required value={targets[key]} onChange={event => setTargets({ ...targets, [key]: Number(event.target.value) })} /></label>)}
            </div>
            <label className="rule-frequency-setting">Latest paycheck frequency
              <select value={paycheckFrequency} onChange={event => setPaycheckFrequency(event.target.value as BudgetView)}>
                {VIEW_OPTIONS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <p className="rule-muted">Used only when there are no active income schedules. This sets how often your paycheck arrives; it does not change your viewing timeframe.</p>
            <div className="rule-actions"><button type="submit" className="rule-primary">Save settings</button><button type="button" onClick={() => setTargets({ ...DEFAULT_RULE_SETTINGS.targets })}>Reset to 50 / 30 / 20</button></div>
          </fieldset>
        </form>
      </section>}

      <nav className="rule-mobile-glance" aria-label="Budget buckets at a glance">
        {summary.buckets.map(bucket => <button key={bucket.key} type="button" onClick={() => { setFilter(bucket.key); setListOpen(true); document.getElementById('recurring-details')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>
          <span>{labels[bucket.key]}</span><strong>{money(bucket.planned)}</strong>
          <small>{plan.settings.targets[bucket.key]}% target<br />{money(bucket.target)}</small>
        </button>)}
      </nav>

      <section className="rule-income" aria-label="Income and allocation summary">
        <div><span className="rule-kicker">TAKE-HOME INCOME</span><strong>{money(summary.income)}<small> / {option.unit}</small></strong><p>After taxes and payroll deductions</p></div>
        <div><span className="rule-kicker">{summary.incomplete ? 'KNOWN PLANNED AMOUNTS' : 'TOTAL PLANNED'}</span><strong>{money(summary.allocated)}</strong><p>Recurring bills + scheduled contributions</p></div>
        <div className={summary.unassigned < 0 ? 'rule-negative' : ''}><span className="rule-kicker">{summary.unassigned < 0 ? 'OVER INCOME BY' : 'NOT YET ASSIGNED'}</span><strong>{money(Math.abs(summary.unassigned))}</strong><p>{summary.unassigned < 0 ? 'Your recurring plan needs an adjustment' : 'Not automatically counted as savings'}</p></div>
      </section>

      <section className="rule-buckets" aria-label="Needs Wants and Savings">
        {summary.buckets.map(bucket => {
          const Icon = icons[bucket.key]
          const savingsBucket = bucket.key === 'savings'
          const gap = savingsBucket ? Math.max(0, bucket.difference) : Math.max(0, -bucket.difference)
          const status = summary.income === 0 ? 'Add income to compare' :
            savingsBucket ? (gap > 0 ? money(gap) + ' more to reach your target' : 'Savings target covered') :
              (gap > 0 ? money(gap) + ' above your target' : money(bucket.difference) + ' within your target')
          return <button type="button" key={bucket.key} className={'rule-bucket rule-' + bucket.key} onClick={() => { setFilter(bucket.key); setListOpen(true); document.getElementById('recurring-details')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>
            <div className="rule-bucket-heading"><span className="rule-bucket-icon"><Icon size={23} /></span><span>{plan.settings.targets[bucket.key]}% target</span></div>
            <h2>{labels[bucket.key]}</h2><p className="rule-bucket-description">{descriptions[bucket.key]}</p>
            <span className="rule-kicker">{bucket.unknownCount ? 'KNOWN PLANNED' : 'PLANNED'} / {option.unit.toUpperCase()}</span>
            <strong className="rule-bucket-amount">{money(bucket.planned)}</strong>
            <div className="rule-target-line"><span>Target</span><strong>{money(bucket.target)}</strong></div>
            <div className="rule-progress" role="meter" aria-label={labels[bucket.key] + ' target progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={bucket.target > 0 ? Math.min(100, Math.round(bucket.planned / bucket.target * 100)) : 0}><span style={{ width: (bucket.target > 0 ? Math.min(100, bucket.planned / bucket.target * 100) : 0) + '%' }} /></div>
            <p className={'rule-bucket-status' + (gap > 0 && summary.income > 0 ? ' rule-attention' : '')}>{status}</p>
            <p className="rule-share">{bucket.percentOfIncome === null ? '—' : bucket.percentOfIncome.toFixed(1) + '%'} of income · {bucket.items.length} item{bucket.items.length === 1 ? '' : 's'}{bucket.unknownCount > 0 ? ' · ' + bucket.unknownCount + ' unknown' : ''}{bucket.estimatedCount > 0 ? ' · ' + bucket.estimatedCount + ' estimated' : ''}</p>
            <span className="rule-details-link">View {labels[bucket.key].toLowerCase()} <ArrowRight size={15} /></span>
          </button>
        })}
      </section>

      <section className="rule-insight">
        <PiggyBank size={24} aria-hidden="true" />
        <div><h2>{summary.incomplete ? 'A few amounts still need attention' : summary.unassigned < 0 ? 'Your plan is over your take-home income' : savings.difference > 0 ? 'Give your savings a place in the plan' : 'Your savings target is planned'}</h2>
          <p>{summary.incomplete ? 'Unknown amounts are flagged, not treated as free money. Fill them in before relying on what is left.' :
            summary.unassigned < 0 ? 'Review your largest needs and wants below. The red balance stays visible so you can adjust the plan.' :
            savings.difference > 0 ? 'Your savings target is ' + money(savings.target) + ' per ' + option.unit + '. Add a scheduled contribution using the pay-period tools, or move an extra debt payment into Savings.' :
            'Keep your contributions going. These are planned allocations, not a confirmation that money has been transferred.'}</p>
          <p className="rule-insight-detail">Needs + Wants: {money(needs.planned + wants.planned)} · Planned Savings: {money(savings.planned)}</p>
        </div>
      </section>

      <details className="rule-panel rule-method">
        <summary><Info size={18} /> Where these numbers come from <ChevronDown size={16} /></summary>
        <p>These are average recurring allocations, not the bills due within a specific calendar window. Weekly uses 52 periods, biweekly 26, twice-monthly 24, monthly 12, and yearly 1. For exact payday coverage, open your pay-period cash plan below.</p>
        <h3>Income used</h3>
        {plan.incomeSources.length ? <ul>{plan.incomeSources.map((source, index) => <li key={index}><strong>{source.name}</strong>: {money(source.amount)} · {frequencyLabel(source.frequency)}{source.assumed ? ' (assumed cadence; change in Settings)' : ''}</li>)}</ul> : <p>No recorded take-home income yet.</p>}
        <p>Income schedules take priority over paychecks so the same pay is not counted twice. Current bank balances and accumulated savings are not new income. Category limits and bank transactions are not added on top of the bills. Minimum debt payments are Needs; additional payoff can be assigned to Savings. Payroll retirement deductions are already outside take-home income and are not added again.</p>
        <Link href="/budget/paychecks">Manage paychecks <ArrowRight size={14} /></Link>
      </details>

      {plan.warnings.length > 0 && <aside className="rule-message rule-warning" aria-label="Budget data notes"><h2>Keep your plan accurate</h2><ul>{plan.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul></aside>}

      <details className="rule-panel" id="recurring-details" open={listOpen} onToggle={event => setListOpen(event.currentTarget.open)}>
        <summary>Your recurring plan <span>{plan.items.length} items</span><ChevronDown size={18} /></summary>
        <p className="rule-muted">Suggested buckets come from each bill name. Review them and move any item to the bucket that fits your household. Your choices are saved across devices.</p>
        <div className="rule-list-controls">
          <label>Show<select value={filter} onChange={event => setFilter(event.target.value as Bucket | 'all')}><option value="all">All buckets</option>{(['needs', 'wants', 'savings'] as const).map(key => <option key={key} value={key}>{labels[key]}</option>)}</select></label>
          <label className="rule-search">Find an expense<input type="search" placeholder="Search your recurring items" value={search} onChange={event => setSearch(event.target.value)} /></label>
          <p>{money(selectedTotal)} / {option.unit}{summary.incomplete ? ' (known amounts)' : ''}</p>
        </div>
        <ul className="rule-item-list">{items.map(item => <li key={item.key}>
          <div className="rule-item-name"><strong>{item.name}</strong><small>{item.amount === null ? 'Unknown amount' : money(item.amount)} · {frequencyLabel(item.frequency)} · {item.assigned ? 'Your choice' : 'Suggested'}{item.estimated ? ' · Estimated' : ''}</small></div>
          <strong className="rule-item-amount">{item.annualAmount === null ? 'Unknown' : money(roundMoney(item.annualAmount / occurrencesPerYear(view)!))}<small> / {option.unit}</small></strong>
          <label className="rule-item-bucket"><span className="sr-only">Bucket for {item.name}</span><select value={item.bucket} disabled={!canEdit || saving} onChange={event => void save({ assignment: { key: item.key, bucket: event.target.value } })}>{(['needs', 'wants', 'savings'] as const).map(key => <option key={key} value={key}>{labels[key]}</option>)}</select></label>
          <Link className="rule-item-edit" href={item.source === 'bill' ? '/budget/bills?bill=' + item.key.split(':')[1] : '/budget#pay-period-tools'} onClick={() => { if (item.source === 'reserve') setCashPlanOpen(true) }}>Edit <ArrowRight size={13} /></Link>
        </li>)}</ul>
        {items.length === 0 && <p className="rule-empty">No matching recurring items. Add bills or a savings reserve to build this part of your plan.</p>}
        <div className="rule-actions rule-list-footer"><Link href="/budget/bills">Manage household bills <ArrowRight size={15} /></Link><button type="button" onClick={() => { setCashPlanOpen(true); document.getElementById('pay-period-tools')?.scrollIntoView({ behavior: 'smooth' }) }}>Add income or savings contributions</button></div>
      </details>

      {plan.oneTimeBills.length > 0 && <details className="rule-panel"><summary>One-time bills to plan for <span>{money(oneTimeTotal)} known</span><ChevronDown size={17} /></summary>
        <p className="rule-muted">These unpaid bills are shown separately. They do not repeat every week or month and are not included in recurring totals. Check their due dates in your cash plan.</p>
        <ul className="rule-one-time">{plan.oneTimeBills.map(bill => <li key={bill.id}><Link href={'/budget/bills?bill=' + bill.id}>{bill.name}</Link><span>{bill.amount === null ? 'Unknown' : money(bill.amount)} · {bill.dueDate?.slice(0, 10) || 'No due date'}</span></li>)}</ul>
      </details>}

      <nav className="rule-shortcuts" aria-label="Budget shortcuts">
        <Link href="/budget/bills"><Home size={21} /><span><strong>Household bills</strong><small>Amounts, dates, and recurring costs</small></span><ArrowRight size={17} /></Link>
        <Link href="/budget/paychecks"><Wallet size={21} /><span><strong>Income & paychecks</strong><small>Keep take-home pay up to date</small></span><ArrowRight size={17} /></Link>
        <Link href="/budget/goals"><PiggyBank size={21} /><span><strong>Savings goals</strong><small>Build toward what matters</small></span><ArrowRight size={17} /></Link>
      </nav>

      <details id="pay-period-tools" className="rule-cash-plan" open={cashPlanOpen} onToggle={event => setCashPlanOpen(event.currentTarget.open)}>
        <summary><span><strong>Your pay-period cash plan & tools</strong><small>Exact due dates, available accounts, income schedules, and reserves</small></span><ChevronDown size={20} /></summary>
        {cashPlanOpen && <PayPeriodDetails />}
        {cashPlanOpen && <button type="button" className="rule-reload" onClick={() => void load()}>Refresh the 50/30/20 overview after making changes</button>}
      </details>
    </div>
  )
}
