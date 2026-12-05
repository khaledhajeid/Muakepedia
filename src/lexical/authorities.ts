/**
 * External authority links (P2-07): a term's identifier in a scientific authority file (MeSH,
 * Wikidata, ChEBI, …), cited inline as "MeSH: D009369" and linked to the authority's record.
 * Only the authority and the identifier are stored. The address is built from a fixed pattern
 * per authority, so a stored identifier can only ever link to that authority's own site. The
 * infobox (P2-08) uses the same list.
 */

export const AUTHORITY_BLOCK = 'authority'

export const AUTHORITIES = [
  'mesh',
  'wikidata',
  'chebi',
  'pubchem',
  'ncbiTaxon',
  'gbif',
  'lcsh',
] as const
export type Authority = (typeof AUTHORITIES)[number]

type Spec = {
  /** The authority's own name, as printed before the identifier. */
  name: string
  /** Canonical form of an identifier as typed (case, prefixes), before it is checked. */
  normalize: (id: string) => string
  pattern: RegExp
  url: (id: string) => string
}

const digits = (id: string) => id

export const AUTHORITY_SPECS: Record<Authority, Spec> = {
  mesh: {
    name: 'MeSH',
    normalize: (id) => id.toUpperCase(),
    // Descriptors (D…) and supplementary concepts (C…).
    pattern: /^[CD]\d{6,9}$/,
    url: (id) => `https://meshb.nlm.nih.gov/record/ui?ui=${id}`,
  },
  wikidata: {
    name: 'Wikidata',
    normalize: (id) => id.toUpperCase(),
    pattern: /^Q[1-9]\d{0,11}$/,
    url: (id) => `https://www.wikidata.org/wiki/${id}`,
  },
  chebi: {
    name: 'ChEBI',
    normalize: (id) => id.replace(/^chebi:/i, ''),
    pattern: /^[1-9]\d{0,8}$/,
    url: (id) => `https://www.ebi.ac.uk/chebi/CHEBI:${id}`,
  },
  pubchem: {
    name: 'PubChem',
    normalize: (id) => id.replace(/^cid:?/i, ''),
    pattern: /^[1-9]\d{0,11}$/,
    url: (id) => `https://pubchem.ncbi.nlm.nih.gov/compound/${id}`,
  },
  ncbiTaxon: {
    name: 'NCBI Taxonomy',
    normalize: (id) => id.replace(/^(?:ncbi)?taxon:/i, ''),
    pattern: /^[1-9]\d{0,9}$/,
    url: (id) => `https://www.ncbi.nlm.nih.gov/Taxonomy/Browser/wwwtax.cgi?id=${id}`,
  },
  gbif: {
    name: 'GBIF',
    normalize: digits,
    pattern: /^[1-9]\d{0,10}$/,
    url: (id) => `https://www.gbif.org/species/${id}`,
  },
  lcsh: {
    name: 'LCSH',
    normalize: (id) => id.toLowerCase(),
    pattern: /^sh\d{8,10}$/,
    url: (id) => `https://id.loc.gov/authorities/subjects/${id}.html`,
  },
}

export const isAuthority = (value: unknown): value is Authority =>
  AUTHORITIES.includes(value as Authority)

export type AuthorityLink = { authority: Authority; name: string; id: string; url: string }

/**
 * The record an identifier points to, or null when the authority is unknown or the identifier
 * isn't of its shape. Spaces are ignored and known prefixes (`CHEBI:`, `CID`) dropped.
 */
export function authorityLink(authority: unknown, identifier: unknown): AuthorityLink | null {
  if (!isAuthority(authority) || typeof identifier !== 'string') return null
  const spec = AUTHORITY_SPECS[authority]
  const id = spec.normalize(identifier.replace(/\s+/g, ''))
  if (!spec.pattern.test(id)) return null
  return { authority, name: spec.name, id, url: spec.url(id) }
}
