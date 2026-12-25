// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { applyStoredSettings, InitScript } from './InitScript'

const root = document.documentElement

afterEach(() => {
  localStorage.clear()
  delete root.dataset.theme
  delete root.dataset.textSize
  delete root.dataset.contrast
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('applyStoredSettings', () => {
  it('puts the stored theme, text size and contrast back on <html>', () => {
    localStorage.setItem('theme', 'dark')
    localStorage.setItem('textSize', 'larger')
    localStorage.setItem('contrast', 'more')
    applyStoredSettings()
    expect(root.dataset).toMatchObject({ theme: 'dark', textSize: 'larger', contrast: 'more' })
  })

  it('ignores values it does not know', () => {
    localStorage.setItem('theme', 'sepia')
    localStorage.setItem('textSize', 'huge')
    localStorage.setItem('contrast', 'less')
    applyStoredSettings()
    expect(root.dataset.theme).toBeUndefined()
    expect(root.dataset.textSize).toBeUndefined()
    expect(root.dataset.contrast).toBeUndefined()
  })
})

describe('InitScript rendered in the browser', () => {
  it('marks the tag as data, warns about nothing and reapplies the settings', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const error = vi.spyOn(console, 'error')
    localStorage.setItem('theme', 'dark')
    const host = document.body.appendChild(document.createElement('div'))
    await act(async () => createRoot(host).render(<InitScript code="window.ran=true" />))
    expect(host.querySelector('script')?.getAttribute('type')).toBe('text/plain')
    expect(error).not.toHaveBeenCalled()
    expect(root.dataset.theme).toBe('dark')
  })
})
