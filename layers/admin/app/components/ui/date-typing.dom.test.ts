import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises, type DOMWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { interpolate } from '#kestrel-admin/composables/useT'
import { en } from '#kestrel-admin/i18n/en'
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
  vi.useRealTimers()
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
})

type Part = 'day' | 'month' | 'year'
type Mounted = { element: Element, get: (selector: string) => Omit<DOMWrapper<Element>, 'exists'>, find: (selector: string) => DOMWrapper<Element>, emitted: (name: string) => unknown[][] | undefined }

const PLACES = {
  'a date': { at: '', stored: (iso: string | null): unknown => iso, mount: (iso: string | null, locale: string) => mountSuspended(DatePicker, { attachTo: document.body, props: { 'precision': 'date', locale, 'timeZone': 'UTC', 'ariaLabel': 'When', 'modelValue': iso } }) },
  'a date with a time': { at: '', stored: (iso: string | null): unknown => iso && `${iso}T09:30:00`, mount: (iso: string | null, locale: string) => mountSuspended(DatePicker, { attachTo: document.body, props: { 'precision': 'datetime', locale, 'timeZone': 'UTC', 'ariaLabel': 'When', 'modelValue': iso && `${iso}T09:30:00` } }) },
  'the end of a period': { at: '.ui-daterange__end:last-child ', stored: (iso: string | null): unknown => ({ from: null, to: iso }), mount: (iso: string | null, locale: string) => mountSuspended(DateRangePicker, { attachTo: document.body, props: { 'precision': 'date', locale, 'timeZone': 'UTC', 'ariaLabel': 'When', 'modelValue': { from: null, to: iso } } }) },
  'the end of a period with times': { at: '.ui-daterange__end:last-child ', stored: (iso: string | null): unknown => ({ from: null, to: iso && `${iso}T09:30:00` }), mount: (iso: string | null, locale: string) => mountSuspended(DateRangePicker, { attachTo: document.body, props: { 'precision': 'datetime', locale, 'timeZone': 'UTC', 'ariaLabel': 'When', 'modelValue': { from: null, to: iso && `${iso}T09:30:00` } } }) },
}
type Place = keyof typeof PLACES
const places = Object.keys(PLACES).filter((name): name is Place => name in PLACES)

async function open(place: Place, iso: string | null, locale = 'de') {
  const { at, mount, stored } = PLACES[place]
  const wrapper: Mounted & { unmount: () => void, setProps: (props: Record<string, unknown>) => Promise<void> } = await mount(iso, locale)
  onTestFinished(() => wrapper.unmount())
  const segment = (part: Part) => wrapper.get(`${at}[data-reka-date-field-segment="${part}"]`)
  const focus = async (part: Part) => {
    const { element } = segment(part)
    if (element instanceof HTMLElement) element.focus()
    await flushPromises()
  }
  const keys = async (...pressed: string[]) => {
    for (const key of pressed) {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      await flushPromises()
    }
  }
  return {
    wrapper,
    focus,
    keys,
    segment,
    type: async (part: Part, text: string) => { await focus(part); await keys(...text) },
    paste: async (part: Part, text: string) => {
      await focus(part)
      const event = new Event('paste', { bubbles: true, cancelable: true })
      Object.assign(event, { clipboardData: { getData: () => text } })
      document.activeElement?.dispatchEvent(event)
      await flushPromises()
    },
    leave: async () => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      await flushPromises()
    },
    shown: () => (['day', 'month', 'year'] as const).map((part) => segment(part).text()).join('|'),
    message: () => {
      const line = wrapper.find(`${at}.ui-datepicker__missing`)
      return line.exists() ? line.text() : ''
    },
    described: () => {
      const ids = wrapper.get(`${at}.ui-datepicker__field`).attributes('aria-describedby')?.split(' ') ?? []
      return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
    },
    held: () => wrapper.emitted('incomplete')?.at(-1)?.[0] === true,
    values: () => (wrapper.emitted('update:modelValue') ?? []).map(([value]) => value),
    value: () => (wrapper.emitted('update:modelValue')?.at(-1) ?? [stored(iso)])[0],
    stored,
  }
}

const noSuchDay = (date: string, days: number) => `${interpolate(en['datePicker.noSuchDay'], { date, days })}Fix: ${interpolate(en['datePicker.noSuchDay.fix'], { date, days })}`
const partial = `${en['datePicker.partial']}Fix: ${en['datePicker.partial.fix']}`
const plain = (text: string) => text.replace(/\s+/g, ' ').replace(/ ?Fix: /, 'Fix: ')

