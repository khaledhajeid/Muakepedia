import { describe, expect, it, vi } from 'vitest'

import { lookupDoi } from './doi'
import { crossrefToCsl, detectImport, fromCsl, IMPORT_MAX_CHARS } from './import'
import { importReference } from './importReference'

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

/** A fetch that answers by host, recording what was asked. */
function fakeFetch(answers: Record<string, () => Response>) {
  return vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
    const host = new URL(String(url)).host
    const answer = answers[host]
    if (!answer) throw new Error(`unexpected host ${host}`)
    return answer()
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>
}

const crossrefWork = {
  type: 'journal-article',
  title: ['Nanometre-scale thermometry in a <i>living</i> cell'],
  subtitle: [],
  'container-title': ['Nature'],
  author: [{ given: 'G.', family: 'Kucsko', sequence: 'first' }, { name: 'NV Consortium' }],
  issued: { 'date-parts': [[2013, 7, 31]] },
  volume: '500',
  issue: '7460',
  page: '54-58',
  language: 'en',
  DOI: '10.1038/NATURE12373',
  ISSN: ['0028-0836', '1476-4687'],
  URL: 'https://doi.org/10.1038/nature12373',
}

describe('detectImport', () => {
  it('tells DOIs, BibTeX and RIS apart', () => {
    expect(detectImport('10.1038/nature12373')).toBe('doi')
    expect(detectImport(' https://doi.org/10.1038/nature12373 ')).toBe('doi')
    expect(detectImport('doi:10.1038/nature12373')).toBe('doi')
    expect(detectImport('@article{key, title={x}}')).toBe('bibtex')
    expect(detectImport('TY  - BOOK\nTI  - x\nER  - ')).toBe('ris')
    expect(detectImport('https://example.com/paper')).toBeNull()
    expect(detectImport('Q42')).toBeNull()
    expect(detectImport('   ')).toBeNull()
  })
})

describe('importReference from pasted text', () => {
  it('reads BibTeX, LaTeX accents and all', async () => {
    const result = await importReference(
      '@book{k, author={G{\\"o}del, Kurt and van der Waals, Johannes}, title={{\\"U}ber formal unentscheidbare S{\\"a}tze}, publisher={Springer}, address={Wien}, year={1931}, edition={2}, isbn={978-0-306-40615-7}}',
    )
    expect(result).toMatchObject({
      ok: true,
      kind: 'bibtex',
      data: {
        type: 'book',
        title: 'Über formal unentscheidbare Sätze',
        contributors: [
          { role: 'author', kind: 'person', family: 'Gödel', given: 'Kurt' },
          { role: 'author', kind: 'person', family: 'van der Waals', given: 'Johannes' },
        ],
        year: 1931,
        publisher: 'Springer',
        publisherPlace: 'Wien',
        edition: '2',
        isbn: '9780306406157',
      },
    })
  })

  it('reads RIS, Arabic included, and marks the language', async () => {
    const result = await importReference(
      'TY  - JOUR\nAU  - الخطيب, محمد\nTI  - أثر الحرارة في النبات\nT2  - مجلة العلوم\nPY  - 2020\nVL  - 12\nIS  - 3\nSP  - 45\nEP  - 67\nER  - \n',
    )
    expect(result).toMatchObject({
      ok: true,
      kind: 'ris',
      data: {
        type: 'article-journal',
        language: 'ar',
        title: 'أثر الحرارة في النبات',
        containerTitle: 'مجلة العلوم',
        contributors: [{ family: 'الخطيب', given: 'محمد' }],
        page: '45–67',
      },
    })
  })

  it('refuses several entries, unreadable text, and overlong pastes', async () => {
    expect(await importReference('@misc{a, title={A}}\n@misc{b, title={B}}')).toEqual({
      ok: false,
      error: 'many',
    })
    expect(await importReference('@article{broken, title={x')).toEqual({
      ok: false,
      error: 'parse',
    })
    expect(await importReference('a reference I remember')).toEqual({
      ok: false,
      error: 'unrecognized',
    })
    expect(await importReference('')).toEqual({ ok: false, error: 'empty' })
    expect(await importReference(`@misc{a, note={${'x'.repeat(IMPORT_MAX_CHARS)}}}`)).toEqual({
      ok: false,
      error: 'tooLong',
    })
  })

  it('never fetches what a paste points to', async () => {
    const fetcher = fakeFetch({})
    await importReference('@misc{a, url={http://169.254.169.254/latest}, title={A}}', fetcher)
    expect(fetcher).not.toHaveBeenCalled()
  })
})

