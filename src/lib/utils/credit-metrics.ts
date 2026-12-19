import type { Bureau, BureauReport, FicoScores, GlobalSummary } from '@/types'

export function computeGlobalSummary(reports: BureauReport[]): GlobalSummary {
  // A single labeled source avoids guessing which accounts overlap.
  const source = [...reports].sort((a, b) =>
    b.accounts.length - a.accounts.length || a.bureau.localeCompare(b.bureau)
  )[0]
  const s = source.summary
  let balance = 0, limit = 0
  for (const account of source.accounts) {
    if (account.accountType !== 'Revolving' || !account.creditLimit || account.creditLimit <= 0) continue
    balance += Math.round(account.balance * 100)
    limit += Math.round(account.creditLimit * 100)
  }
  return {
    sourceBureau: source.bureau,
    totalAccounts: s.totalAccounts, totalOpen: s.openAccounts, totalClosed: s.closedAccounts,
    totalDerogatory: s.derogatoryAccounts, totalChargeOffs: s.chargeOffs,
    totalCollections: s.collections, totalLateAccounts: s.lateAccounts,
    totalHardInquiries: s.hardInquiries, totalSoftInquiries: s.softInquiries,
    totalPublicRecords: s.publicRecords, totalBankruptcies: s.bankruptcies,
    totalBalance: s.totalBalance, totalCreditLimit: limit / 100,
    totalCreditUtilization: limit > 0 ? balance / limit * 100 : 0,
  }
}


const BUREAUS: Bureau[] = ['Experian', 'Equifax', 'TransUnion']
interface BureauImpact {
  bureau: Bureau
  currentScore: number
  newScore: number
  impact: number
  affected: number
}

export function simulateAction(actionIds: string[], reports: BureauReport[], baseScores: FicoScores): BureauImpact[] {
  return BUREAUS.flatMap((bureau): BureauImpact[] => {
    const currentScore = baseScores[bureau]?.score
    if (currentScore == null || currentScore < 300 || currentScore > 850) return []
    const report = reports.find(r => r.bureau === bureau)

    if (!report) return []

    const s = report.summary
    let totalImpact = 0
    let totalAffected = 0

    for (const actionId of actionIds) {
      switch (actionId) {
        case 'pay_down': {
          if (s.creditUtilization > 10) {
            const reduction = s.creditUtilization - 10
            totalImpact += Math.min(Math.floor(reduction / 5) * 8, 45)
            totalAffected += report.accounts.filter(a => a.creditLimit && (a.balance / a.creditLimit) > 0.3).length
          }
          break
        }
        case 'remove_late': {
          if (s.lateAccounts > 0) {
            totalImpact += Math.min(s.lateAccounts * 12, 50)
            totalAffected += s.lateAccounts
          }
          break
        }
        case 'remove_collection': {
          if (s.collections > 0) {
            totalImpact += Math.min(s.collections * 20, 40)
            totalAffected += s.collections
          }
          break
        }
        case 'remove_chargeoff': {
          if (s.chargeOffs > 0) {
            totalImpact += Math.min(s.chargeOffs * 15, 45)
            totalAffected += s.chargeOffs
          }
          break
        }
        case 'remove_inquiries': {
          if (s.hardInquiries > 3) {
            const excess = s.hardInquiries - 3
            totalImpact += Math.min(excess * 5, 20)
            totalAffected += excess
          }
          break
        }
        case 'open_card': {
          const mixBonus = s.totalAccounts > 0 && report.accounts.every(a => a.accountType === 'Revolving') ? 10 : 0
          totalImpact += -5 + mixBonus
          totalAffected += 1
          break
        }
      }
    }

    const impact = Math.min(totalImpact, 100)
    const newScore = Math.max(300, Math.min(850, currentScore + impact))
    return [{ bureau, currentScore, newScore, impact: newScore - currentScore, affected: totalAffected }]
  })
}
