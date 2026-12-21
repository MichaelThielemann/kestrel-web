import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAdminSearch } from '#kestrel-admin/composables/useAdminSearch'
import AdminSearchTrigger from './AdminSearchTrigger.vue'

afterEach(() => {
  useAdminSearch().hide()
  vi.restoreAllMocks()
})

describe('the admin search trigger', () => {
  it('is an icon button named with its shortcut that announces the dialog it opens', async () => {
    const wrapper = await mountSuspended(AdminSearchTrigger)
    const button = wrapper.get('button')
    expect(button.attributes('aria-label')).toBe('Search Ctrl K')
    expect(button.attributes('aria-haspopup')).toBe('dialog')
    expect(button.attributes('aria-keyshortcuts')).toBe('Control+K')
    expect(button.attributes('aria-expanded')).toBe('false')
    expect(button.text()).toBe('')
    wrapper.unmount()
  })

  it('reads as a labelled rail item with its shortcut when it sits in the rail', async () => {
    const wrapper = await mountSuspended(AdminSearchTrigger, { props: { rail: true } })
    const button = wrapper.get('button')
    expect(button.classes()).toContain('rail__item')
    expect(button.attributes('aria-label')).toBeUndefined()
    expect(button.text().replace(/\s+/g, ' ')).toBe('Search Ctrl K')
    expect(button.attributes('aria-haspopup')).toBe('dialog')
    wrapper.unmount()
  })

  it('writes only the Command key on an Apple platform', async () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel')
    const wrapper = await mountSuspended(AdminSearchTrigger)
    await vi.waitFor(() => expect(wrapper.get('button').attributes('aria-label')).toBe('Search ⌘ K'))
    expect(wrapper.get('button').attributes('aria-keyshortcuts')).toBe('Meta+K')
    wrapper.unmount()
  })

  it('opens the search on click', async () => {
    const wrapper = await mountSuspended(AdminSearchTrigger)
    await wrapper.get('button').trigger('click')
    expect(useAdminSearch().open.value).toBe(true)
    expect(wrapper.get('button').attributes('aria-expanded')).toBe('true')
    wrapper.unmount()
  })
})
