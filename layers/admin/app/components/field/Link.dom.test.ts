import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import Link from './Link.vue'

class ResizeObserverStub implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub)
})

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

async function openSettings(field: FieldDef) {
  const wrapper = await mountSuspended(Link, {
    props: { field, name: 'Link', locale: 'en', modelValue: { type: 'external', url: 'https://example.com', label: 'Read on' } },
    attachTo: document.body,
  })
  await wrapper.get(`button[aria-label="${en['field.link.settings']}"]`).trigger('click')
  await new Promise((resolve) => setTimeout(resolve, 50))
  const label = document.body.querySelector<HTMLInputElement>(`input[aria-label="${en['field.link.label_placeholder']}"]`)
  return { wrapper, label }
}

describe('field/Link language of the edited content', () => {
  it('puts the edited locale on the link text of a localized link and on no other input', async () => {
    const { wrapper, label } = await openSettings({ type: 'link', localized: true })
    expect(label?.getAttribute('lang')).toBe('en')
    expect(wrapper.get('input').attributes('lang')).toBeUndefined()
    expect(document.body.querySelectorAll('[lang]')).toHaveLength(1)
    wrapper.unmount()
  })

  it('leaves the link text of a link without localized content alone', async () => {
    const { wrapper, label } = await openSettings({ type: 'link' })
    expect(label).not.toBeNull()
    expect(document.body.querySelector('[lang]')).toBeNull()
    wrapper.unmount()
  })
})
