// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  CONTRASTS,
  currentContrast,
  currentTextSize,
  READING_STORAGE,
  readingInitScript,
  setContrast,
  setTextSize,
  TEXT_SIZES,
} from './reading'

const root = document.documentElement

const matchMedia = (more: boolean) =>
  vi.stubGlobal(
    'matchMedia',
    vi.fn((q: string) => ({
      matches: q === '(prefers-contrast: more)' && more,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  )

beforeEach(() => matchMedia(false))
afterEach(() => {
  localStorage.clear()
  delete root.dataset.textSize
  delete root.dataset.contrast
  vi.unstubAllGlobals()
})

// The init script runs as a plain script; eval it the same way.
const runInit = () => new Function(readingInitScript)()

describe('reading init script', () => {
  it('knows every non-default text size and every contrast, under the stored keys', () => {
    for (const size of TEXT_SIZES.slice(1)) {
      localStorage.setItem(READING_STORAGE.textSize, size)
      runInit()
      expect(root.dataset.textSize).toBe(size)
    }
    for (const contrast of CONTRASTS) {
      localStorage.setItem(READING_STORAGE.contrast, contrast)
      runInit()
      expect(root.dataset.contrast).toBe(contrast)
    }
  })

  it('applies stored text size and contrast before paint', () => {
    localStorage.setItem(READING_STORAGE.textSize, 'larger')
    localStorage.setItem(READING_STORAGE.contrast, 'more')
    runInit()
    expect(root.dataset.textSize).toBe('larger')
    expect(root.dataset.contrast).toBe('more')
  })

  it('ignores values it does not know, and the default size', () => {
    localStorage.setItem(READING_STORAGE.textSize, 'normal')
    localStorage.setItem(READING_STORAGE.contrast, '"><script>')
    runInit()
    expect(root.dataset.textSize).toBeUndefined()
    expect(root.dataset.contrast).toBeUndefined()
  })

  it('keeps the explicit normal contrast, so the device setting does not overrule it', () => {
    localStorage.setItem(READING_STORAGE.contrast, 'normal')
    runInit()
    expect(root.dataset.contrast).toBe('normal')
  })
})

describe('reading preferences', () => {
  it('sets and stores a text size; the default clears both', () => {
    setTextSize('largest')
    expect(root.dataset.textSize).toBe('largest')
    expect(localStorage.getItem(READING_STORAGE.textSize)).toBe('largest')
    expect(currentTextSize()).toBe('largest')
    setTextSize('normal')
    expect(root.dataset.textSize).toBeUndefined()
    expect(localStorage.getItem(READING_STORAGE.textSize)).toBeNull()
    expect(currentTextSize()).toBe('normal')
  })

  it('follows the device contrast until the reader chooses', () => {
    matchMedia(true)
    expect(currentContrast()).toBe('more')
    setContrast('normal')
    expect(currentContrast()).toBe('normal')
    expect(localStorage.getItem(READING_STORAGE.contrast)).toBe('normal')
  })

  it('still applies a choice when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    setContrast('more')
    expect(root.dataset.contrast).toBe('more')
    vi.restoreAllMocks()
  })
})
