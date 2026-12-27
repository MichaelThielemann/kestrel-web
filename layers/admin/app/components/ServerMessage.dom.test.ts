import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import { useToast } from '../composables/useToast'
import ServerMessage from './ServerMessage.vue'

describe('ServerMessage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    for (const toast of [...useToast().items]) useToast().dismiss(toast.id)
  })

  it('offers copying the text inside the fold and says that it was copied', async () => {
    const write = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write } })
    const wrapper = await mountSuspended(ServerMessage, { props: { text: 'EACCES: sitemap.xml' } })

    const button = wrapper.get('details .ui-disclosure__body button')
    expect(button.attributes('aria-label')).toBe(en['reason.serverMessageCopy'])
    expect(wrapper.get('summary').find('button').exists()).toBe(false)
    await button.trigger('click')

    expect(write).toHaveBeenCalledWith('EACCES: sitemap.xml')
    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => toast.message)).toContain(en['reason.serverMessageCopied']),
    )
  })

  it('names what the message is about for who hears the toggle alone', async () => {
    const wrapper = await mountSuspended(ServerMessage, { props: { text: 'x', label: 'Error `x`' } })

    expect(wrapper.get('summary').attributes('aria-label')).toBe(`${en['reason.serverMessage']}: Error x`)
  })
})
