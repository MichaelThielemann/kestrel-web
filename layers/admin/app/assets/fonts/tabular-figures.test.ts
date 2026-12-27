import { readFileSync } from 'node:fs'
import { brotliDecompressSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'

const KNOWN_TAGS = [
  'cmap',
  'head',
  'hhea',
  'hmtx',
  'maxp',
  'name',
  'OS/2',
  'post',
  'cvt ',
  'fpgm',
  'glyf',
  'loca',
  'prep',
  'CFF ',
  'VORG',
  'EBDT',
  'EBLC',
  'gasp',
  'hdmx',
  'kern',
  'LTSH',
  'PCLT',
  'VDMX',
  'vhea',
  'vmtx',
  'BASE',
  'GDEF',
  'GPOS',
  'GSUB',
]

function woff2Tables(file: Buffer): Map<string, Buffer> {
  let at = 48
  const base128 = () => {
    let value = 0
    let byte: number
    do {
      byte = file.readUInt8(at++)
      value = value * 128 + (byte & 0x7f)
    } while (byte & 0x80)
    return value
  }
  const entries = Array.from({ length: file.readUInt16BE(12) }, () => {
    const flags = file.readUInt8(at++)
    let tag = KNOWN_TAGS[flags & 0x3f] ?? ''
    if ((flags & 0x3f) === 0x3f) {
      tag = file.toString('latin1', at, at + 4)
      at += 4
    }
    const original = base128()
    const transformed = tag === 'glyf' || tag === 'loca' ? flags >> 6 !== 3 : flags >> 6 !== 0
    return { tag, length: transformed ? base128() : original }
  })
  const data = brotliDecompressSync(file.subarray(at, at + file.readUInt32BE(20)))
  let offset = 0
  return new Map(entries.map(({ tag, length }) => [tag, data.subarray(offset, (offset += length))]))
}

function glyphOf(cmap: Buffer, code: number): number {
  for (let record = 0; record < cmap.readUInt16BE(2); record++) {
    const table = cmap.subarray(cmap.readUInt32BE(8 + record * 8))
    if (table.readUInt16BE(0) !== 4) continue
    const size = table.readUInt16BE(6)
    for (let segment = 0; segment < size; segment += 2) {
      const start = table.readUInt16BE(16 + size + segment)
      if (code < start || code > table.readUInt16BE(14 + segment)) continue
      const delta = table.readUInt16BE(16 + size * 2 + segment)
      const rangeAt = 16 + size * 3 + segment
      const range = table.readUInt16BE(rangeAt)
      const glyph = range === 0 ? code : table.readUInt16BE(rangeAt + range + (code - start) * 2)
      return (glyph + delta) & 0xffff
    }
  }
  return 0
}

function coverage(table: Buffer): number[] {
  const count = table.readUInt16BE(2)
  if (table.readUInt16BE(0) === 1) return Array.from({ length: count }, (_, i) => table.readUInt16BE(4 + i * 2))
  return Array.from({ length: count }, (_, i) => {
    const start = table.readUInt16BE(4 + i * 6)
    return Array.from({ length: table.readUInt16BE(6 + i * 6) - start + 1 }, (_, n) => start + n)
  }).flat()
}

function replacedByTabular(gsub: Buffer): Set<number> {
  const features = gsub.subarray(gsub.readUInt16BE(6))
  const lookups = gsub.subarray(gsub.readUInt16BE(8))
  const glyphs = new Set<number>()
  for (let i = 0; i < features.readUInt16BE(0); i++) {
    if (features.toString('latin1', 2 + i * 6, 6 + i * 6) !== 'tnum') continue
    const feature = features.subarray(features.readUInt16BE(6 + i * 6))
    for (let j = 0; j < feature.readUInt16BE(2); j++) {
      const lookup = lookups.subarray(lookups.readUInt16BE(2 + feature.readUInt16BE(4 + j * 2) * 2))
      for (let k = 0; k < lookup.readUInt16BE(4); k++) {
        let type = lookup.readUInt16BE(0)
        let subtable = lookup.subarray(lookup.readUInt16BE(6 + k * 2))
        if (type === 7) {
          type = subtable.readUInt16BE(2)
          subtable = subtable.subarray(subtable.readUInt32BE(4))
        }
        expect(type).toBe(1)
        for (const glyph of coverage(subtable.subarray(subtable.readUInt16BE(2)))) glyphs.add(glyph)
      }
    }
  }
  return glyphs
}

describe.each(['normal', 'italic'])('tabular figures of the %s admin font', (style) => {
  const tables = woff2Tables(readFileSync(new URL(`schibsted-grotesk-latin-wght-${style}.woff2`, import.meta.url)))
  const cmap = tables.get('cmap')!
  const replaced = replacedByTabular(tables.get('GSUB')!)
  const isReplaced = (char: string) => replaced.has(glyphOf(cmap, char.codePointAt(0)!))

  it('give every digit the same width', () => {
    expect([...'0123456789'].filter((digit) => !isReplaced(digit))).toEqual([])
  })

  it('leave comma, point, colon and semicolon at their own width', () => {
    expect([...',.:;'].filter(isReplaced)).toEqual([])
  })
})
