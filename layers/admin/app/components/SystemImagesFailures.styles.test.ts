import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

describe('SystemImagesFailures styles', () => {
  it('never hyphenates a file name or a technical text, which would change it', () => {
    const source = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')

    expect(source('./SystemImagesFailures.vue')).toMatch(/&__media \{[^}]*hyphens: manual;/)
    expect(source('./ui/CopyBox.vue')).toMatch(/\.ui-copy-box__text \{[^}]*hyphens: manual;/)
  })
})
