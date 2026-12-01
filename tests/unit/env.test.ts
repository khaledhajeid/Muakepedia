import { describe, expect, it } from 'vitest'

// Placeholder sanity check so the unit project always runs; real unit tests start in Phase 1.
describe('test environment', () => {
  it('runs on a supported Node major', () => {
    const major = Number(process.versions.node.split('.')[0])
    expect([24, 26].some((m) => major >= m)).toBe(true)
  })
})
