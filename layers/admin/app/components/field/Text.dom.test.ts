import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { ref } from 'vue'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import { viewOnlyKey } from '../../composables/useViewOnly'
import FieldText from './Text.vue'

const over = (n: number, max: number) => interpolate(en['validation.overLength'], { n, max })
const FIX = `${en['fix.label']}: ${en['validation.overLength.fix']}`
const text = (options: Record<string, unknown>): FieldDef => ({ type: 'text', label: 'Title', options })

describe.each([
  ['one line', {}],
  ['several lines', { multiline: true }],
] as const)('a text field of %s with a longest length', (_kind, own) => {
  const mounted: { unmount: () => void }[] = []
  afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount()
  })

  async function open(modelValue: string, provide = {}) {
    const wrapper = await mountSuspended(FieldText, {
      props: { field: text({ ...own, maxLength: 5 }), name: 'Title', locale: 'en', modelValue },
      global: { provide },
    })
    mounted.push(wrapper)
    const input = wrapper.get<HTMLInputElement | HTMLTextAreaElement>('input, textarea')
    const type = async (value: string) => {
      await input.setValue(value)
      await wrapper.setProps({ modelValue: value })
    }
    return { wrapper, input, type, spoken: () => wrapper.get('.ui-live-status').text() }
  }

  it('leaves the input unbounded, so that the browser cuts nothing', async () => {
    const { wrapper, input, type } = await open('')
    expect(input.attributes('maxlength')).toBeUndefined()
    await type('A longer text')
    expect(wrapper.emitted('update:modelValue')).toEqual([['A longer text']])
  })

  it('says how far the text is over, in the counter and below the field, until it fits', async () => {
    const { wrapper, input, type } = await open('Fits')
    expect(wrapper.get('.ui-field__counter').text()).toBe('4 / 5')
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    await type('Too long')
    expect(wrapper.get('.ui-field__counter').text()).toBe('8 / 5')
    expect(wrapper.get('.ui-field__counter').classes()).toContain('ui-field__counter--warning')
    expect(wrapper.get('.ui-field__warning .ui-message-lines__message').text()).toBe(over(8, 5))
    expect(wrapper.get('.ui-field__warning .fix-line').text()).toBe(FIX)
    expect(input.attributes('aria-describedby')).toContain(wrapper.get('.ui-field__warning').attributes('id'))
    await type('Fits')
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
  })

  it('shows a stored text that is too long from the start, without speaking', async () => {
    const { wrapper, spoken } = await open('Too long')
    expect(wrapper.get('.ui-field__warning .ui-message-lines__message').text()).toBe(over(8, 5))
    expect(spoken()).toBe('')
  })

  it('speaks when the text passes the bound, and not again for each further character', async () => {
    const { type, spoken } = await open('Fits')
    await type('123456')
    expect(spoken()).toBe(`Title: ${over(6, 5)} ${en['validation.overLength.fix']}`)
    await type('1234567')
    expect(spoken()).toBe(`Title: ${over(6, 5)} ${en['validation.overLength.fix']}`)
    await type('1234')
    expect(spoken()).toBe('')
    await type('12345678')
    expect(spoken()).toBe(`Title: ${over(8, 5)} ${en['validation.overLength.fix']}`)
  })

  it('writes both numbers as the message does', async () => {
    const wrapper = await mountSuspended(FieldText, {
      props: { field: text({ ...own, maxLength: 2000 }), name: 'Title', locale: 'en', modelValue: 'x'.repeat(2005) },
    })
    mounted.push(wrapper)
    expect(wrapper.get('.ui-field__counter').text()).toBe('2,005 / 2,000')
    expect(wrapper.get('.ui-field__warning').text()).toContain('2,005 characters')
  })

  it('says what the form says about a text that is not sent', async () => {
    const wrapper = await mountSuspended(FieldText, {
      props: {
        field: text({ ...own, maxLength: 5 }),
        name: 'Title',
        locale: 'en',
        modelValue: 'Too long',
        gap: 'Too long, saving is still possible.',
      },
    })
    mounted.push(wrapper)
    expect(wrapper.get('.ui-field__warning').text()).toBe('Too long, saving is still possible.')
    expect(wrapper.get('.ui-field__counter').classes()).toContain('ui-field__counter--warning')
  })

  it('counts an emoji as one character, as the server does', async () => {
    const { wrapper } = await open('👍👍👍👍👍')
    expect(wrapper.get('.ui-field__counter').text()).toBe('5 / 5')
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
  })

  it('says nothing about the length to a reader who cannot change the text', async () => {
    const { wrapper } = await open('Too long', { [viewOnlyKey]: ref(true) })
    expect(wrapper.find('.ui-field__warning, .ui-field__counter, .ui-live-status').exists()).toBe(false)
  })
})
