import { computed, nextTick, ref, type Ref } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import CollectionListBar from './CollectionListBar.vue'

const { phone, opened } = vi.hoisted(() => {
  const state: { phone: Ref<boolean> | null; opened: unknown[] } = { phone: null, opened: [] }
  return { phone: state, opened: state.opened }
})

vi.mock('#kestrel-admin/composables/useIsPhone', () => ({ useIsPhone: () => phone.phone }))
mockNuxtImport('navigateTo', () => (to: unknown) => {
  opened.push(to)
  return Promise.resolve()
})
mockNuxtImport('useSchema', () => () => ({
  schema: computed<AdminSchema>(() => ({
    locales: { all: ['en', 'de'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: {},
  })),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

beforeEach(() => {
  phone.phone = ref(false)
  opened.splice(0)
})

async function mounted(props: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(CollectionListBar, {
    props: {
      collection: 'widgets',
      locale: 'en',
      hasTree: true,
      hasTrash: true,
      trashCount: 3,
      view: 'tree',
      search: '',
      copiesOnly: false,
      ...props,
    },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  const controls = () =>
    wrapper.findAll('input, a, [role="group"]').map((control) => control.attributes('aria-label') ?? control.text())
  return { wrapper, controls }
}

const TRASH = en['trash.entry'].replace('{n}', '3')

describe('CollectionListBar', () => {
  it('ends with the trash, and puts it into the first row, ahead of the search, on a phone', async () => {
    const { controls } = await mounted()
    expect(controls()).toEqual([en['a11y.contentLocale'], en['tree.viewLabel'], en['list.search'], TRASH])

    phone.phone!.value = true
    await nextTick()
    expect(controls()).toEqual([en['a11y.contentLocale'], en['tree.viewLabel'], TRASH, en['list.search']])
  })

  it('keeps the focus and the text of the search when the width changes', async () => {
    const { wrapper } = await mounted({ search: 'ada' })
    const field = wrapper.get<HTMLInputElement>('input[type="search"]').element
    field.focus()

    phone.phone!.value = true
    await nextTick()
    await nextTick()
    expect(document.activeElement).toBe(field)
    expect(field.value).toBe('ada')
  })

  it('leads to the trash and to the list in the chosen language, and stays put for the shown one', async () => {
    const { wrapper } = await mounted()
    expect(wrapper.get('a').attributes('href')).toBe('/admin/widgets?locale=en&trash=1')
    const language = (name: string) => wrapper.findAll('button').find((button) => button.text() === name)

    await language('DE')?.trigger('click')
    expect(opened).toEqual(['/admin/widgets?locale=de'])
    await language('EN')?.trigger('click')
    expect(opened).toHaveLength(1)
  })

  it('names the trash without a number while its count is unknown, and leaves out what the collection does not have', async () => {
    const { controls } = await mounted({ trashCount: null, locale: undefined, hasTree: false })
    expect(controls()).toEqual([en['list.search'], en['trash.title']])
    const bare = await mounted({ locale: undefined, hasTree: false, hasTrash: false })
    expect(bare.controls()).toEqual([en['list.search']])
  })
})
