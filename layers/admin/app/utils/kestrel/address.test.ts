import { describe, expect, it } from 'vitest'
import { SLUG_MAX_LENGTH } from '@michaelthielemann/kestrel-contracts/helpers/content-schema'
import { addressOf, fitAddress, numberedAddress } from './address'

const words = (count: number) => Array.from({ length: count }, () => 'word').join('-')

describe('fitAddress', () => {
  it('leaves an address within the bound as it is', () => {
    expect(fitAddress('a'.repeat(SLUG_MAX_LENGTH))).toBe('a'.repeat(SLUG_MAX_LENGTH))
  })

  it('cuts at the last hyphen within the bound and never ends in a hyphen', () => {
    const cut = fitAddress(words(80))
    expect(cut).toBe(words(51))
    expect(cut.length).toBeLessThanOrEqual(SLUG_MAX_LENGTH)
  })

  it('keeps a word that ends exactly at the bound', () => {
    const head = `${'a'.repeat(SLUG_MAX_LENGTH - 5)}-bbbb`
    expect(fitAddress(`${head}-cccc`)).toBe(head)
  })

  it('cuts a single long word at the bound', () => {
    expect(fitAddress('a'.repeat(SLUG_MAX_LENGTH + 20))).toBe('a'.repeat(SLUG_MAX_LENGTH))
  })
})

describe('addressOf', () => {
  it('makes an address that fits from a title of any length', () => {
    expect(addressOf('Über uns')).toBe('ueber-uns')
    expect(addressOf('word '.repeat(80))).toBe(words(51))
  })
})

describe('numberedAddress', () => {
  it('appends the number', () => {
    expect(numberedAddress('about', 2)).toBe('about-2')
  })

  it('keeps room for the number, so the copies of a long address stay distinct', () => {
    const base = 'a'.repeat(SLUG_MAX_LENGTH)
    const copies = [2, 3, 20].map((n) => numberedAddress(base, n))
    expect(new Set(copies).size).toBe(3)
    for (const copy of copies) expect(copy.length).toBe(SLUG_MAX_LENGTH)
    expect(copies[0]).toBe(`${'a'.repeat(SLUG_MAX_LENGTH - 2)}-2`)
  })

  it('cuts a long address of words before the number', () => {
    expect(numberedAddress(words(51), 2)).toBe(`${words(50)}-2`)
  })
})

describe('fitAddress where the only hyphen is in the first half', () => {
  it('cuts inside the word, so most of the address is kept', () => {
    expect(fitAddress(`a-${'b'.repeat(300)}`)).toBe(`a-${'b'.repeat(253)}`)
  })
})
