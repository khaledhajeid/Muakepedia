/**
 * Reading preferences (P3-11): text size and contrast, chosen on an article and kept for the
 * whole site in localStorage. Each applies as an attribute on <html> (`data-text-size`,
 * `data-contrast`) that styles.css reads; with no choice made, the page keeps its defaults and
 * high contrast follows the device (`prefers-contrast: more`).
 */

export const TEXT_SIZES = ['normal', 'large', 'larger', 'largest'] as const
export type TextSize = (typeof TEXT_SIZES)[number]

export const CONTRASTS = ['normal', 'more'] as const
export type Contrast = (typeof CONTRASTS)[number]

export const READING_STORAGE = { textSize: 'textSize', contrast: 'contrast' } as const

const isTextSize = (v: unknown): v is TextSize => TEXT_SIZES.includes(v as TextSize)
const isContrast = (v: unknown): v is Contrast => CONTRASTS.includes(v as Contrast)

/** The text size in force: the attribute on <html>, else the default. */
export function currentTextSize(): TextSize {
  const v = document.documentElement.dataset.textSize
  return isTextSize(v) ? v : 'normal'
}

/** The contrast in force: an explicit choice, else what the device asks for. */
export function currentContrast(): Contrast {
  const v = document.documentElement.dataset.contrast
  if (isContrast(v)) return v
  return window.matchMedia?.('(prefers-contrast: more)').matches ? 'more' : 'normal'
}

/** Controls on this page, told at once when a setter runs (the observer reports a tick later). */
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

function store(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Storage unavailable (private mode): the choice lasts for this page only.
  }
}

/** Applies and keeps a text size; the default removes the attribute. */
export function setTextSize(size: TextSize): void {
  const root = document.documentElement
  if (size === 'normal') delete root.dataset.textSize
  else root.dataset.textSize = size
  store(READING_STORAGE.textSize, size === 'normal' ? null : size)
  notify()
}

/**
 * Applies and keeps a contrast. Both values are kept explicitly, so a reader who turns high
 * contrast off is not overruled by the device setting.
 */
export function setContrast(contrast: Contrast): void {
  document.documentElement.dataset.contrast = contrast
  store(READING_STORAGE.contrast, contrast)
  notify()
}

/** Re-renders a control when either preference changes, here or from the device. */
export function subscribeReading(onChange: () => void): () => void {
  const media = window.matchMedia?.('(prefers-contrast: more)')
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, {
    attributeFilter: ['data-text-size', 'data-contrast'],
  })
  media?.addEventListener('change', onChange)
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
    observer.disconnect()
    media?.removeEventListener('change', onChange)
  }
}

/**
 * Inline, render-blocking script that applies stored preferences before first paint, so the
 * page never reflows from one size to another. Built only from compile-time constants; a
 * stored value outside the known ones is ignored.
 */
export const readingInitScript = `(function(){try{var d=document.documentElement,s=localStorage.getItem('${READING_STORAGE.textSize}'),c=localStorage.getItem('${READING_STORAGE.contrast}');if(${JSON.stringify(TEXT_SIZES.slice(1))}.indexOf(s)>=0)d.dataset.textSize=s;if(${JSON.stringify(CONTRASTS)}.indexOf(c)>=0)d.dataset.contrast=c}catch(e){}})()`