describe.each(places)('typing into %s', (place) => {
  it.each([
    ['day, month, year', ['day', 'month', 'year']],
    ['day, year, month', ['day', 'year', 'month']],
    ['month, day, year', ['month', 'day', 'year']],
    ['month, year, day', ['month', 'year', 'day']],
    ['year, day, month', ['year', 'day', 'month']],
    ['year, month, day', ['year', 'month', 'day']],
  ] as const)('takes 29 February of a leap year in the order %s', async (_order, order) => {
    const field = await open(place, '2026-01-15')
    for (const part of order) await field.type(part, { day: '29', month: '02', year: '2028' }[part])
    expect(field.shown()).toBe('29|02|2028')
    expect(field.value()).toEqual(field.stored('2028-02-29'))
    expect(field.held()).toBe(false)
  })

  it.each([['de', '29022028'], ['en', '02292028']])('goes from part to part in the order of %s', async (locale, digits) => {
    const field = await open(place, '2026-01-15', locale)
    await field.focus(locale === 'de' ? 'day' : 'month')
    await field.keys(...digits)
    expect(field.shown()).toBe('29|02|2028')
    expect(field.value()).toEqual(field.stored('2028-02-29'))
  })

  it('keeps the day while the year is typed, and sends nothing before the year has four digits', async () => {
    const field = await open(place, '2028-02-29')
    await field.focus('year')
    const seen: string[] = []
    for (const digit of '2032') {
      await field.keys(digit)
      seen.push(field.shown())
    }
    expect(seen).toEqual(['29|02|2', '29|02|20', '29|02|203', '29|02|2032'])
    expect(field.values()).toEqual([field.stored('2032-02-29')])
  })

  it.each([
    ['29 February of a year without it', '2028-02-29', 'year', '2027', '29|02|2027', '29.02.2027', 28],
    ['31 April', '2027-03-31', 'month', '04', '31|04|2027', '31.04.2027', 30],
    ['30 February', '2027-02-10', 'day', '30', '30|02|2027', '30.02.2027', 28],
  ] as const)('leaves %s as it was typed, holds it and says cause and fix once the field is left', async (_name, before, part, digits, shown, date, days) => {
    const field = await open(place, before)
    await field.type(part, digits)
    expect(field.shown()).toBe(shown)
    expect(field.held()).toBe(true)
    expect(field.message()).toBe('')
    await field.leave()
    expect(field.shown()).toBe(shown)
    expect(plain(field.message())).toBe(noSuchDay(date, days))
    expect(plain(field.described())).toContain(noSuchDay(date, days))
    expect(field.value()).toEqual(field.stored(before))
  })

  it('takes a corrected date and drops the message', async () => {
    const field = await open(place, '2028-02-29')
    await field.type('year', '2027')
    await field.leave()
    await field.type('day', '28')
    expect(field.value()).toEqual(field.stored('2027-02-28'))
    expect(field.held()).toBe(false)
    await field.leave()
    expect(field.message()).toBe('')
  })

  it('writes the date the way the language does in the message', async () => {
    const field = await open(place, '2028-02-29', 'en')
    await field.type('year', '2027')
    await field.leave()
    expect(plain(field.message())).toBe(noSuchDay('02/29/2027', 28))
  })

  it('holds a date without a year and names what is missing', async () => {
    const field = await open(place, null)
    await field.type('day', '29')
    await field.type('month', '02')
    expect(field.shown().slice(0, 5)).toBe('29|02')
    await field.leave()
    expect(field.shown().slice(0, 5)).toBe('29|02')
    expect(plain(field.message())).toBe(partial)
    expect(field.held()).toBe(true)
  })

  it('empties the value once every part is empty', async () => {
    const field = await open(place, '2028-02-29')
    for (const part of ['day', 'month', 'year'] as const) {
      await field.focus(part)
      await field.keys('Backspace', 'Backspace', 'Backspace', 'Backspace')
    }
    expect(field.value()).toEqual(field.stored(null))
  })

  it('offers only days of the month with the arrow keys', async () => {
    const field = await open(place, '2027-04-30')
    await field.focus('day')
    await field.keys('ArrowUp')
    expect(field.shown()).toBe('01|04|2027')
    await field.keys('ArrowDown')
    expect(field.shown()).toBe('30|04|2027')
  })

  it('keeps the day when the arrow keys change the month or the year', async () => {
    const field = await open(place, '2027-01-31')
    await field.focus('month')
    await field.keys('ArrowUp')
    expect(field.shown()).toBe('31|02|2027')
    expect(field.held()).toBe(true)
    await field.keys('ArrowUp')
    expect(field.shown()).toBe('31|03|2027')
    expect(field.held()).toBe(false)
    expect(field.values()).toEqual([field.stored('2027-03-31')])
    await field.focus('day')
    await field.keys('ArrowUp')
    await field.focus('year')
    await field.keys('ArrowUp')
    expect(field.shown()).toBe('01|03|2028')
  })

  it.each([['29.02.2028', 'de'], [' 29. 2. 2028 ', 'de'], ['2028-02-29', 'de'], ['02/29/2028', 'en'], ['2028-02-29', 'en']])('takes the pasted date "%s" in %s', async (text, locale) => {
    const field = await open(place, '2026-01-15', locale)
    await field.paste('month', text)
    expect(field.shown()).toBe('29|02|2028')
    expect(field.values()).toEqual([field.stored('2028-02-29')])
  })

  it('holds a pasted date that does not exist, and leaves the field alone for a text that is no date', async () => {
    const field = await open(place, '2026-01-15')
    await field.paste('day', 'next Tuesday')
    await field.paste('day', '40.02.2028')
    expect(field.shown()).toBe('15|01|2026')
    await field.paste('day', '31.04.2027')
    await field.leave()
    expect(plain(field.message())).toBe(noSuchDay('31.04.2027', 30))
    expect(field.values()).toEqual([])
  })

  it('goes on with a point or a slash after a single digit', async () => {
    const field = await open(place, '2026-01-15')
    await field.type('day', '1.2.2028')
    expect(field.shown()).toBe('01|02|2028')
  })
})
