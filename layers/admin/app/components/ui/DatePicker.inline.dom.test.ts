import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import DatePicker from './DatePicker.vue'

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

async function mountPicker(props: Record<string, unknown>) {
  const wrapper = await mountSuspended(DatePicker, {
    props: { locale: 'en-GB', timeZone: 'UTC', ariaLabel: 'Scheduled for', precision: 'datetime', ...props },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

function timeField(wrapper: Awaited<ReturnType<typeof mountPicker>>): HTMLInputElement {
  const input = wrapper.get('.ui-datepicker__clock input').element
  if (!(input instanceof HTMLInputElement)) throw new Error('no inline time input')
  return input
}

async function leavePair(wrapper: Awaited<ReturnType<typeof mountPicker>>) {
  wrapper
    .get('.ui-datepicker')
    .element.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }))
  await flushPromises()
}

async function typeTime(wrapper: Awaited<ReturnType<typeof mountPicker>>, text: string) {
  const input = timeField(wrapper)
  input.value = text
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new Event('blur'))
  await flushPromises()
}

describe('a date and time picker with separate date and time fields', () => {
  it('shows the date and the time of the value in their own fields', async () => {
    const wrapper = await mountPicker({ modelValue: '2026-03-05T09:30' })
    expect(wrapper.get('.ui-datepicker__field').text()).toContain('2026')
    expect(timeField(wrapper).value).toBe('09:30')
  })

  it('names the time field after the picker', async () => {
    const wrapper = await mountPicker({ modelValue: '2026-03-05T09:30' })
    expect(timeField(wrapper).getAttribute('aria-label')).toBe('Scheduled for: Time')
  })

  it('writes the value as soon as the time is changed', async () => {
    const wrapper = await mountPicker({ modelValue: '2026-03-05T09:30' })
    await typeTime(wrapper, '1615')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['2026-03-05T16:15:00'])
  })

  it('keeps a day without a time out of the value and names the missing time once focus has left the pair', async () => {
    const wrapper = await mountPicker({ modelValue: '2026-03-05T09:30' })
    await typeTime(wrapper, '')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([null])
    expect(wrapper.emitted('incomplete')?.at(-1)).toEqual([true, 'Time missing.'])
    expect(wrapper.find('.ui-datepicker__missing').exists()).toBe(false)
    await leavePair(wrapper)
    expect(timeField(wrapper).getAttribute('aria-invalid')).toBe('true')
    expect(wrapper.get('.ui-datepicker__field').attributes('aria-invalid')).toBeUndefined()
    expect(wrapper.get('.ui-datepicker__missing').text()).toBe('Time missing.Fix: Add a time or clear the date.')
    expect(wrapper.get('.ui-datepicker__missing').attributes('data-tone')).toBe('error')
    expect(wrapper.emitted('incomplete')?.at(-1)).toEqual([true, 'Time missing.'])
    expect(timeField(wrapper).getAttribute('aria-describedby')).toContain(
      wrapper.get('.ui-datepicker__missing').attributes('id'),
    )
    expect(wrapper.get('.ui-datepicker__field').text()).toContain('2026')
    await typeTime(wrapper, '0815')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['2026-03-05T08:15:00'])
    expect(wrapper.find('.ui-datepicker__missing').exists()).toBe(false)
    expect(wrapper.emitted('incomplete')?.at(-1)).toEqual([false])
  })

  it('names the missing date once focus has left the pair', async () => {
    const wrapper = await mountPicker({ modelValue: null })
    await typeTime(wrapper, '0930')
    expect(wrapper.emitted('incomplete')?.at(-1)).toEqual([true, 'Date missing.'])
    expect(wrapper.find('.ui-datepicker__missing').exists()).toBe(false)
    await leavePair(wrapper)
    expect(wrapper.get('.ui-datepicker__field').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('.ui-datepicker__missing').text()).toBe('Date missing.Fix: Add a date or clear the time.')
  })

  it('names the missing date after real focus moves out of the pair', async () => {
    const outside = document.createElement('button')
    document.body.append(outside)
    onTestFinished(() => outside.remove())
    const wrapper = await mountPicker({ modelValue: null })
    await typeTime(wrapper, '0930')
    timeField(wrapper).focus()
    await flushPromises()
    outside.focus()
    await flushPromises()
    expect(wrapper.get('.ui-datepicker__missing').text()).toBe('Date missing.Fix: Add a date or clear the time.')
  })

  it('keeps the message and the marks when the focus comes back, until the pair is whole', async () => {
    const wrapper = await mountPicker({ modelValue: '2026-03-05T09:30' })
    await typeTime(wrapper, '')
    await leavePair(wrapper)
    timeField(wrapper).focus()
    timeField(wrapper).dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await flushPromises()
    expect(wrapper.get('.ui-datepicker__missing').text()).toContain('Time missing.')
    expect(timeField(wrapper).getAttribute('aria-invalid')).toBe('true')
    expect(timeField(wrapper).getAttribute('aria-describedby')).toContain(
      wrapper.get('.ui-datepicker__missing').attributes('id'),
    )
    await typeTime(wrapper, '0815')
    expect(wrapper.find('.ui-datepicker__missing').exists()).toBe(false)
  })

  it.each([['25:00'], ['9:75'], ['24:00'], ['930x']])(
    'keeps the typed time "%s" as it is, writes nothing and names it with its fix',
    async (typed) => {
      const wrapper = await mountPicker({ modelValue: '2026-03-05T09:30' })
      await typeTime(wrapper, typed)
      expect(timeField(wrapper).value).toBe(typed)
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      expect(wrapper.emitted('incomplete')?.at(-1)).toEqual([true, `“${typed}” is not a time.`])
      expect(wrapper.get('.ui-datepicker__missing').text()).toBe(
        `“${typed}” is not a time.Fix: Enter a time as HH:MM, for example 09:30.`,
      )
    },
  )

  it('names the missing part at once after a save attempt, without the focus having left', async () => {
    const wrapper = await mountPicker({ modelValue: '2026-03-05T09:30' })
    await typeTime(wrapper, '')
    await wrapper.setProps({ reveal: true })
    expect(wrapper.get('.ui-datepicker__missing').text()).toBe('Time missing.Fix: Add a time or clear the date.')
  })

  it('holds a typed time that is no time of day', async () => {
    const wrapper = await mountPicker({ modelValue: '2026-03-05T09:30' })
    await typeTime(wrapper, 'xx')
    expect(wrapper.emitted('incomplete')?.at(-1)).toEqual([true, '“xx” is not a time.'])
  })

  it('lets Now replace a typed time that is no time of day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    onTestFinished(() => {
      vi.useRealTimers()
    })
    vi.setSystemTime(new Date(Date.UTC(2026, 2, 5, 11, 30)))
    const wrapper = await mountPicker({ modelValue: '2026-03-05T09:30' })
    await typeTime(wrapper, 'xx')
    expect(wrapper.emitted('incomplete')?.at(-1)).toEqual([true, '“xx” is not a time.'])
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Now')
      ?.trigger('click')
    await flushPromises()
    expect(timeField(wrapper).value).toBe('11:30')
    expect(wrapper.emitted('incomplete')?.at(-1)).toEqual([false])
  })

  it('takes a changed value from outside over a half-entered one', async () => {
    const wrapper = await mountPicker({ modelValue: '2026-03-05T09:30' })
    await typeTime(wrapper, '')
    await wrapper.setProps({ modelValue: '2026-04-01T10:00:00' })
    await flushPromises()
    expect(timeField(wrapper).value).toBe('10:00')
    expect(wrapper.find('.ui-datepicker__missing').exists()).toBe(false)
  })

  it('fills in the current date and time of the given zone with Now', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    onTestFinished(() => {
      vi.useRealTimers()
    })
    vi.setSystemTime(new Date(Date.UTC(2026, 2, 5, 11, 30)))
    const wrapper = await mountPicker({ modelValue: null, timeZone: 'Pacific/Auckland' })
    const now = wrapper.findAll('button').find((b) => b.text() === 'Now')
    await now?.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['2026-03-06T00:30:00'])
    expect(timeField(wrapper).value).toBe('00:30')
  })

  it('offers no Now and no editing when read-only', async () => {
    const wrapper = await mountPicker({ modelValue: '2026-03-05T09:30', readonly: true })
    expect(wrapper.findAll('button').some((b) => b.text() === 'Now')).toBe(false)
    expect(timeField(wrapper).readOnly).toBe(true)
  })

  it('disables both fields and Now when disabled', async () => {
    const wrapper = await mountPicker({ modelValue: '2026-03-05T09:30', disabled: true })
    expect(timeField(wrapper).disabled).toBe(true)
    expect(
      wrapper
        .findAll('button')
        .find((b) => b.text() === 'Now')
        ?.attributes('disabled'),
    ).toBeDefined()
  })
})
