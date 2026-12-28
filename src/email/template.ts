import { ar } from '@/i18n/ar'

import { siteURL } from './site'

/*
 * The house email (P4-04): every email the encyclopedia sends is set by this one template, in
 * Arabic and right to left, after DESIGN.md's printed leaf. The site's name in rubric over a
 * short full-ink rule, the text in a Naskh face, the apparatus (who, what, which code) in the
 * sans, the action a rubric link and never a filled button (the Rubric-Only Rule), a hairline
 * then the colophon. Tables and inline styles, as email clients need; a dark scheme for those
 * that honour `prefers-color-scheme`. No web fonts: nothing in an email calls a third party.
 *
 * Each email also goes as plain text, the same words in the same order. Every value is escaped;
 * links are the site's own (`siteURL`), never taken from a request.
 */

export type EmailField = {
  label: string
  value: string
  /** A Latin run (a code, an address): set left to right. */
  latin?: boolean
}

export type EmailSpec = {
  /** The line inbox lists show beside the subject. */
  preview?: string
  greeting?: string
  /** Paragraphs; a line break inside one is kept. */
  body: readonly string[]
  /** Apparatus rows under the text: label and value. */
  fields?: readonly EmailField[]
  /** A passage set apart: what someone wrote, quoted whole. */
  quote?: { label: string; text: string }
  action?: { label: string; url: string }
  /** Why this email came, and what to do if it shouldn't have. */
  footer: string
}

export type RenderedEmail = { html: string; text: string }

const C = {
  paper: '#f8f9fa',
  ink: '#1e1e24',
  muted: '#55555f',
  rubric: '#5c1d3a',
  rule: '#e8d5dd',
  paperNight: '#1e1e24',
  inkNight: '#fbf5f7',
  mutedNight: '#a9a3ac',
  rubricNight: '#d2a6b6',
  ruleNight: '#3a3440',
} as const

const TEXT_FACE = "Amiri,'Noto Naskh Arabic','Geeza Pro','Traditional Arabic',serif"
const LABEL_FACE = "'Noto Sans Arabic','Segoe UI',Tahoma,sans-serif"

export const escapeHTML = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  )

/** Escaped, line breaks kept. */
const lines = (value: string) => escapeHTML(value).replace(/\r?\n/g, '<br>')

const STYLE = `
:root{color-scheme:light dark;supported-color-schemes:light dark}
body{margin:0;padding:0;-webkit-text-size-adjust:100%}
a{color:${C.rubric}}
@media (prefers-color-scheme:dark){
.mk-page{background:${C.paperNight}!important}
.mk-ink{color:${C.inkNight}!important}
.mk-muted{color:${C.mutedNight}!important}
.mk-rubric,.mk-rubric a,a.mk-rubric{color:${C.rubricNight}!important}
.mk-rule{border-color:${C.ruleNight}!important}
.mk-rule-strong{border-color:${C.inkNight}!important}
}`

