import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { computed, h } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { editorFormContextKey, type EditorFormContext } from '../utils/editor-form-context'
import type { StrayValue } from '../utils/stray-values'
import StrayValues from './StrayValues.vue'

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => null),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

async function copyButtons(value: unknown, known: Record<string, string> = {}): Promise<number> {
  const part: StrayValue = {
    path: ['body', 0, 'props', 'links'],
    pointer: '/body/0/props/links',
    holder: '/body/0',
    block: 'b',
    at: [],
    within: ['links'],
    name: 'links',
    kind: 'field',
    value,
  }
  const context = boundaryCast<EditorFormContext>(
    { strayTitle: (id: string) => known[id], strayCopyName: (id: string) => known[id] },
    'host',
  )
  const wrapper = await mountSuspended(
    { render: () => h(StrayValues, { parts: [part] }) },
    { global: { provide: { [editorFormContextKey as symbol]: context } } },
  )
  const found = wrapper
    .findAll('button[aria-label]')
    .filter(
      (button) =>
        (button.attributes('aria-label') ?? '').includes('Links') && button.classes().join(' ').includes('icon'),
    ).length
  wrapper.unmount()
  return found
}

describe('the copy button of a value without a field', () => {
  it('is not there while none of its references has a name, one or several', async () => {
    expect(await copyButtons(A)).toBe(0)
    expect(await copyButtons([A, B])).toBe(0)
    expect(await copyButtons({ type: 'internal', id: A })).toBe(0)
  })

  it('is there once one of them has a name', async () => {
    expect(await copyButtons([A, B], { [A]: 'Harbour' })).toBe(1)
    expect(await copyButtons('a text')).toBe(1)
  })
})
