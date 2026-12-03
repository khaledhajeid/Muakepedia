/**
 * ORCID iDs (https://support.orcid.org/hc/en-us/articles/360006897674): sixteen
 * characters in four hyphenated groups, the last a ISO 7064 MOD 11-2 check character
 * (0–9 or X). Accepts the bare iD or its orcid.org URL; stores the bare form.
 */
const ORCID = /^(\d{4})-?(\d{4})-?(\d{4})-?(\d{3}[\dX])$/

export function normalizeOrcid(value: string): string | null {
  const bare = value
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?orcid\.org\//i, '')
    .toUpperCase()
  const match = ORCID.exec(bare)
  if (!match) return null
  const id = match.slice(1).join('-')
  return checkDigit(id.replace(/-/g, '').slice(0, 15)) === id.at(-1) ? id : null
}

function checkDigit(digits: string): string {
  let total = 0
  for (const d of digits) total = (total + Number(d)) * 2
  const result = (12 - (total % 11)) % 11
  return result === 10 ? 'X' : String(result)
}

export const orcidUrl = (id: string) => `https://orcid.org/${id}`
