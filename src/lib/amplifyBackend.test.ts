import { afterEach, describe, expect, it } from 'vitest'
import { loadLocalSandbox, parseNumericId, saveLocalSandbox } from './amplifyBackend'

function installMemoryStorage() {
  const store = new Map<string, string>()
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
    clear: () => {
      store.clear()
    },
  }
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  })
  return store
}

describe('amplifyBackend helpers', () => {
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage
  })

  it('parses valid positive integer IDs and rejects non-numeric or unsafe IDs', () => {
    expect(parseNumericId('42')).toBe(42)
    expect(parseNumericId(' 105 ')).toBe(105)
    expect(parseNumericId('demo-lab-1')).toBeNull()
    expect(parseNumericId('')).toBeNull()
    expect(parseNumericId('-5')).toBeNull()
    expect(parseNumericId('12.34')).toBeNull()
    expect(parseNumericId('999999999999999999999')).toBeNull()
  })

  it('falls back to clean seed data when localStorage contains malformed objects', () => {
    const store = installMemoryStorage()
    store.set('labpulse:demo:labs:v1', JSON.stringify([{ id: 'bad', name: 'Broken' }]))
    store.set('labpulse:demo:events:v1', JSON.stringify([]))

    const loaded = loadLocalSandbox()
    expect(loaded.labs.length).toBeGreaterThan(0)
    expect(typeof loaded.labs[0].environment).toBe('string')
    expect(Array.isArray(loaded.labs[0].resources)).toBe(true)
  })

  it('preserves valid saved sandbox labs and events', () => {
    installMemoryStorage()
    const seed = loadLocalSandbox()
    const customLabs = [{ ...seed.labs[0], name: 'Verified Custom Lab' }]
    const customEvents = seed.events.slice(0, 1)
    saveLocalSandbox(customLabs, customEvents)

    const reloaded = loadLocalSandbox()
    expect(reloaded.labs).toHaveLength(1)
    expect(reloaded.labs[0].name).toBe('Verified Custom Lab')
    expect(reloaded.events).toHaveLength(customEvents.length)
  })
})
