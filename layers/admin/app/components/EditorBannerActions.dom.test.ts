import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { DOMWrapper } from '@vue/test-utils'
import { describe, expect, it, onTestFinished } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import EditorDraftOffer from './EditorDraftOffer.vue'
import EditorStoredChange from './EditorStoredChange.vue'
import TranslationCopyBanner from './TranslationCopyBanner.vue'

function iconOf(wrapper: { findAll: (selector: string) => DOMWrapper<Element>[] }, label: string): string | undefined {
  return wrapper
    .findAll('button')
    .find((b) => b.text() === label)
    ?.get('.ui-button__icon')
    .attributes('data-icon')
}

describe('editor banner actions', () => {
  it('draws the draft actions with an icon each', async () => {
    const wrapper = await mountSuspended(EditorDraftOffer, { props: { stale: false, savedAt: 0 } })
    onTestFinished(() => wrapper.unmount())

    expect(iconOf(wrapper, en['editor.draftRestore'])).toBe('rotate-ccw')
    expect(iconOf(wrapper, en['editor.draftDiscard'])).toBe('trash')
  })

  it('draws the stored-change actions with an icon each', async () => {
    const wrapper = await mountSuspended(EditorStoredChange, {
      props: { change: { at: 0, author: null, reloaded: false } },
    })
    onTestFinished(() => wrapper.unmount())

    expect(iconOf(wrapper, en['editor.storedChangeReload'])).toBe('rotate-cw')
    const close = wrapper.get(`.ui-alert > button[aria-label="${en['toast.dismiss']}"]`)
    expect(close.get('.ui-button__icon').attributes('data-icon')).toBe('x')
    await close.trigger('click')
    expect(wrapper.emitted('dismiss')).toHaveLength(1)
  })

  it('draws the copy action of a translation with the copy icon', async () => {
    const wrapper = await mountSuspended(TranslationCopyBanner, {
      props: { locale: 'de', sources: ['en'], defaultSource: 'en' },
    })
    onTestFinished(() => wrapper.unmount())

    expect(wrapper.get('button .ui-button__icon').attributes('data-icon')).toBe('copy')
  })
})
