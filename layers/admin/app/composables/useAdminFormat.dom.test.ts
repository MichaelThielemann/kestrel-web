import { afterEach, describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { defineComponent, h } from 'vue'
import { useAdminFormat } from './useAdminFormat'

const at = Date.UTC(2026, 10, 20, 10, 15, 3)
let api: ReturnType<typeof useAdminFormat>

const Probe = defineComponent({
  setup() {
    api = useAdminFormat()
    return () => h('span', { class: 'out' }, `${api.formatDateTime(at)}|${api.formatSize(1572864)}`)
  },
})

describe('useAdminFormat', () => {
  it('writes in English, not in the browser language, when the admin language is not a language tag', async () => {
    document.cookie = 'kestrel-admin-lang=not a tag; path=/'
    const wrapper = await mountSuspended(Probe)
    expect(api.formatDateTime(at)).toMatch(/^Nov 20, 2026/)
    wrapper.unmount()
  })

  afterEach(() => {
    document.cookie = 'kestrel-admin-lang=; Max-Age=0; path=/'
  })

  it('writes dates and sizes in the admin language, whatever the browser language is', async () => {
    document.cookie = 'kestrel-admin-lang=de; path=/'
    const wrapper = await mountSuspended(Probe)
    expect(wrapper.get('.out').text()).toMatch(/^20\.11\.2026.*\|1,5 MB$/)
    wrapper.unmount()
  })

  it('adds the milliseconds to an instant with zone only when it has any', async () => {
    document.cookie = 'kestrel-admin-lang=en; path=/'
    const wrapper = await mountSuspended(Probe)
    expect(api.formatDateTimeZone(at)).not.toMatch(/:03\.\d{3}/)
    expect(api.formatDateTimeZone(at + 5)).toMatch(/:03\.005/)
    wrapper.unmount()
  })

  it('follows a language switch without a reload', async () => {
    document.cookie = 'kestrel-admin-lang=de; path=/'
    const wrapper = await mountSuspended(Probe)
    api.lang.value = 'en'
    await wrapper.vm.$nextTick()
    expect(wrapper.get('.out').text()).toMatch(/^Nov 20, 2026.*\|1\.5 MB$/)
    expect(api.formatDate(at)).toMatch(/^Nov 20, 2026$/)
    wrapper.unmount()
  })
})
