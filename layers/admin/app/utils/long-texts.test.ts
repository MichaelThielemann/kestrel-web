import { describe, expect, it } from 'vitest'
import { richtextWords } from './block-tree'
import { pastedClock } from './date-typing'
import { resolveIconBody } from './icons'
import { fitAddress } from './kestrel/address'
import { safeFolderSegment } from './library'
import { readNumberText } from './number-text'
import { breaksInside } from './paste-note'
import { foldWords, richtextPlainText, splitEdges } from './revision-word-diff'
import { htmlToText } from './translation-source'

const LENGTH = 1 << 16

const cpuMs = (run: () => void): number => {
  const before = process.cpuUsage()
  run()
  const { user, system } = process.cpuUsage(before)
  return (user + system) / 1000
}

describe('a text of 64 KiB made to be slow to read takes the time of its length', () => {
  it.each<[string, (text: string) => unknown, string]>([
    ['richtextWords', richtextWords, '<'.repeat(LENGTH)],
    ['richtextWords of open scripts', richtextWords, '<script '.repeat(LENGTH / 8)],
    ['richtextWords of scripts without an end', richtextWords, '<script></script '.repeat(LENGTH / 16)],
    ['richtextPlainText', richtextPlainText, `<p>a</p>${'<'.repeat(LENGTH)}`],
    ['htmlToText of open tags', htmlToText, '<'.repeat(LENGTH)],
    ['htmlToText of spaces', htmlToText, `a${' '.repeat(LENGTH)}b`],
    ['splitEdges', splitEdges, `a${' '.repeat(LENGTH)}b`],
    [
      'foldWords',
      (text) =>
        foldWords([
          { kind: 'added', text: 'a' },
          { kind: 'same', text },
        ]),
      ' '.repeat(LENGTH),
    ],
    ['fitAddress', (text) => fitAddress(text, LENGTH), `a${'-'.repeat(LENGTH - 2)}bc`],
    ['safeFolderSegment', safeFolderSegment, `a${'.'.repeat(LENGTH)}b`],
    ['readNumberText', (text) => readNumberText(text, 'en'), `1${'0'.repeat(LENGTH)}1`],
    ['resolveIconBody of a tag', resolveIconBody, `<${'a'.repeat(LENGTH)}`],
    ['resolveIconBody of an attribute', resolveIconBody, `<path ${'a'.repeat(LENGTH)}>`],
    ['breaksInside', breaksInside, `${'\n'.repeat(LENGTH)}a`],
    ['pastedClock', (text) => pastedClock(text, ['day', 'month', 'year']), `a${'0T'.repeat(LENGTH / 2)}\n0`],
  ])('%s', (_name, read, text) => {
    expect(
      cpuMs(() => {
        read(text)
      }),
    ).toBeLessThan(500)
  })
})
