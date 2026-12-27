import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import ListCopyFilter from './ListCopyFilter.vue'

const available = vi.hoisted(() => ({ value: true }))
vi.mock('#kestrel-admin/composables/useCapabilities', () => ({
  useCapabilities: () => ({
    hasVerb: (_collection: string, verb: string) => verb === 'listWorkingCopies' && available.value,
  }),
}))

beforeEach(() => {
  available.value = true
})

describe('ListCopyFilter', () => {
  it('shows a toggle that reports whether only entries with a working copy are listed', async () => {
    const wrapper = await mountSuspended(ListCopyFilter, { props: { collection: 'pages', modelValue: false } })
    const button = wrapper.get('[data-test="working-copy-filter"]')
    expect(button.text()).toBe(en['workingCopy.filter'])
    expect(button.attributes('aria-pressed')).toBe('false')
    await button.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[true]])
    await wrapper.setProps({ modelValue: true })
    expect(wrapper.get('[data-test="working-copy-filter"]').attributes('aria-pressed')).toBe('true')
    wrapper.unmount()
  })

  it('is absent for a collection whose pipelines keep no working copies', async () => {
    available.value = false
    const wrapper = await mountSuspended(ListCopyFilter, { props: { collection: 'pages', modelValue: false } })
    expect(wrapper.find('[data-test="working-copy-filter"]').exists()).toBe(false)
    wrapper.unmount()
  })
})
