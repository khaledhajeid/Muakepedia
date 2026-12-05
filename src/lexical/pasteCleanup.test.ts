// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { cleanPastedHTML } from './pasteCleanup'

const clean = (html: string) => cleanPastedHTML(html).replace(/\s*\n\s*/g, '')

describe('cleanPastedHTML: Word', () => {
  const wordDoc = (body: string) => `<html xmlns:o="urn:schemas-microsoft-com:office:office">
<head><meta charset="utf-8"><style>p.MsoNormal{margin:0cm}</style></head>
<body lang=AR-SA><!--StartFragment-->${body}<!--EndFragment--></body></html>`

  const item = (level: number, marker: string, text: string, list = 'l0') =>
    `<p class=MsoListParagraphCxSpMiddle dir=RTL style='margin-right:36.0pt;text-indent:-18.0pt;mso-list:${list} level${level} lfo1;direction:rtl'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;</span></span></span><![endif]><span lang=AR-SA>${text}</span></p>`

  it('turns bulleted list paragraphs into a list and drops the typed bullet', () => {
    const out = clean(wordDoc(item(1, '·', 'أول') + item(1, '·', 'ثانٍ')))
    expect(out).toBe('<ul><li><span>أول</span></li><li><span>ثانٍ</span></li></ul>')
  })

  it('detects numbered lists, including Arabic letters', () => {
    expect(clean(wordDoc(item(1, '1.', 'أ') + item(1, '2.', 'ب')))).toMatch(/^<ol><li>/)
    expect(clean(wordDoc(item(1, 'أ-', 'س') + item(1, 'ب-', 'ص')))).toMatch(/^<ol><li>/)
    // Word's second-level bullet is a plain "o": not a number.
    expect(clean(wordDoc(item(1, 'o', 'س')))).toMatch(/^<ul>/)
  })

  it('nests levels and returns to the outer list', () => {
    const out = clean(wordDoc(item(1, '·', 'أ') + item(2, 'o', 'أ١') + item(1, '·', 'ب')))
    expect(out).toBe(
      '<ul><li><span>أ</span><ul><li><span>أ١</span></li></ul></li><li><span>ب</span></li></ul>',
    )
  })

  it('starts a new list after an ordinary paragraph or a different Word list', () => {
    const out = clean(
      wordDoc(
        item(1, '·', 'أ') +
          '<p class=MsoNormal>فاصل</p>' +
          item(1, '·', 'ب') +
          item(1, '1.', 'ج', 'l1'),
      ),
    )
    expect(out).toBe(
      '<ul><li><span>أ</span></li></ul><p>فاصل</p><ul><li><span>ب</span></li></ul><ol><li><span>ج</span></li></ol>',
    )
  })

  it('drops spacer paragraphs, <o:p>, styles, alignment, dir and lang', () => {
    const out = clean(
      wordDoc(
        `<p class=MsoNormal align=right dir=RTL style='text-align:right;margin-right:2cm;color:red'><span lang=AR-SA style='font-family:"Simplified Arabic";font-size:14pt'>نص</span><o:p></o:p></p><p class=MsoNormal><o:p>&nbsp;</o:p></p>`,
      ),
    )
    expect(out).toBe('<p><span>نص</span></p>')
  })

  it('keeps a word space that sits in its own span', () => {
    expect(
      clean(
        wordDoc(`<p><span>كلمة</span><span style='mso-spacerun:yes'> </span><span>أخرى</span></p>`),
      ),
    ).toBe('<p><span>كلمة</span> <span>أخرى</span></p>')
  })

  it('keeps bold, italic and superscript styling the editor understands', () => {
    const out = clean(
      wordDoc(
        `<p><b>غامق</b> <span style='font-weight:700;color:blue'>غامق</span> <i>مائل</i> <span style='vertical-align:super'>2</span></p>`,
      ),
    )
    expect(out).toBe(
      '<p><b>غامق</b> <span style="font-weight:700">غامق</span> <i>مائل</i> <span style="vertical-align:super">2</span></p>',
    )
  })

  it('unwraps footnote anchors and unsafe links, keeps web links', () => {
    const out = clean(
      wordDoc(
        `<p>نص<a href="#_ftn1" name="_ftnref1">[1]</a> <a href="https://example.org" target=_blank class=x>رابط</a> <a href="javascript:alert(1)">شر</a> <a href="file:///C:/a.docx">ملف</a></p>`,
      ),
    )
    expect(out).toBe('<p>نص[1] <a href="https://example.org">رابط</a> شر ملف</p>')
  })

  it('drops images, scripts and embedded objects', () => {
    const out = clean(
      wordDoc(
        `<p>قبل<img src="file:///C:/x.png"><script>alert(1)</script><iframe src="https://x"></iframe>بعد</p>`,
      ),
    )
    expect(out).toBe('<p>قبلبعد</p>')
  })
})

describe('cleanPastedHTML: Google Docs and the web', () => {
  it('keeps the Google Docs wrapper that tells the editor the paste is not bold', () => {
    const out = clean(
      `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-abc"><p dir="rtl" style="line-height:1.38;text-align:right;margin-top:0pt"><span style="font-size:11pt;font-family:Arial;color:#000000;font-weight:700;">غامق</span></p></b>`,
    )
    expect(out).toBe(
      '<b style="font-weight:normal"><p><span style="font-weight:700">غامق</span></p></b>',
    )
  })

  it('keeps a pasted table’s merged cells and drops its styling', () => {
    const out = clean(
      '<table border=1 style="width:100%"><tr><th colspan="2" style="background:red" class=x>العنصر</th></tr><tr><td rowspan=2 width=40>O</td><td>46.6</td></tr></table>',
    )
    expect(out).toBe(
      '<table><tbody><tr><th colspan="2">العنصر</th></tr><tr><td rowspan="2">O</td><td>46.6</td></tr></tbody></table>',
    )
  })

  it('shifts headings so the highest becomes h2, capped at h4', () => {
    expect(clean('<h1>أ</h1><h2>ب</h2><h3>ج</h3><h5>د</h5>')).toBe(
      '<h2>أ</h2><h3>ب</h3><h4>ج</h4><h4>د</h4>',
    )
    // Copied from a page whose sections are already h2: unchanged.
    expect(clean('<h2>أ</h2><h3>ب</h3>')).toBe('<h2>أ</h2><h3>ب</h3>')
  })

  it('removes empty headings and turns non-breaking spaces into spaces', () => {
    expect(clean('<h2> </h2><p>كلمة&nbsp;وكلمة</p>')).toBe('<p>كلمة وكلمة</p>')
  })
})
