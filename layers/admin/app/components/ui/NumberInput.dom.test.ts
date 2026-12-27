import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import NumberInput from './NumberInput.vue'

async function mountNumber(props: Record<string, unknown>) {
  const wrapper = await mountSuspended(NumberInput, {
    props: { 'aria-label': 'Gap', ...props },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

const buttons = (wrapper: Awaited<ReturnType<typeof mountNumber>>) => wrapper.findAll('button')

describe('KestrelUiNumberInput stepper', () => {
  it('has no buttons and no wrapper unless asked for', async () => {
    const wrapper = await mountNumber({ modelValue: 5, min: 0, max: 10 })
    expect(buttons(wrapper)).toHaveLength(0)
    expect(wrapper.find('.ui-number-steps').exists()).toBe(false)
  })

  it('has no buttons on a slim field', async () => {
    const wrapper = await mountNumber({ modelValue: 5, min: 0, max: 10, stepper: true, slim: true })
    expect(buttons(wrapper)).toHaveLength(0)
  })

  it('steps by the step size and stays within the limits', async () => {
    const wrapper = await mountNumber({ modelValue: 8, min: 0, max: 10, step: 2, stepper: true })
    const [minus, plus] = buttons(wrapper)
    await plus?.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([10])
    await wrapper.setProps({ modelValue: 1 })
    await minus?.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([0])
  })

  it('steps decimals without a floating point tail', async () => {
    const wrapper = await mountNumber({ modelValue: 0.1, min: 0, max: 1, step: 0.2, stepper: true })
    await buttons(wrapper)[1]?.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([0.3])
  })

  it('starts an empty field at its minimum', async () => {
    const wrapper = await mountNumber({ modelValue: null, min: 4, max: 10, stepper: true })
    await buttons(wrapper)[1]?.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([4])
  })

  it('keeps the focus on a button at its limit and ignores the click', async () => {
    const wrapper = await mountNumber({ modelValue: 9, min: 0, max: 10, stepper: true })
    const plus = buttons(wrapper)[1]
    plus?.element.focus()
    await plus?.trigger('click')
    await wrapper.setProps({ modelValue: 10 })
    expect(plus?.attributes('disabled')).toBeUndefined()
    expect(plus?.attributes('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(plus?.element)
    const before = wrapper.emitted('update:modelValue')?.length ?? 0
    await plus?.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.length ?? 0).toBe(before)
  })

  it('marks the limit button aria-disabled and disables both when the field is disabled', async () => {
    const wrapper = await mountNumber({ modelValue: 0, min: 0, max: 10, stepper: true })
    expect(buttons(wrapper).map((b) => b.attributes('aria-disabled'))).toEqual(['true', undefined])
    await wrapper.setProps({ modelValue: 5, disabled: true })
    expect(buttons(wrapper).every((b) => b.attributes('disabled') !== undefined)).toBe(true)
  })

  it('announces the new value politely', async () => {
    const wrapper = await mountNumber({ modelValue: 5, min: 0, max: 10, stepper: true })
    await buttons(wrapper)[1]?.trigger('click')
    expect(wrapper.get('[aria-live="polite"]').text()).toBe('6')
  })

  it('names the buttons after the field when it has a label', async () => {
    const wrapper = await mountNumber({ modelValue: 5, min: 0, max: 10, stepper: true, label: 'Gap' })
    expect(buttons(wrapper).map((b) => b.attributes('aria-label'))).toEqual(['Decrease Gap', 'Increase Gap'])
  })

  it('names the buttons', async () => {
    const wrapper = await mountNumber({ modelValue: 5, min: 0, max: 10, stepper: true })
    expect(buttons(wrapper).map((b) => b.attributes('aria-label'))).toEqual(['Decrease', 'Increase'])
  })
})
