import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { defineComponent, effectScope, h } from 'vue'
import { useAdminLang } from './useAdminLang'

const Probe = defineComponent({
  setup() {
    const lang = useAdminLang()
    return () => h('span', { class: 'lang' }, lang.value)
  },
})

describe('useAdminLang', () => {
  afterEach(() => {
    document.cookie = 'kestrel-admin-lang=; Max-Age=0; path=/'
  })

  it('reads a stored language whose case differs from the catalog tag as that language', async () => {
    document.cookie = 'kestrel-admin-lang=DE; path=/'
    const wrapper = await mountSuspended(Probe)
    expect(wrapper.get('.lang').text()).toBe('de')
    wrapper.unmount()
  })

  it('does not throw on a stored value that is not a language tag', async () => {
    document.cookie = 'kestrel-admin-lang=123; path=/'
    const wrapper = await mountSuspended(Probe)
    expect(wrapper.get('.lang').text()).toBe('123')
    wrapper.unmount()
  })

  it('keeps a stored language without a catalog as it is', async () => {
    document.cookie = 'kestrel-admin-lang=ja; path=/'
    const wrapper = await mountSuspended(Probe)
    expect(wrapper.get('.lang').text()).toBe('ja')
    wrapper.unmount()
  })

  it("hands every call outside a component's setup the same cookie ref, so such calls leave no watcher behind", async () => {
    const first = useAdminLang()
    expect(useAdminLang()).toBe(first)

    const scope = effectScope()
    expect(scope.run(() => useAdminLang())).toBe(first)
    scope.stop()

    let inSetup: unknown
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          inSetup = useAdminLang()
          return () => h('span')
        },
      }),
    )
    expect(inSetup).not.toBe(first)
    wrapper.unmount()
  })

  it("opens no further cross-tab channel on repeated calls outside a component's setup", () => {
    const opened: string[] = []
    class CountingChannel {
      onmessage: unknown = null
      constructor(name: string) {
        opened.push(name)
      }
      postMessage(): void {}
      close(): void {}
    }
    vi.stubGlobal('BroadcastChannel', CountingChannel)
    try {
      useAdminLang()
      const afterFirst = opened.length
      for (let i = 0; i < 50; i++) useAdminLang()
      expect(opened).toHaveLength(afterFirst)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
