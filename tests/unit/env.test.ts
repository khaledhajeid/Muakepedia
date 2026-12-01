import { describe, expect, it } from 'vitest'

// Placeholder sanity check so the unit project always runs; real unit tests start in Phase 1.
describe('test environment', () => {
  it('runs on a supported Node major', () => {
    const major = Number(process.versions.node.split('.')[0])
    // engines: ^24 || >=26 (odd majors are not supported)
    expect(major === 24 || major >= 26).toBe(true)
  })
})
