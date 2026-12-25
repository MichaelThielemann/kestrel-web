import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

const level = (tokens: string, name: string): number => Number(new RegExp(`'z-${name}':\\s*(\\d+)`).exec(tokens)?.[1])

describe('account menu stacking', () => {
  it('stacks above the open navigation rail', () => {
    const menuToken = /\.ui-menu \{[^}]*z-index: var\(--k-z-([a-z]+)\)/.exec(read('./ui/MenuItemBody.vue'))?.[1] ?? ''
    const tokens = read('../assets/scss/_tokens.scss')
    expect(read('./AdminAccount.vue')).toContain('class="ui-menu admin-account__menu"')
    expect(level(tokens, menuToken)).toBeGreaterThan(level(tokens, 'overlay'))
  })
})
