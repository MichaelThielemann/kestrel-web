import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

describe('WorkflowHistory styles', () => {
  it('stretches the empty state to the full width by the class it carries', () => {
    const source = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')
    const root = /<div class="([\w-]+)"/.exec(source('./ui/EmptyState.vue'))?.[1]

    expect(root).toBeDefined()
    expect(source('./WorkflowHistory.vue')).toMatch(
      new RegExp(`:where\\([^)]*\\.${root ?? ''}\\) \\{[^}]*align-self: stretch;`),
    )
  })
})
