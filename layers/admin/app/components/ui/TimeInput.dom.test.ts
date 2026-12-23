import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import TimeInput from './TimeInput.vue'

class ResizeObserverStub implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub)
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value() {} })
})

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
})

async function mountTime(modelValue: string | null, attrs: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(TimeInput, { props: { modelValue, ...attrs }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

describe('KestrelUiTimeInput typing', () => {
  it('takes a typed time as HH:MM when the field loses focus', async () => {
    const wrapper = await mountTime(null)
    const input = wrapper.get('input')
    await input.setValue('930')
    await input.trigger('blur')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['09:30'])
    expect((input.element as HTMLInputElement).value).toBe('09:30')
  })

  it('takes a typed time on Enter', async () => {
    const wrapper = await mountTime('08:00')
    const input = wrapper.get('input')
    await input.setValue('14:45')
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['14:45'])
  })

  it('clears the value when the text is emptied', async () => {
    const wrapper = await mountTime('08:00')
    const input = wrapper.get('input')
    await input.setValue('')
    await input.trigger('blur')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([null])
  })

  it('keeps the value and names the expected form for a text that is no time', async () => {
    const wrapper = await mountTime('08:00')
    const input = wrapper.get('input')
    await input.setValue('25:00')
    await input.trigger('blur')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(input.attributes('aria-invalid')).toBe('true')
    const message = wrapper.get('.ui-time__invalid')
    expect(input.attributes('aria-describedby')).toContain(message.attributes('id'))
    expect(message.text()).toContain('HH:MM')
  })

  it('reports a text that is no time and its correction', async () => {
    const wrapper = await mountTime('08:00')
    const input = wrapper.get('input')
    await input.setValue('9:75')
    await input.trigger('blur')
    await input.setValue('9:45')
    await input.trigger('blur')
    expect(wrapper.emitted('invalid')).toEqual([[true], [false]])
  })

  it('leaves a value it cannot show untouched when the field only gains and loses focus', async () => {
    const wrapper = await mountTime('9.30 Uhr')
    const input = wrapper.get('input')
    await input.trigger('focus')
    await input.trigger('blur')
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('never changes the value of a read-only field', async () => {
    const wrapper = await mountTime('08:00', { readonly: true })
    const input = wrapper.get('input')
    await input.setValue('10:00')
    await input.trigger('blur')
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('passes the field attributes to the text input', async () => {
    const wrapper = await mountTime('08:00', { 'id': 'start', 'aria-describedby': 'start-hint', 'class': 'is-warning' })
    const input = wrapper.get('input')
    expect(input.attributes('id')).toBe('start')
    expect(input.attributes('aria-describedby')).toBe('start-hint')
    expect(input.classes()).toContain('is-warning')
  })
})

describe('KestrelUiTimeInput list', () => {
  it('offers the times of the day and takes the chosen one', async () => {
    const wrapper = await mountTime('14:30')
    await wrapper.get('.ui-time__toggle').trigger('click')
    await flushPromises()
    const options = [...document.body.querySelectorAll<HTMLElement>('.ui-time__option')]
    expect(options).toHaveLength(48)
    const checked = options.find((o) => o.getAttribute('aria-selected') === 'true')
    expect(checked?.textContent).toContain('14:30')
    options.find((o) => o.textContent?.includes('15:00'))?.click()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['15:00'])
    expect(document.body.querySelector('.ui-time__option')).toBeNull()
  })

  it('scrolls the chosen time into the middle of the list one frame after opening', async () => {
    const offset = vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(500)
    const wrapper = await mountTime('14:30')
    await wrapper.get('.ui-time__toggle').trigger('click')
    await flushPromises()
    await new Promise((resolve) => requestAnimationFrame(resolve))

    expect(document.body.querySelector('[role="listbox"]')?.scrollTop).toBe(500)
    offset.mockRestore()
    wrapper.unmount()
  })

  it('does not open the list of a read-only field', async () => {
    const wrapper = await mountTime('14:30', { readonly: true })
    expect(wrapper.get('.ui-time__toggle').attributes('disabled')).toBeDefined()
    expect(wrapper.get('input').attributes('readonly')).toBeDefined()
  })
})
