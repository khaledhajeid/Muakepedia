/*
 * The formats the cite leaf offers and the shape it is handed (P3-06). Apart from the code that
 * writes them (`./article`), so the leaf never brings citeproc into the reader's browser
 * (P5-02: it is larger than the rest of the page).
 */

export const CITE_FORMATS = ['apa', 'chicago', 'mla', 'bibtex', 'ris'] as const
export type CiteFormat = (typeof CITE_FORMATS)[number]

export type Citation = {
  /** The citation as copied: plain text (BibTeX and RIS keep their line breaks). */
  text: string
  /** The same with the container title in italics, for display and rich copying. */
  html?: string
}

export type ArticleCitations = {
  /** The fixed address of the version cited. */
  url: string
  version: string
  formats: Record<CiteFormat, Citation>
}
