import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { now, today } from '@internationalized/date'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import DatePicker from './DatePicker.vue'
import DateRangePicker from './DateRangePicker.vue'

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

describe('KestrelUiDatePicker warning', () => {
  it('marks the date field with data-warning while warning is set', async () => {
    const wrapper = await mountSuspended(DatePicker, { props: { precision: 'date', modelValue: null, warning: true } })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('.ui-datepicker__field').attributes('data-warning')).toBe('true')
  })

  it('marks the range field with data-warning while warning is set', async () => {
    const wrapper = await mountSuspended(DateRangePicker, { props: { precision: 'date', modelValue: null, warning: true } })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('.ui-datepicker__field').attributes('data-warning')).toBe('true')
  })

  it('marks the date field read-only without disabling it', async () => {
    const wrapper = await mountSuspended(DatePicker, { props: { precision: 'date', modelValue: null, readonly: true } })
    onTestFinished(() => wrapper.unmount())
    const field = wrapper.get('.ui-datepicker__field')
    expect(field.attributes('data-readonly')).toBeDefined()
    expect(field.attributes('data-disabled')).toBeUndefined()
  })
})

async function openPicker(props: Record<string, unknown>) {
  const wrapper = await mountSuspended(DatePicker, { props: { locale: 'en-GB', timeZone: 'UTC', ...props }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await wrapper.get('.ui-datepicker__trigger').trigger('click')
  await flushPromises()
  return wrapper
}

async function openRangePicker(props: Record<string, unknown>) {
  const wrapper = await mountSuspended(DateRangePicker, { props: { locale: 'en-GB', timeZone: 'UTC', ...props }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await wrapper.get('.ui-datepicker__trigger').trigger('click')
  await flushPromises()
  return wrapper
}

function footerButton(label: string): HTMLButtonElement {
  const button = [...document.body.querySelectorAll<HTMLButtonElement>('.ui-datepicker__content button')].find((b) => b.textContent?.trim() === label)
  if (!button) throw new Error(`no ${label} button in the open picker`)
  return button
}

function dayButton(day: string): HTMLElement {
  const cell = [...document.body.querySelectorAll<HTMLElement>('.ui-datepicker__cell:not([data-outside-view])')].find((c) => c.textContent?.trim() === day)
  if (!cell) throw new Error(`no day ${day} in the open picker`)
  return cell
}

describe('KestrelUiDatePicker footer for a date', () => {
  it('sets today in the given time zone and closes', async () => {
    const wrapper = await openPicker({ precision: 'date', modelValue: '2026-03-05' })
    footerButton('Today').click()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([today('UTC').toString()])
    expect(document.body.querySelector('.ui-datepicker__content')).toBeNull()
  })

  it('clears the date and closes', async () => {
    const wrapper = await openPicker({ precision: 'date', modelValue: '2026-03-05' })
    footerButton('Clear').click()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([null])
    expect(document.body.querySelector('.ui-datepicker__content')).toBeNull()
  })

  it('takes a chosen day at once', async () => {
    const wrapper = await openPicker({ precision: 'date', modelValue: '2026-03-05' })
    dayButton('12').click()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['2026-03-12'])
  })
})

describe('KestrelUiDatePicker footer for a date and time', () => {
  it('holds a chosen day and time until Apply', async () => {
    const wrapper = await openPicker({ precision: 'datetime', modelValue: '2026-03-05T09:30' })
    expect(document.body.querySelector<HTMLInputElement>('.ui-datepicker__time-input input')?.value).toBe('09:30')
    dayButton('12').click()
    await flushPromises()
    const time = document.body.querySelector<HTMLInputElement>('.ui-datepicker__time-input input')
    if (!time) throw new Error('no time input')
    time.value = '1615'
    time.dispatchEvent(new Event('input'))
    time.dispatchEvent(new Event('blur'))
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    footerButton('Apply').click()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['2026-03-12T16:15:00'])
    expect(document.body.querySelector('.ui-datepicker__content')).toBeNull()
  })

  it('fills in the current date and time of the given zone with Now', async () => {
    const wrapper = await openPicker({ precision: 'datetime', modelValue: null })
    const before = now('UTC')
    footerButton('Now').click()
    await flushPromises()
    footerButton('Apply').click()
    await flushPromises()
    const emitted = wrapper.emitted('update:modelValue')?.at(-1)?.[0]
    expect(typeof emitted).toBe('string')
    expect(String(emitted).slice(0, 10)).toBe(before.toString().slice(0, 10))
    expect(String(emitted).slice(11, 16)).toMatch(/^\d{2}:\d{2}$/)
  })

  it('offers Apply only once a day is chosen', async () => {
    await openPicker({ precision: 'datetime', modelValue: null })
    expect(footerButton('Apply').disabled).toBe(true)
  })

  it('clears the value and closes', async () => {
    const wrapper = await openPicker({ precision: 'datetime', modelValue: '2026-03-05T09:30' })
    footerButton('Clear').click()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([null])
  })
})

describe('a read-only picker', () => {
  it('shows the calendar without the buttons that change the value', async () => {
    await openPicker({ precision: 'datetime', modelValue: '2026-03-05T09:30', readonly: true })
    expect(document.body.querySelector('.ui-datepicker__content')).not.toBeNull()
    expect(document.body.querySelector('.ui-datepicker__footer')).toBeNull()
    expect(document.body.querySelector('.ui-datepicker__time')).toBeNull()
  })

  it('shows the range calendar without the buttons that change the value', async () => {
    await openRangePicker({ precision: 'date', modelValue: { start: '2026-03-01', end: '2026-03-09' }, readonly: true })
    expect(document.body.querySelector('.ui-datepicker__content')).not.toBeNull()
    expect(document.body.querySelector('.ui-datepicker__footer')).toBeNull()
  })
})

describe('KestrelUiDateRangePicker footer', () => {
  it('sets today as a one-day range', async () => {
    const wrapper = await openRangePicker({ precision: 'date', modelValue: { start: '2026-03-01', end: '2026-03-09' } })
    footerButton('Today').click()
    await flushPromises()
    const day = today('UTC').toString()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([{ start: day, end: day }])
    expect(document.body.querySelector('.ui-datepicker__content')).toBeNull()
  })

  it('spans the whole of today for a range with times', async () => {
    const wrapper = await openRangePicker({ precision: 'datetime', modelValue: null })
    footerButton('Today').click()
    await flushPromises()
    const day = today('UTC').toString()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([{ start: `${day}T00:00`, end: `${day}T23:59` }])
  })

  it('clears the range', async () => {
    const wrapper = await openRangePicker({ precision: 'date', modelValue: { start: '2026-03-01', end: '2026-03-09' } })
    footerButton('Clear').click()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([null])
  })
})
