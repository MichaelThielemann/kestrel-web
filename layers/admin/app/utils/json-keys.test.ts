import { describe, expect, it } from 'vitest'
import { repeatedJsonKey } from './json-keys'

describe('repeatedJsonKey', () => {
  it.each([
    ['at the top', '{ "a": 1, "a": 2 }', 'a'],
    ['in a nested object', '{ "a": { "b": 1, "c": [], "b": 2 } }', 'b'],
    ['in an object of a list', '[1, { "x": 1 }, { "y": 1, "y": 1 }]', 'y'],
    ['after a nested object', '{ "a": { "b": 1 }, "a": 2 }', 'a'],
    ['written once with an escape', '{ "a": 1, "\\u0061": 2 }', 'a'],
    ['with quotes and braces in it', '{ "\\"{": 1, "\\"{": 2 }', '"{'],
    ['without a character', '{ "": 1, "": 2 }', ''],
    ['named like the prototype', '{ "__proto__": 1, "__proto__": 2 }', '__proto__'],
  ])('finds a key %s', (_where, json, key) => {
    expect(repeatedJsonKey(json)).toBe(key)
  })

  it.each([
    '{ "a": 1, "b": 2 }',
    '{ "a": { "a": 1 }, "b": { "a": 1 } }',
    '[{ "a": 1 }, { "a": 1 }]',
    '{ "a": "a", "b": "a", "c": ["a", "a"] }',
    '{ "a": "\\"a\\": 1, \\"a\\": 2", "b": "{,}" }',
    '{ "a": 1, "A": 2, "a ": 3 }',
    '"a"',
    '[]',
  ])('finds none in %s', (json) => {
    expect(repeatedJsonKey(json)).toBeUndefined()
  })

  it('finds an entry added to a generated value, and none before', () => {
    let seed = 7
    const next = (below: number) => (seed = (seed * 48271) % 2147483647) % below
    const words = ['a', 'b', 'key', 'ä ö', '"', '\\', '{', '}:', ',', '\n', '']
    const word = () => words[next(words.length)] ?? ''
    const write = (depth: number, repeat: { left: boolean }): string => {
      const kind = next(depth > 3 ? 3 : 5)
      if (kind === 0) return String(next(1000) - 500)
      if (kind === 1) return JSON.stringify(word())
      if (kind === 2) return ['true', 'false', 'null'][next(3)] ?? 'null'
      if (kind === 3) return `[${Array.from({ length: next(4) }, () => write(depth + 1, repeat)).join(' , ')}]`
      const keys = [...new Set(Array.from({ length: next(5) }, word))]
      if (repeat.left && keys.length > 0) {
        repeat.left = false
        keys.splice(next(keys.length + 1), 0, keys[next(keys.length)] ?? '')
      }
      return `{${keys.map((key) => `${JSON.stringify(key)} : ${write(depth + 1, repeat)}`).join(',\n')}}`
    }
    let injected = 0
    for (let i = 0; i < 2000; i++) {
      const plain = write(0, { left: false })
      expect(() => {
        JSON.parse(plain)
      }).not.toThrow()
      expect(repeatedJsonKey(plain), plain).toBeUndefined()
      const repeat = { left: true }
      const repeated = write(0, repeat)
      if (repeat.left) continue
      injected += 1
      expect(repeatedJsonKey(repeated), repeated).toBeDefined()
    }
    expect(injected).toBeGreaterThan(300)
  })

  it('reads a megabyte without a pause', () => {
    const json = `{ "text": ${JSON.stringify('"a": '.repeat(200_000))}, "rows": [${Array.from({ length: 20_000 }, (_, i) => `{ "a": ${i} }`).join(',')}] }`
    const start = performance.now()
    expect(repeatedJsonKey(json)).toBeUndefined()
    expect(performance.now() - start).toBeLessThan(1000)
  })
})