export function renderEmail(spec: EmailSpec): RenderedEmail {
  const site = siteURL()
  const name = ar.site.name

  const paragraph = (text: string, last = false) =>
    `<p class="mk-ink" style="margin:0 0 ${last ? 0 : 16}px;font-family:${TEXT_FACE};font-size:19px;line-height:1.9;color:${C.ink};">${lines(text)}</p>`

  const fieldRows = (spec.fields ?? [])
    .map(
      (f) =>
        `<tr><td class="mk-muted" style="padding:4px 0 4px 16px;font-family:${LABEL_FACE};font-size:14px;line-height:1.6;color:${C.muted};white-space:nowrap;vertical-align:top;">${escapeHTML(f.label)}</td><td class="mk-ink" style="padding:4px 0;font-family:${LABEL_FACE};font-size:14px;line-height:1.6;color:${C.ink};"${f.latin ? ' dir="ltr" lang="en"' : ''}>${lines(f.value)}</td></tr>`,
    )
    .join('')

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHTML(name)}</title>
<style>${STYLE}</style>
</head>
<body class="mk-page" style="margin:0;padding:0;background:${C.paper};">
${spec.preview ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHTML(spec.preview)}</div>` : ''}
<table role="presentation" class="mk-page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.paper};">
<tr><td align="center" style="padding:32px 20px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl" style="max-width:560px;text-align:right;">
<tr><td style="padding:0 0 12px;">
<a href="${escapeHTML(site)}" class="mk-rubric" style="font-family:${TEXT_FACE};font-size:20px;font-weight:bold;line-height:1.4;color:${C.rubric};text-decoration:none;">${escapeHTML(name)}</a>
</td></tr>
<tr><td style="padding:0 0 28px;"><div class="mk-rule-strong" style="width:96px;border-top:1px solid ${C.ink};font-size:0;line-height:0;">&nbsp;</div></td></tr>
<tr><td>
${spec.greeting ? paragraph(spec.greeting) : ''}
${spec.body.map((p, i) => paragraph(p, i === spec.body.length - 1 && !fieldRows && !spec.quote && !spec.action)).join('\n')}
${fieldRows ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" dir="rtl" style="margin:8px 0 ${spec.quote || spec.action ? 20 : 0}px;">${fieldRows}</table>` : ''}
${
  spec.quote
    ? `<p class="mk-muted" style="margin:0 0 8px;font-family:${LABEL_FACE};font-size:14px;color:${C.muted};">${escapeHTML(spec.quote.label)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${spec.action ? 24 : 0}px;"><tr><td class="mk-rule mk-ink" style="padding:14px 18px;border:1px solid ${C.rule};font-family:${TEXT_FACE};font-size:19px;line-height:1.9;color:${C.ink};">${lines(spec.quote.text)}</td></tr></table>`
    : ''
}
${
  spec.action
    ? `<p style="margin:0 0 10px;font-family:${LABEL_FACE};font-size:14px;font-weight:bold;"><a href="${escapeHTML(spec.action.url)}" class="mk-rubric" style="color:${C.rubric};text-decoration:underline;text-underline-offset:4px;">${escapeHTML(spec.action.label)}</a></p>
<p class="mk-muted" style="margin:0 0 4px;font-family:${LABEL_FACE};font-size:14px;line-height:1.6;color:${C.muted};">${escapeHTML(ar.email.linkFallback)}</p>
<p dir="ltr" style="margin:0;font-family:${LABEL_FACE};font-size:14px;line-height:1.6;text-align:left;word-break:break-all;"><a href="${escapeHTML(spec.action.url)}" class="mk-rubric" style="color:${C.rubric};">${escapeHTML(spec.action.url)}</a></p>`
    : ''
}
</td></tr>
<tr><td style="padding:32px 0 0;"><div class="mk-rule" style="border-top:1px solid ${C.rule};font-size:0;line-height:0;">&nbsp;</div></td></tr>
<tr><td class="mk-muted" style="padding:14px 0 0;font-family:${LABEL_FACE};font-size:14px;line-height:1.7;color:${C.muted};">
${lines(spec.footer)}<br>
${escapeHTML(name)} · <span dir="ltr" lang="en"><a href="${escapeHTML(site)}" class="mk-rubric" style="color:${C.rubric};">${escapeHTML(site.replace(/^https?:\/\//, ''))}</a></span>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`

  const text = [
    spec.greeting,
    ...spec.body,
    (spec.fields ?? []).map((f) => `${f.label}: ${f.value}`).join('\n') || undefined,
    spec.quote ? `${spec.quote.label}\n${spec.quote.text}` : undefined,
    spec.action ? `${spec.action.label}:\n${spec.action.url}` : undefined,
    `—\n${spec.footer}\n${name} · ${site}`,
  ]
    .filter((part): part is string => Boolean(part))
    .join('\n\n')

  return { html, text }
}
