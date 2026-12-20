import type { BureauReport } from '@/types'
import { validScore, type Observation } from '../score-history'
import { reportDay } from '../utils/overview'

// Match a score field, never a nearby number in an account or explanatory paragraph.
const field = /^(?:(?:experian|equifax|trans ?union)\s*[:|–-]?\s+)?(?:your |current )?fico\s*(?:credit )?score(?:\s*8(?!\d))?(?:\s+is)?\s*[:=–-]?\s*(\d{3})(?:\s+(?:poor|fair|good|very good|excellent|exceptional))?(?:\s+(?:as of|score date)\s*:?\s*(.+))?$/i
const heading = /^(?:(?:experian|equifax|trans ?union)\s*[:|–-]?\s+)?(?:your |current )?fico\s*(?:credit )?score(?:\s*8)?\s*[:=-]?$/i
const scoreDate = /^(?:(?:fico )?score date|score as of|as of)\s*:?\s*(.*)$/i
const reportDate = /^(?:report date|date generated|date created|date prepared|report as of)\s*:\s*(.+)$/i

export function reportFico(report: Pick<BureauReport,'rawText'|'personalInfo'|'bureau'>): Observation | null {
  if (typeof report.rawText !== 'string' || !/fico/i.test(report.rawText)) return null
  const lines = report.rawText.replace(/[®™]/g,'').replace(/\(R\)/gi,'')
    .split(/[\r\n]+/).map(line => line.trim().replace(/\s+/g,' ')).filter(Boolean)
  const dates = new Set<string>()
  const scores = new Set<number>()
  const explicit = new Set<string>()
  const fallback = report.personalInfo?.reportDate
  const parsed = typeof fallback === 'string' && reportDay(fallback)
  if (parsed) dates.add(parsed)
  for (let i=0; i<lines.length; i++) {
    const line = lines[i]
    const header = line.match(reportDate)
    if (header) dates.add(reportDay(header[1]) || '')
    if (!/fico/i.test(line)) continue
    const split = heading.test(line)
    const match = (split ? line+' '+lines[i+1] : line).match(field)
    if (!match) continue
    if (/(?:example|sample|simulat|estimat|hypothetical|previous|illustrat|projected)/i.test(lines[i-1] || '')) return null
    const next = lines[i+(split ? 2 : 1)] || ''
    const score = Number(match[1])
    if (!validScore(score) || /^(?:-|–|to |through )\s*\d{3}/i.test(next)) return null
    scores.add(score)
    if (score === 300 && /^850\b/.test(next)) return null
    for (const when of [match[2],next.match(scoreDate)?.[1],lines[i-1]?.match(scoreDate)?.[1]]) {
      if (when !== undefined) explicit.add(reportDay(when) || '')
    }
  }
  if (scores.size !== 1) return null
  // Avoid assigning a composite report or a mismatched filename to the wrong bureau.
  const names = report.rawText.match(/\b(?:experian|equifax|trans\s?union)\b/gi) || []
  if (!names.length || names.some(n => n.replace(/\s/g,'').toLowerCase() !== report.bureau.toLowerCase())) return null
  const source = explicit.size ? explicit : dates
  const [day] = source
  const latest = new Date(Date.now()+14*3600000).toISOString().slice(0,10)
  if (source.size !== 1 || !day || day > latest) return null
  return { day, score:[...scores][0] }
}
