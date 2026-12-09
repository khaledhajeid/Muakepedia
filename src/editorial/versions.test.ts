import { describe, expect, it } from 'vitest'

import { isNotice, nextVersion, parseVersion } from './versions'

describe('versions (Doc 2 §9.1)', () => {
  it('starts at 1.0, raises the minor number for a minor correction, the major otherwise', () => {
    expect(nextVersion(null, 'first')).toBe('1.0')
    expect(nextVersion('1.0', 'minor')).toBe('1.1')
    expect(nextVersion('1.9', 'minor')).toBe('1.10')
    expect(nextVersion('1.10', 'substantial')).toBe('2.0')
    expect(nextVersion('2.3', 'restore')).toBe('3.0')
  })

  it('counts an article published before versions as 1.0', () => {
    expect(nextVersion(null, 'minor')).toBe('1.1')
    expect(nextVersion('garbage', 'substantial')).toBe('2.0')
  })

  it('reads only major.minor', () => {
    expect(parseVersion('12.4')).toEqual([12, 4])
    for (const bad of ['1', '1.0.0', 'v1.0', '', null, 1.0]) expect(parseVersion(bad)).toBeNull()
  })

  it('announces substantial corrections and restorations to readers', () => {
    expect(isNotice('substantial')).toBe(true)
    expect(isNotice('restore')).toBe(true)
    expect(isNotice('minor')).toBe(false)
    expect(isNotice('first')).toBe(false)
  })
})

describe('displayVersion', () => {
  it('writes a version with Arabic-Indic digits and the Arabic decimal separator', async () => {
    const { displayVersion } = await import('./versions')
    expect(displayVersion('2.10')).toBe('٢٫١٠')
  })
})
