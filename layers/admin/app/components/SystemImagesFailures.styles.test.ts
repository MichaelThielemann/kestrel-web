import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

describe('SystemImagesFailures styles', () => {
  it('never hyphenates a file name or a technical text, which would change it', () => {
    const source = readFileSync(fileURLToPath(new URL('./SystemImagesFailures.vue', import.meta.url)), 'utf8')

    expect(source).toMatch(/&__media,\s*\.replication-note__text \{\s*hyphens: manual;/)
  })
})
