import { describe, expect, it } from 'vitest'
import { parseNumericId } from './amplifyBackend'

describe('amplifyBackend helpers', () => {
  it('parses valid positive integer IDs and rejects non-numeric or unsafe IDs', () => {
    expect(parseNumericId('42')).toBe(42)
    expect(parseNumericId(' 105 ')).toBe(105)
    expect(parseNumericId('demo-lab-1')).toBeNull()
    expect(parseNumericId('')).toBeNull()
    expect(parseNumericId('-5')).toBeNull()
    expect(parseNumericId('12.34')).toBeNull()
    expect(parseNumericId('999999999999999999999')).toBeNull()
  })
})
