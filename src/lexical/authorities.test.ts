import { describe, expect, it } from 'vitest'

import { AUTHORITIES, authorityLink } from './authorities'

describe('authorityLink', () => {
  it('builds each authority record address from the identifier', () => {
    expect(authorityLink('mesh', 'D009369')).toEqual({
      authority: 'mesh',
      name: 'MeSH',
      id: 'D009369',
      url: 'https://meshb.nlm.nih.gov/record/ui?ui=D009369',
    })
    expect(authorityLink('wikidata', 'Q11173')?.url).toBe('https://www.wikidata.org/wiki/Q11173')
    expect(authorityLink('chebi', '15377')?.url).toBe('https://www.ebi.ac.uk/chebi/CHEBI:15377')
    expect(authorityLink('pubchem', '2244')?.url).toBe(
      'https://pubchem.ncbi.nlm.nih.gov/compound/2244',
    )
    expect(authorityLink('ncbiTaxon', '9606')?.url).toBe(
      'https://www.ncbi.nlm.nih.gov/Taxonomy/Browser/wwwtax.cgi?id=9606',
    )
    expect(authorityLink('gbif', '2436436')?.url).toBe('https://www.gbif.org/species/2436436')
    expect(authorityLink('lcsh', 'sh85020251')?.url).toBe(
      'https://id.loc.gov/authorities/subjects/sh85020251.html',
    )
  })

  it('accepts identifiers as commonly written', () => {
    expect(authorityLink('mesh', ' d009369 ')?.id).toBe('D009369')
    expect(authorityLink('wikidata', 'q42')?.id).toBe('Q42')
    expect(authorityLink('chebi', 'CHEBI:15377')?.id).toBe('15377')
    expect(authorityLink('pubchem', 'CID 2244')?.id).toBe('2244')
    expect(authorityLink('ncbiTaxon', 'taxon:9606')?.id).toBe('9606')
    expect(authorityLink('lcsh', 'SH85020251')?.id).toBe('sh85020251')
  })

  it('refuses unknown authorities and identifiers of the wrong shape', () => {
    expect(authorityLink('orcid', '0000-0002-1825-0097')).toBeNull()
    expect(authorityLink('mesh', 'Q42')).toBeNull()
    expect(authorityLink('wikidata', 'Q0')).toBeNull()
    expect(authorityLink('chebi', '15377/../x')).toBeNull()
    expect(authorityLink('gbif', '2436436?x=<b>')).toBeNull()
    expect(authorityLink('pubchem', '')).toBeNull()
    expect(authorityLink('mesh', 42)).toBeNull()
    for (const authority of AUTHORITIES) {
      expect(authorityLink(authority, 'https://evil.example/')).toBeNull()
    }
  })
})
