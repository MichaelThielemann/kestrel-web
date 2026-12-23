import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { h } from 'vue'
import Code from './Code.vue'

describe('KestrelUiCode', () => {
  it('is a code element with exactly the text it is given', async () => {
    const wrapper = await mountSuspended(Code, { slots: { default: () => 'kestrel restore' } })

    expect(wrapper.html()).toMatch(/^<code /)
    expect(wrapper.text()).toBe('kestrel restore')
  })

  it('takes markup that only helps a long value to break', async () => {
    const wrapper = await mountSuspended(Code, { slots: { default: () => ['db.', h('wbr'), 'snap'] } })

    expect(wrapper.text()).toBe('db.snap')
    expect(wrapper.find('wbr').exists()).toBe(true)
  })

  it('marks a value that stands on its own, and only that one', async () => {
    const sentence = await mountSuspended(Code, { slots: { default: () => 'db.snap' } })
    const alone = await mountSuspended(Code, { props: { plain: true }, slots: { default: () => 'db.snap' } })

    expect(sentence.html()).not.toContain('data-plain')
    expect(alone.html()).toContain('data-plain')
  })
})
