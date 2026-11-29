import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { en } from '../i18n/en'
import { de } from '../i18n/de'
import { useInvalidInputNotice } from './useInvalidInputNotice'
import { useToast } from './useToast'

function host(held: Record<string, string[]>) {
  const selectedId = ref<string | null>(null)
  const component = defineComponent({
    setup() {
      useInvalidInputNotice(selectedId, { invalidLabels: (key) => held[key] ?? [] })
      return () => h('div')
    },
  })
  return { selectedId, component }
}

const infos = () => useToast().items.filter((item) => item.type === 'info').map((item) => item.message)

describe('useInvalidInputNotice', () => {
  afterEach(() => {
    document.cookie = 'kestrel-admin-lang=; Max-Age=0; path=/'
    useToast().items.splice(0)
  })

  it('names the field whose invalid input is lost when another block is chosen', async () => {
    document.cookie = 'kestrel-admin-lang=en; path=/'
    const { selectedId, component } = host({ 'blocks:b1': ['Data'] })
    const wrapper = await mountSuspended(component)
    selectedId.value = 'b1'
    await nextTick()
    expect(infos()).toEqual([])

    selectedId.value = 'b2'
    await nextTick()
    expect(infos()).toEqual([en['blocks.invalidInputDiscarded'].replace('{field}', 'Data')])
    wrapper.unmount()
  })

  it('says it in the admin language and once for every field', async () => {
    document.cookie = 'kestrel-admin-lang=de; path=/'
    const { selectedId, component } = host({ 'blocks:b1': ['Daten', 'Notizen'] })
    const wrapper = await mountSuspended(component)
    selectedId.value = 'b1'
    await nextTick()
    selectedId.value = null
    await nextTick()
    expect(infos()).toEqual([
      de['blocks.invalidInputDiscarded'].replace('{field}', 'Daten'),
      de['blocks.invalidInputDiscarded'].replace('{field}', 'Notizen'),
    ])
    wrapper.unmount()
  })

  it('says nothing when the block left holds no invalid input', async () => {
    const { selectedId, component } = host({ 'blocks:b1': [] })
    const wrapper = await mountSuspended(component)
    selectedId.value = 'b1'
    await nextTick()
    selectedId.value = 'b2'
    await nextTick()
    expect(infos()).toEqual([])
    wrapper.unmount()
  })
})
