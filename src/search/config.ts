import type { Settings } from 'meilisearch'

/*
 * The search index (P3-12): one Meilisearch index holding every public entry readers can
 * search — articles, concepts of the term base and classification nodes — told apart by
 * `kind`. Searchable text is folded (`./fold`) into `s_*` attributes that are never shown;
 * the display copies (`title`, `summary`, …) are shown but not searched.
 */

export const KINDS = ['article', 'concept', 'node'] as const
export type SearchKind = (typeof KINDS)[number]

/** Read at call time, so tests and scripts can point the sync elsewhere. */
export function searchEnv() {
  const host = process.env.MEILI_HOST?.trim()
  // Meilisearch Cloud: the project's Default Admin API Key. Locally: the compose master key.
  const apiKey = (process.env.MEILI_ADMIN_KEY || process.env.MEILI_MASTER_KEY)?.trim()
  const index = process.env.MEILI_INDEX?.trim() || 'muakepedia'
  // Queries (P3-13) use a search-only key where one is set, so the page never holds a key that
  // can write. Server-side only either way: neither key reaches the browser.
  const searchKey = process.env.MEILI_SEARCH_KEY?.trim() || apiKey
  return {
    host,
    apiKey,
    searchKey,
    index,
    /** Saves sync to the index only with a host, a key and the sync not switched off. */
    enabled: Boolean(host && apiKey) && process.env.SEARCH_SYNC !== 'off',
  }
}

/**
 * Ranked: a hit in the title outranks one in other names, then the summary, the body, the
 * clitic stems and last the synonyms expanded into the entry (`./synonyms`).
 */
export const SEARCHABLE = [
  's_title',
  's_names',
  'code',
  's_summary',
  's_body',
  's_stems',
  's_syn',
] as const

/** The text attributes, for finding the entries that mention a name. */
export const TEXT_ATTRIBUTES = ['s_title', 's_names', 's_summary', 's_body', 's_stems'] as const

export const DISPLAYED = [
  'id',
  'kind',
  'code',
  'href',
  'title',
  'titleEn',
  'summary',
  'domain',
  'field',
  'level',
  'publishedAt',
] as const

export const INDEX_SETTINGS: Settings = {
  searchableAttributes: [...SEARCHABLE],
  displayedAttributes: [...DISPLAYED],
  // P3-13's facets: kind, domain (L1 code), field (L2 code), article level; `nodes` holds the
  // whole placement chain so a node page can search its subtree.
  filterableAttributes: ['kind', 'domain', 'field', 'level', 'nodes'],
  sortableAttributes: ['publishedAt'],
  // Restrict language detection to what the text is: Arabic with English names and terms.
  // Queries pass the same `locales` (see `SEARCH_LOCALES`).
  localizedAttributes: [{ attributePatterns: ['s_*'], locales: ['ara', 'eng'] }],
  typoTolerance: {
    disableOnAttributes: ['code'],
    disableOnNumbers: true,
  },
  pagination: { maxTotalHits: 1000 },
  // Charabia splits the article off as a word of its own, which would otherwise match nearly
  // every entry. Only «ال»: Meilisearch guesses each stop word's language with no locale and
  // stores many Arabic words in Persian spelling («في» → «فی»), where queries never meet them.
  stopWords: ['ال'],
  // Expanded into the documents instead, for the same reason (`./synonyms`).
  synonyms: {},
}

export const SEARCH_LOCALES = ['ara', 'eng'] as const

/** Members of one synonym group beyond this are dropped (a runaway term record). */
export const MAX_SYNONYMS_PER_GROUP = 20
