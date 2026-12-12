export interface CardIdentity {
  id: number; last_four?: string | null; institution?: string | null; name?: string | null
}
export function creditCardIssuer(value: string | null | undefined): string {
  const text = String(value || '').toLowerCase().replace(/[^a-z0-9]/g,'')
  if (/^(capitalone|cap1)/.test(text)) return 'capitalone'
  if (/^creditone/.test(text)) return 'creditone'
  if (/^navyfederal/.test(text)) return 'navyfederal'
  if (/^synchrony/.test(text)) return 'synchrony'
  return text.replace(/(?:bank|financial|corporation|inc|llc|na)+$/g,'')
}
/** Four digits alone never identify an account across different issuers. */
export function matchUnlinkedCreditCard<T extends CardIdentity>(cards: T[], lastFour: string, institution: string): T | null {
  const issuer = creditCardIssuer(institution)
  if (!issuer || !/^\d{4}$/.test(lastFour)) return null
  const matches = cards.filter(card => card.last_four === lastFour && creditCardIssuer(card.institution || card.name) === issuer)
  return matches.length === 1 ? matches[0] : null
}
