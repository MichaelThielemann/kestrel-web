import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DefaultLayout from './default.vue'

vi.mock('~~/shared/model', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  locales: ['de', 'en', 'fr', 'nl'],
}))

vi.mock('#kestrel/consumer-site-i18n', () => ({
  default: { fr: { skipLink: 'Aller au contenu', navigationLabel: 'Navigation principale' } },
}))

describe('the site layout frame texts', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    clearNuxtData()
  })

  async function frame(route: string) {
    unregisterAll.push(registerEndpoint('/api/settings', { method: 'GET', handler: () => ({ id: 's1', title: 'Site', navigation: [{ label: 'Start', link: { type: 'url', url: '/' } }] }) }))
    return mountSuspended(DefaultLayout, { route })
  }

  it('shows the German texts on a German page and the English ones on an English page, with no lang on them', async () => {
    const de = await frame('/')
    expect(de.find('.site__skip').text()).toBe('Zum Inhalt springen')
    expect(de.find('.site__skip').attributes('lang')).toBeUndefined()
    de.unmount()
    const en = await frame('/en')
    expect(en.find('.site__skip').text()).toBe('Skip to content')
    expect(en.find('.site__skip').attributes('lang')).toBeUndefined()
    en.unmount()
  })

  it('shows the project\'s texts for a third language, and no lang on them', async () => {
    const wrapper = await frame('/fr')
    expect(wrapper.find('.site__skip').text()).toBe('Aller au contenu')
    expect(wrapper.find('.site__skip').attributes('lang')).toBeUndefined()
    expect(wrapper.find('nav.site__nav').attributes('aria-label')).toBe('Navigation principale')
    wrapper.unmount()
  })

  it('takes a text the project did not set from the default language and marks it with that language', async () => {
    const wrapper = await frame('/fr')
    expect(wrapper.find('nav.site__locales').attributes('aria-label')).toBe('Sprache')
    expect(wrapper.find('nav.site__locales').attributes('lang')).toBe('de')
    wrapper.unmount()
  })

  it('shows the default language\'s texts for a language with no entry at all, marked with that language', async () => {
    const wrapper = await frame('/nl')
    expect(wrapper.find('.site__skip').text()).toBe('Zum Inhalt springen')
    expect(wrapper.find('.site__skip').attributes('lang')).toBe('de')
    expect(wrapper.find('nav.site__nav').attributes('lang')).toBe('de')
    wrapper.unmount()
  })
})
