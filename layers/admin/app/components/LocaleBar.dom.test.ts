import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { computed, h, provide, ref } from 'vue'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { viewOnlyKey } from '../composables/useViewOnly'
import LocaleBar from './LocaleBar.vue'

const schema: AdminSchema = {
  locales: { all: ['de', 'en', 'fr'], primary: 'de', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {},
}

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const props = {
  collection: 'pages',
  id: 'p1',
  mode: 'multi' as const,
  current: 'de',
  stored: { de: true, en: false, fr: true },
}

async function mountBar(viewOnly: boolean) {
  const Host = {
    setup() {
      provide(viewOnlyKey, ref(viewOnly))
      return () => h(LocaleBar, props)
    },
  }
  return mountSuspended(Host)
}

describe('LocaleBar', () => {
  it('offers to create a missing translation to a reader who may write', async () => {
    const wrapper = await mountBar(false)
    expect(wrapper.find('a.locale-bar__btn--add').exists()).toBe(true)
  })

  it('shows a missing translation as unavailable, not as a link, to a reader who may not write', async () => {
    const wrapper = await mountBar(true)
    expect(wrapper.find('a.locale-bar__btn--add').exists()).toBe(false)
    const missing = wrapper.get('.locale-bar__btn--unavailable')
    expect(missing.text()).toBe('EN')
    expect(missing.attributes('aria-disabled')).toBe('true')
    expect(missing.attributes('tabindex')).toBe('0')
    expect(missing.attributes('aria-label')).toBe(`EN, ${en['localeBar.notTranslated']}`)
    expect(missing.attributes('title')).toBeUndefined()
    expect(wrapper.find('.locale-bar__btn--unavailable svg').exists()).toBe(false)
  })

  it('links an existing translation without a pencil to a reader who may not write, and with one to a writer', async () => {
    const reader = await mountBar(true)
    const view = reader.get('a.locale-bar__btn')
    expect(view.attributes('aria-label')).toBe(en['localeBar.showLocale'].replace('{loc}', 'FR'))
    expect(view.find('svg').exists()).toBe(false)
    const writer = await mountBar(false)
    expect(writer.get('a.locale-bar__btn:not(.locale-bar__btn--add)').find('svg').exists()).toBe(true)
  })

  it('offers no language as new while nothing is known about what is stored', async () => {
    const wrapper = await mountSuspended(LocaleBar, { props: { ...props, stored: {} } })
    expect(wrapper.find('a.locale-bar__btn--add').exists()).toBe(false)
    expect(wrapper.findAll('a.locale-bar__btn')).toHaveLength(2)
  })

  it('marks the current language with a check besides its colour, and as current for assistive technology', async () => {
    const wrapper = await mountBar(false)
    const current = wrapper.get('[aria-current="true"]')
    expect(current.text()).toBe('DE')
    expect(current.find('svg').exists()).toBe(true)
  })

  it('offers no other language while the entry saves', async () => {
    const wrapper = await mountSuspended(LocaleBar, { props: { ...props, disabled: true } })
    expect(wrapper.findAll('a')).toHaveLength(0)
    expect(wrapper.findAll('[aria-disabled="true"]').map((el) => el.text())).toEqual(['EN', 'FR'])
  })

  it('marks a translation that is older than its source by icon and in words, on the link and on the current language', async () => {
    const outdated = await mountSuspended(LocaleBar, { props: { ...props, stale: { fr: true } } })
    const link = outdated.get('a.locale-bar__btn--stale')
    expect(link.attributes('aria-label')).toBe(en['localeBar.editLocaleStale'].replace('{loc}', 'FR'))
    expect(link.find('.locale-bar__stale').exists()).toBe(true)
    const current = await mountSuspended(LocaleBar, { props: { ...props, current: 'fr', stale: { fr: true } } })
    const active = current.get('[aria-current="true"]')
    expect(active.find('.locale-bar__stale').exists()).toBe(true)
    expect(active.get('.locale-bar__stale-text').text()).toBe(en['localeBar.stale'].replace('{loc}', 'FR'))
    const fresh = await mountSuspended(LocaleBar, { props })
    expect(fresh.find('.locale-bar__stale').exists()).toBe(false)
  })

  it('offers to create the other languages of an entry that has never been saved', async () => {
    const wrapper = await mountSuspended(LocaleBar, {
      props: { collection: 'pages', id: 'new', mode: 'multi' as const, current: 'de', stored: {} },
    })
    expect(wrapper.findAll('a.locale-bar__btn--add').map((link) => link.text())).toEqual(['EN', 'FR'])
    expect(wrapper.get('[aria-current="true"]').classes()).not.toContain('locale-bar__item--missing')
  })

  it('keeps the icons and the dashed frame of each language while the entry saves', async () => {
    const open = await mountSuspended(LocaleBar, { props: { ...props, stale: { fr: true } } })
    const locked = await mountSuspended(LocaleBar, { props: { ...props, stale: { fr: true }, disabled: true } })
    const shape = (wrapper: typeof open) =>
      wrapper
        .findAll('.locale-bar__btn')
        .map((button) => ({ icons: button.findAll('svg').length, dashed: button.classes('locale-bar__btn--add') }))
    expect(shape(locked)).toEqual(shape(open))
    expect(locked.findAll('a')).toHaveLength(0)
  })
})
