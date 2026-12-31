import { equationMark } from './marks'
import { articleFromHtml, type ImportedArticle } from './toLexical'

/*
 * Reads a Word file (.docx) into an article (P6-01), in the editor's own browser: the file
 * itself is never sent to the server, only the text taken from it. mammoth turns the document
 * into HTML by its styles (Heading 1, Title, Quote…), which src/import/toLexical.ts turns into
 * the body. Both libraries load when a file is first read.
 *
 * mammoth drops Word's equations without a word, so each is first replaced by a mark that
 * shows where it stood.
 */

export const WORD_MAX_BYTES = 40 * 1024 * 1024

export type FileProblem = 'tooLarge' | 'oldFormat' | 'unreadable' | 'empty'
export class ImportFileError extends Error {
  constructor(readonly problem: FileProblem) {
    super(problem)
  }
}

/** Old Office files (.doc, .xls) and password-protected ones share this container. */
export const isOldOffice = (data: ArrayBuffer) => {
  const head = new Uint8Array(data.slice(0, 4))
  return head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0
}

const STYLES = [
  "p[style-name='Title'] => h1.mk-title:fresh",
  "p[style-name='Subtitle'] => p:fresh",
  "p[style-name='Quote'] => blockquote > p:fresh",
  "p[style-name='Intense Quote'] => blockquote > p:fresh",
  "r[style-name='Emphasis'] => em",
]

const PARTS = ['word/document.xml', 'word/footnotes.xml', 'word/endnotes.xml']

/** Word's equations in a part's XML, each replaced by a run of text marking its place. */
export function markEquations(xml: string): string {
  const replace = (found: string) => {
    const text = [...found.matchAll(/<m:t(?:\s[^>]*)?>([^<]*)<\/m:t>/g)].map((m) => m[1]).join('')
    return `<w:r><w:t xml:space="preserve">${equationMark(text)}</w:t></w:r>`
  }
  return xml
    .replace(/<m:oMathPara(?:\s[^>]*)?>[\s\S]*?<\/m:oMathPara>/g, replace)
    .replace(/<m:oMath(?:\s[^>]*)?>[\s\S]*?<\/m:oMath>/g, replace)
}

export async function readWord(
  data: ArrayBuffer,
  fileName: string,
  parse?: (html: string) => Document,
): Promise<ImportedArticle> {
  if (data.byteLength > WORD_MAX_BYTES) throw new ImportFileError('tooLarge')
  if (isOldOffice(data)) throw new ImportFileError('oldFormat')
  let html: string
  try {
    const [{ default: JSZip }, { default: mammoth }] = await Promise.all([
      import('jszip'),
      import('mammoth'),
    ])
    const zip = await JSZip.loadAsync(data)
    if (!zip.file('word/document.xml')) throw new ImportFileError('unreadable')
    for (const part of PARTS) {
      const xml = await zip.file(part)?.async('string')
      if (xml?.includes('<m:oMath')) zip.file(part, markEquations(xml))
    }
    const input = await zip.generateAsync({ type: 'arraybuffer' })
    const result = await mammoth.convertToHtml(
      // The browser's build of mammoth reads `arrayBuffer`, Node's (tests) `buffer`.
      { arrayBuffer: input, buffer: input } as { arrayBuffer: ArrayBuffer },
      {
        styleMap: STYLES,
        includeEmbeddedStyleMap: false,
        // Only where an image stood matters here, not its data.
        convertImage: mammoth.images.imgElement(async () => ({ src: '#' })),
      },
    )
    html = result.value
  } catch (error) {
    if (error instanceof ImportFileError) throw error
    throw new ImportFileError('unreadable')
  }
  const title = fileName.replace(/\.docx$/i, '').replace(/[_]+/g, ' ')
  const article = articleFromHtml(html, title, parse)
  if (!article.counts.words) throw new ImportFileError('empty')
  return article
}