describe('fromCsl', () => {
  it('keeps only the details the type uses, and checked identifiers', () => {
    const { data } = fromCsl({
      type: 'article-journal',
      title: ' Title  with\nbreaks ',
      'container-title': 'Nature',
      publisher: 'not for journal articles',
      issued: { 'date-parts': [['2020', '2', '30']] },
      DOI: 'https://doi.org/10.1038/X',
      ISBN: 'not-an-isbn',
      ISSN: '0028-0837, 1476-4687',
      URL: 'javascript:alert(1)',
    })
    expect(data).toMatchObject({
      title: 'Title with breaks',
      containerTitle: 'Nature',
      year: 2020,
      month: 2,
      doi: '10.1038/x',
      isbn: null,
      issn: '1476-4687',
      url: null,
    })
    expect(data).not.toHaveProperty('publisher')
    expect(data).not.toHaveProperty('day')
  })

  it('maps related CSL types, and flags a guess', () => {
    expect(fromCsl({ type: 'entry-dictionary', title: 'x' }).data.type).toBe('entry-encyclopedia')
    expect(fromCsl({ type: 'post-weblog', title: 'x' }).data.type).toBe('webpage')
    const guessed = fromCsl({ type: 'graphic', title: 'x' })
    expect(guessed.data.type).toBe('book')
    expect(guessed.warnings).toEqual(['type'])
    expect(fromCsl({ type: 'book' }).warnings).toEqual(['title'])
  })

  it('keeps a web page’s address and access date', () => {
    const { data } = fromCsl({
      type: 'webpage',
      title: 'x',
      URL: 'https://www.who.int/x',
      accessed: { 'date-parts': [[2026, 11, 2]] },
    })
    expect(data).toMatchObject({ url: 'https://www.who.int/x', accessed: '2026-11-02' })
  })

  it('never turns encoded markup back into a tag', () => {
    const { data } = fromCsl({
      type: 'book',
      title: '&lt;script&gt;alert(1)&lt;/script&gt; <b>x</b>',
    })
    expect(data.title).toBe('alert(1) x')
  })
})

describe('crossrefToCsl', () => {
  it('takes the book from a chapter’s container titles and the series before it', () => {
    const csl = crossrefToCsl({
      type: 'book-chapter',
      title: ['Data Analysis'],
      subtitle: ['A Grammar'],
      'container-title': ['Use R!', 'ggplot2'],
      issued: { 'date-parts': [[null]] },
      'published-print': { 'date-parts': [[2016]] },
    })
    expect(csl).toMatchObject({
      type: 'chapter',
      title: 'Data Analysis: A Grammar',
      'container-title': 'ggplot2',
      'collection-title': 'Use R!',
      issued: { 'date-parts': [[2016]] },
    })
  })

  it('names a thesis’s university as its publisher', () => {
    const csl = crossrefToCsl({
      type: 'dissertation',
      title: ['x'],
      institution: [{ name: 'جامعة دمشق' }],
    })
    expect(csl).toMatchObject({ type: 'thesis', publisher: 'جامعة دمشق' })
  })
})

describe('lookupDoi', () => {
  it('asks Crossref first, at a fixed address, without following redirects', async () => {
    const fetcher = fakeFetch({ 'api.crossref.org': () => json(200, { message: crossrefWork }) })
    const result = await importReference('https://doi.org/10.1038/nature12373', fetcher)
    expect(result).toMatchObject({
      ok: true,
      kind: 'doi',
      data: {
        type: 'article-journal',
        title: 'Nanometre-scale thermometry in a living cell',
        containerTitle: 'Nature',
        contributors: [
          { kind: 'person', family: 'Kucsko', given: 'G.' },
          { kind: 'organization', name: 'NV Consortium' },
        ],
        year: 2013,
        page: '54–58',
        doi: '10.1038/nature12373',
        issn: '0028-0836',
        url: null,
      },
    })
    const [url, init] = fetcher.mock.calls[0]!
    expect(String(url)).toBe('https://api.crossref.org/works/10.1038%2Fnature12373')
    expect(init).toMatchObject({ redirect: 'error' })
  })

  it('falls back to DataCite for DOIs Crossref doesn’t know', async () => {
    const fetcher = fakeFetch({
      'api.crossref.org': () => json(404),
      'api.datacite.org': () =>
        json(200, { type: 'dataset', title: 'Data from: x', DOI: '10.5061/DRYAD.8515' }),
    })
    const result = await lookupDoi('10.5061/dryad.8515', fetcher)
    expect(result).toMatchObject({ ok: true, source: 'datacite' })
    expect(String(fetcher.mock.calls[1]![0])).toBe(
      'https://api.datacite.org/dois/10.5061%2Fdryad.8515',
    )
  })

  it('says whether the DOI is unknown or the service is down', async () => {
    const missing = fakeFetch({
      'api.crossref.org': () => json(404),
      'api.datacite.org': () => json(404),
    })
    expect(await lookupDoi('10.1/x', missing)).toEqual({ ok: false, error: 'doiNotFound' })
    const down = fakeFetch({ 'api.crossref.org': () => json(503) })
    expect(await lookupDoi('10.1/x', down)).toEqual({ ok: false, error: 'doiUnavailable' })
    const broken = fakeFetch({
      'api.crossref.org': () => new Response('<html>', { status: 200 }),
    })
    expect(await lookupDoi('10.1/x', broken)).toEqual({ ok: false, error: 'doiUnavailable' })
    const offline = vi.fn(async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch
    expect(await lookupDoi('10.1/x', offline)).toEqual({ ok: false, error: 'doiUnavailable' })
  })
})
