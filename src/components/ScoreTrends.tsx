import type { Bureau, FicoScores } from '@/types'
import type { Observation } from '@/lib/score-history'

const colors = {
  Experian:'text-blue-700 dark:text-blue-300',
  Equifax:'text-emerald-700 dark:text-emerald-300',
  TransUnion:'text-purple-700 dark:text-purple-300',
}
const stamp = (day:string) => new Date(day+'T12:00:00').toLocaleDateString('en-US',{
  month:'short', day:'numeric', year:'numeric'
})
const month = (day:string) => Number(day.slice(0,4))*12 + Number(day.slice(5,7))
const change = (n:number) => n > 0 ? '+'+n : String(n)

function Trend({bureau,points}:{bureau:Bureau,points:Observation[]}) {
  const first = points[0], last = points.at(-1)
  if (!last || points.length < 2) return <p className="mt-3 text-sm">
    {last ? 'First entry · '+last.score+' on '+stamp(last.day)+'. Add another date to see a trend.' : 'Add scores on two dates to see a trend.'}
  </p>
  const values = points.map(p => p.score)
  const low = Math.max(300,Math.floor(Math.min(...values)/10)*10-10)
  const high = Math.min(850,Math.ceil(Math.max(...values)/10)*10+10)
  const start = Date.parse(first.day), span = Date.parse(last.day)-start
  const x = (p:Observation) => 38+230*(Date.parse(p.day)-start)/span
  const y = (p:Observation) => 106-92*(p.score-low)/(high-low)
  const delta = last.score-points[points.length-2].score
  return <>
    <div className="mt-2 flex flex-wrap items-baseline justify-between gap-1 tabular-nums">
      <strong className="text-xl">{first.score} → {last.score}</strong>
      <span className="text-sm">{change(delta)} since previous</span>
    </div>
    <svg viewBox="0 0 280 120" role="img" aria-label={bureau+' score trend, '+first.score+' to '+last.score+' from '+stamp(first.day)+' to '+stamp(last.day)} className={'w-full '+colors[bureau]}>
      {[high,(low+high)/2,low].map(n => {
        const level = 106-92*(n-low)/(high-low)
        return <g key={n}>
          <text x="0" y={level+5} fontSize="14" fill="currentColor">{n}</text>
          <path d={'M34 '+level+' H274'} stroke="currentColor" opacity=".2" strokeDasharray="4 3"/>
        </g>
      })}
      {points.map((p,i) => {
        const prev = points[i-1]
        return <g key={p.day}>
          {prev && month(p.day)-month(prev.day)<=1 &&
            <line x1={x(prev)} y1={y(prev)} x2={x(p)} y2={y(p)} stroke="currentColor" strokeWidth="2.5"/>}
          <circle cx={x(p)} cy={y(p)} r="4" fill="currentColor"><title>{stamp(p.day)} · {p.score}</title></circle>
        </g>
      })}
    </svg>
    <div className="flex flex-wrap justify-between gap-2 text-sm"><span>{stamp(first.day)}</span><span>{stamp(last.day)}</span></div>
    <details className="mt-2">
      <summary className="cursor-pointer py-3 font-medium text-blue-700 dark:text-blue-300">View {points.length} entries</summary>
      <table className="w-full text-left text-sm tabular-nums" aria-label={bureau+' score history'}>
        <thead><tr><th>Date</th><th>Score</th><th className="text-right">Change</th></tr></thead>
        <tbody>{points.map((p,i) => <tr key={p.day} className="border-t border-slate-200 dark:border-slate-700">
          <td className="py-2">{stamp(p.day)}</td><td>{p.score}</td>
          <td className="text-right">{i ? change(p.score-points[i-1].score) : '—'}</td>
        </tr>).reverse()}</tbody>
      </table>
    </details>
  </>
}

export function ScoreTrends({scores}:{scores:FicoScores}) {
  return <section className="space-y-3 text-slate-900 dark:text-slate-100">
    <h2 className="text-xl font-semibold">FICO score history</h2>
    <p className="text-sm text-slate-600 dark:text-slate-300">Each chart has its own scale. Gaps mark months with no entries.</p>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {(Object.keys(colors) as Bureau[]).map(bureau =>
        <article key={bureau} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <h3 className={'font-semibold '+colors[bureau]}>{bureau}</h3>
          <Trend bureau={bureau} points={scores[bureau]?.history || []}/>
        </article>)}
    </div>
  </section>
}
