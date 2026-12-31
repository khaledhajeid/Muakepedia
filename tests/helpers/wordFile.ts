import JSZip from 'jszip'

/*
 * A small Word document with one of everything the import handles (P6-01): the Title style,
 * headings, formatted text, a link, lists, a captioned table, a footnote, an equation, an image
 * and a typed list of sources.
 */

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math'
const PKG = 'http://schemas.openxmlformats.org/package/2006'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

const run = (text: string, props = '') =>
  `<w:r>${props && `<w:rPr>${props}</w:rPr>`}<w:t xml:space="preserve">${text}</w:t></w:r>`
const para = (content: string, props = '') =>
  `<w:p><w:pPr>${props}<w:bidi/></w:pPr>${content}</w:p>`
const styled = (style: string, text: string) => para(run(text), `<w:pStyle w:val="${style}"/>`)
const item = (text: string, level: number, list: number) =>
  para(run(text), `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${list}"/></w:numPr>`)
const cell = (text: string, bold = false) =>
  `<w:tc><w:tcPr/>${para(run(text, bold ? '<w:b/>' : ''))}</w:tc>`
const row = (cells: string[], bold = false) =>
  `<w:tr>${cells.map((c) => cell(c, bold)).join('')}</w:tr>`

const image =
  '<w:r><w:drawing><wp:inline><wp:extent cx="1" cy="1"/><wp:docPr id="1" name="p" descr="خلية نباتية"/>' +
  '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>' +
  '<pic:blipFill><a:blip r:embed="rImg"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'

const level = (i: number, format: string) =>
  `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${format}"/></w:lvl>`

export type WordFileOptions = {
  title: string
  /** Leaves out what must be replaced before publishing: the equation and the image. */
  plain?: boolean
}

export async function wordFile({ title, plain = false }: WordFileOptions): Promise<Buffer> {
  const body = [
    styled('Title', title),
    para(
      run('تصنع النباتات ') +
        run('غذاءها', '<w:b/>') +
        run(' بنفسها') +
        '<w:r><w:footnoteReference w:id="2"/></w:r>' +
        run('، وتحتاج إلى الماء CO') +
        run('2', '<w:vertAlign w:val="subscript"/>') +
        run('. ') +
        `<w:hyperlink r:id="rLink">${run('للمزيد')}</w:hyperlink>`,
    ),
    styled('Heading1', 'مراحل العملية'),
    item('المرحلة الضوئية', 0, 1),
    item('الأصباغ', 1, 1),
    item('المرحلة المظلمة', 0, 1),
    styled('Heading2', 'المعدلات'),
    para(run('الجدول 1: معدل البناء الضوئي')),
    `<w:tbl><w:tblPr/>${row(['النبات', 'المعدل'], true)}${row(['القمح', '20'])}</w:tbl>`,
    ...(plain
      ? []
      : [
          para(
            `<m:oMathPara><m:oMath><m:r><m:t>E</m:t></m:r><m:r><m:t>=mc</m:t></m:r></m:oMath></m:oMathPara>`,
          ),
          para(image),
          styled('Heading1', 'المراجع'),
          item('كتاب النبات', 0, 2),
        ]),
  ].join('')

  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  )
  zip.file(
    '_rels/.rels',
    `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="r1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
  )
  zip.file(
    'word/_rels/document.xml.rels',
    `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rStyles" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rNum" Type="${R}/numbering" Target="numbering.xml"/><Relationship Id="rNotes" Type="${R}/footnotes" Target="footnotes.xml"/><Relationship Id="rImg" Type="${R}/image" Target="media/p.png"/><Relationship Id="rLink" Type="${R}/hyperlink" Target="https://example.org/plants" TargetMode="External"/></Relationships>`,
  )
  zip.file(
    'word/styles.xml',
    `${HEAD}<w:styles xmlns:w="${W}">${[
      ['Title', 'Title'],
      ['Heading1', 'heading 1'],
      ['Heading2', 'heading 2'],
    ]
      .map(
        ([id, name]) =>
          `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/></w:style>`,
      )
      .join('')}</w:styles>`,
  )
  zip.file(
    'word/numbering.xml',
    `${HEAD}<w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="1">${level(0, 'bullet')}${level(1, 'bullet')}</w:abstractNum><w:abstractNum w:abstractNumId="2">${level(0, 'decimal')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num></w:numbering>`,
  )
  zip.file(
    'word/footnotes.xml',
    `${HEAD}<w:footnotes xmlns:w="${W}"><w:footnote w:id="2">${para(run('أي بالبناء الضوئي.'))}</w:footnote></w:footnotes>`,
  )
  zip.file('word/media/p.png', Buffer.from('89504e470d0a1a0a', 'hex'))
  zip.file(
    'word/document.xml',
    `${HEAD}<w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:m="${M}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body}</w:body></w:document>`,
  )
  return zip.generateAsync({ type: 'nodebuffer' })
}

/** A Buffer's own bytes as an ArrayBuffer, as a browser's `File.arrayBuffer()` gives them. */
export const arrayBuffer = (data: Uint8Array): ArrayBuffer => new Uint8Array(data).buffer
