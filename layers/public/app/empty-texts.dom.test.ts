import { cpSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Component } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const PLAYGROUND = 'playground/app/blocks'
const TEMPLATE = 'packages/create-kestrel/template/app/blocks'

type Block = Component & { props?: Record<string, unknown> }

const templateCopy = tempDir('.template-blocks-', resolve(process.cwd(), 'layers/public'))
cpSync(resolve(process.cwd(), TEMPLATE), templateCopy, { recursive: true })

async function blocksIn(name: string, dir: string) {
  return Promise.all(
    readdirSync(dir)
      .filter((file) => file.endsWith('.vue'))
      .map(async (file) => {
        const { default: block } = boundaryCast<{ default: Block }>(
          await import(/* @vite-ignore */ join(dir, file)),
          'host',
        )
        return { name: `${name}/${file}`, block, props: Object.keys(block.props ?? {}) }
      }),
  )
}

const all = [
  ...(await blocksIn(PLAYGROUND, resolve(process.cwd(), PLAYGROUND))),
  ...(await blocksIn(TEMPLATE, templateCopy)),
]

enableAutoUnmount(afterEach)

describe('the blocks of the playground and of a new project', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ version: 1, locale: 'de', total: 0, files: 1, revision: 'r1', items: [] })),
        ),
      ),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('are all here', () => {
    expect(all.map(({ name }) => name)).toEqual(
      expect.arrayContaining([`${PLAYGROUND}/Prose.vue`, `${TEMPLATE}/Hero.vue`]),
    )
    expect(all.filter(({ props }) => props.length === 0).map(({ name }) => name)).toEqual([])
  })

  it.each(all)('$name renders with null in every field', async ({ block, props }) => {
    const warnings = [vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')]
    const wrapper = await mountSuspended(block, {
      route: '/',
      props: Object.fromEntries(props.map((name) => [name, null])),
    })
    expect(wrapper.html()).not.toMatch(/null|undefined|NaN/)
    const messages = warnings.flatMap((spy) => spy.mock.calls.map(([message]) => String(message)))
    expect(messages).toEqual([])
  })

  it.each(all.filter(({ props }) => props.includes('cta')))(
    '$name shows the address of a link whose text is null',
    async ({ block, props }) => {
      const wrapper = await mountSuspended(block, {
        route: '/',
        props: {
          ...Object.fromEntries(props.map((name) => [name, null])),
          cta: { type: 'external', url: 'https://example.com/tour', label: null },
        },
      })
      expect(wrapper.get('a').text()).toBe('https://example.com/tour')
    },
  )
})
