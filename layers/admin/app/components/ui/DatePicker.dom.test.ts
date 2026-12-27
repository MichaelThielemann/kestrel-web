import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { resetLocalTimeZone, today } from '@internationalized/date'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import DatePicker from './DatePicker.vue'

const adminLang = vi.hoisted(() => ({ value: 'en' }))
mockNuxtImport('useAdminLang', () => () => adminLang)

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

  it('marks the date field read-only without disabling it', async () => {
    const wrapper = await mountSuspended(DatePicker, { props: { precision: 'date', modelValue: null, readonly: true } })
    onTestFinished(() => wrapper.unmount())
    const field = wrapper.get('.ui-datepicker__field')
    expect(field.attributes('data-readonly')).toBeDefined()
    expect(field.attributes('data-disabled')).toBeUndefined()
    expect(field.find('.ui-datepicker__segment--empty [aria-hidden="true"]').text()).toBe('—')
    expect(field.find('.ui-datepicker__empty-text').text()).toBe('no value')
    expect(wrapper.find('.ui-datepicker__trigger').exists()).toBe(false)
    expect(field.find('[data-date-part="day"]').exists()).toBe(false)
  })
})

async function openPicker(props: Record<string, unknown>) {
  const wrapper = await mountSuspended(DatePicker, {
    props: { locale: 'en-GB', timeZone: 'UTC', ...props },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await wrapper.get('.ui-datepicker__trigger').trigger('click')
  await flushPromises()
  return wrapper
}

function footerButton(label: string): HTMLButtonElement {
  const button = [...document.body.querySelectorAll<HTMLButtonElement>('.ui-datepicker__content button')].find(
    (b) => b.textContent?.trim() === label,
  )
  if (!button) throw new Error(`no ${label} button in the open picker`)
  return button
}

function dayButton(day: string): HTMLElement {
  const cell = [...document.body.querySelectorAll<HTMLElement>('.ui-datepicker__cell:not([data-outside-view])')].find(
    (c) => c.textContent?.trim() === day,
  )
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

describe('KestrelUiDatePicker calendar for a date and time', () => {
  it('has no time row, no Now and no Apply: the time sits in its own field', async () => {
    await openPicker({ precision: 'datetime', modelValue: '2026-03-05T09:30' })
    const content = document.body.querySelector('.ui-datepicker__content')
    expect(content?.querySelector('.ui-datepicker__time')).toBeNull()
    expect(content?.querySelector('input')).toBeNull()
    const labels = [...(content?.querySelectorAll('button') ?? [])].map((b) => b.textContent?.trim())
    expect(labels).not.toContain('Now')
    expect(labels).not.toContain('Apply')
    expect(labels).toContain('Clear')
  })

  it('takes a chosen day with the time of the value and closes', async () => {
    const wrapper = await openPicker({ precision: 'datetime', modelValue: '2026-03-05T09:30' })
    dayButton('12').click()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['2026-03-12T09:30:00'])
    expect(document.body.querySelector('.ui-datepicker__content')).toBeNull()
  })

  it('writes nothing for a day without a time and reports the picker as incomplete', async () => {
    const wrapper = await openPicker({ precision: 'datetime', modelValue: null })
    dayButton('12').click()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.emitted('incomplete')?.at(-1)).toEqual([true, 'Time missing.'])
  })

  it('clears the value and closes', async () => {
    const wrapper = await openPicker({ precision: 'datetime', modelValue: '2026-03-05T09:30' })
    footerButton('Clear').click()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([null])
    expect(document.body.querySelector('.ui-datepicker__content')).toBeNull()
  })
})

describe('a read-only picker', () => {
  it('shows the calendar without the buttons that change the value', async () => {
    await openPicker({ precision: 'datetime', modelValue: '2026-03-05T09:30', readonly: true })
    expect(document.body.querySelector('.ui-datepicker__content')).not.toBeNull()
    expect(document.body.querySelector('.ui-datepicker__footer')).toBeNull()
    expect(document.body.querySelector('.ui-datepicker__time')).toBeNull()
  })
})

describe('Today and Now in the given time zone', () => {
  const processZone = process.env.TZ

  beforeEach(() => {
    process.env.TZ = 'Asia/Tokyo'
    resetLocalTimeZone()
  })

  afterEach(() => {
    vi.useRealTimers()
    if (processZone === undefined) delete process.env.TZ
    else process.env.TZ = processZone
    resetLocalTimeZone()
  })

  it('at 11:30 UTC takes the next day in Pacific/Auckland and the same day in the process zone', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(Date.UTC(2026, 2, 5, 11, 30)))
    const auckland = await openPicker({ precision: 'date', modelValue: null, timeZone: 'Pacific/Auckland' })
    footerButton('Today').click()
    await flushPromises()
    expect(auckland.emitted('update:modelValue')?.at(-1)).toEqual(['2026-03-06'])
    auckland.unmount()
    const local = await openPicker({ precision: 'date', modelValue: null, timeZone: undefined })
    footerButton('Today').click()
    await flushPromises()
    expect(local.emitted('update:modelValue')?.at(-1)).toEqual(['2026-03-05'])
  })

  it('takes the wall time of the given zone on the day its clocks go forward', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(Date.UTC(2026, 2, 8, 7, 30)))
    const wrapper = await openPicker({ precision: 'datetime', modelValue: null, timeZone: 'America/New_York' })
    const nowButton = [...document.body.querySelectorAll<HTMLButtonElement>('.ui-datepicker button')].find(
      (b) => b.textContent?.trim() === 'Now',
    )
    nowButton?.click()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['2026-03-08T03:30:00'])
  })
})

describe('UiDatePicker parts to type into', () => {
  it('are named in the language of the admin, an empty one also saying so', async () => {
    adminLang.value = 'de'
    onTestFinished(() => {
      adminLang.value = 'en'
    })
    const wrapper = await mountSuspended(DatePicker, { props: { precision: 'date', locale: 'de', modelValue: null } })
    const parts = wrapper.findAll('[role="spinbutton"]')
    expect(parts.map((part) => part.attributes('aria-label'))).toEqual(['Tag', 'Monat', 'Jahr'])
    expect(parts.map((part) => part.attributes('aria-valuetext'))).toEqual(['leer', 'leer', 'leer'])
  })
})
