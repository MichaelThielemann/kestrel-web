import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises, type DOMWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { interpolate } from '#kestrel-admin/composables/useT'
import { en } from '#kestrel-admin/i18n/en'
import { dateKeys } from '../../utils/__fixtures__/date-keys'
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
const FIRST = { de: 'day', en: 'month' } as const
const LOCALES = ['de', 'en'] as const
const ORDER = { de: ['day', 'month', 'year'], en: ['month', 'day', 'year'] } as const
const PARTS = ORDER.de
const partOf = (part: Part) => `[data-date-part="${part}"]`
type Mounted = {
  element: Element
  get: (selector: string) => Omit<DOMWrapper<Element>, 'exists'>
  find: (selector: string) => DOMWrapper<Element>
  emitted: (name: string) => unknown[][] | undefined
}

const PLACES = {
  'a date': {
    at: '',
    stored: (iso: string | null): unknown => iso,
    mount: (iso: string | null, locale: string) =>
      mountSuspended(DatePicker, {
        attachTo: document.body,
        props: { precision: 'date', locale, timeZone: 'UTC', ariaLabel: 'When', modelValue: iso },
      }),
  },
  'a date with a time': {
    at: '',
    stored: (iso: string | null): unknown => iso && `${iso}T09:30:00`,
    mount: (iso: string | null, locale: string) =>
      mountSuspended(DatePicker, {
        attachTo: document.body,
        props: {
          precision: 'datetime',
          locale,
          timeZone: 'UTC',
          ariaLabel: 'When',
          modelValue: iso && `${iso}T09:30:00`,
        },
      }),
  },
  'the end of a period': {
    at: '.ui-daterange__end:last-child ',
    stored: (iso: string | null): unknown => ({ from: null, to: iso }),
    mount: (iso: string | null, locale: string) =>
      mountSuspended(DateRangePicker, {
        attachTo: document.body,
        props: { precision: 'date', locale, timeZone: 'UTC', ariaLabel: 'When', modelValue: { from: null, to: iso } },
      }),
  },
  'the end of a period with times': {
    at: '.ui-daterange__end:last-child ',
    stored: (iso: string | null): unknown => ({ from: null, to: iso && `${iso}T09:30:00` }),
    mount: (iso: string | null, locale: string) =>
      mountSuspended(DateRangePicker, {
        attachTo: document.body,
        props: {
          precision: 'datetime',
          locale,
          timeZone: 'UTC',
          ariaLabel: 'When',
          modelValue: { from: null, to: iso && `${iso}T09:30:00` },
        },
      }),
  },
}
type Place = keyof typeof PLACES
const places = Object.keys(PLACES).filter((name): name is Place => name in PLACES)

async function open(place: Place, iso: string | null, locale = 'de') {
  const { at, mount, stored } = PLACES[place]
  const wrapper: Mounted & { unmount: () => void; setProps: (props: Record<string, unknown>) => Promise<void> } =
    await mount(iso, locale)
  onTestFinished(() => wrapper.unmount())
  const segment = (part: Part) => wrapper.get(`${at}${partOf(part)}`)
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
  const time = () => {
    const input = wrapper.find(`${at}.ui-datepicker__clock input`)
    return input.exists() && input.element instanceof HTMLInputElement ? input.element : null
  }
  const press = async (key: string) => {
    const { activeElement } = document
    const typesText = activeElement instanceof HTMLInputElement
    if (key === 'Tab') {
      const stops = [...wrapper.element.querySelectorAll<HTMLElement>('[tabindex="0"], input, button')]
      const next = stops[stops.findIndex((stop) => stop === activeElement) + 1]
      if (next) next.focus()
      else if (activeElement instanceof HTMLElement) activeElement.blur()
    } else if (typesText && key.length === 1) {
      activeElement.setRangeText(key, activeElement.selectionStart ?? 0, activeElement.selectionEnd ?? 0, 'end')
      activeElement.dispatchEvent(new Event('input', { bubbles: true }))
    } else if (!typesText)
      activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    await flushPromises()
  }
  const compose = async (text: string) => {
    const { activeElement } = document
    const send = (type: string, data: string) =>
      activeElement?.dispatchEvent(new CompositionEvent(type, { data, bubbles: true }))
    send('compositionstart', '')
    if (activeElement instanceof HTMLInputElement) {
      const before = activeElement.value
      for (let length = 1; length <= text.length; length += 1) {
        activeElement.value = before + text.slice(0, length)
        activeElement.dispatchEvent(
          new InputEvent('input', {
            data: text.slice(0, length),
            inputType: 'insertCompositionText',
            isComposing: true,
            bubbles: true,
          }),
        )
        await flushPromises()
      }
    } else if (activeElement) {
      activeElement.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Process', isComposing: true, bubbles: true, cancelable: true }),
      )
      activeElement.textContent = text
    }
    send('compositionend', text)
    await flushPromises()
  }
  return {
    wrapper,
    focus,
    keys,
    press,
    compose,
    time,
    segment,
    type: async (part: Part, text: string) => {
      await focus(part)
      await keys(...text)
    },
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
      const line = wrapper.find(`${at}[data-tone="error"]`)
      return line.exists() ? line.text() : ''
    },
    described: () => {
      const ids = wrapper.get(`${at}.ui-datepicker__field`).attributes('aria-describedby')?.split(' ') ?? []
      return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
    },
    marked: () => wrapper.get(`${at}.ui-datepicker__field`).attributes('aria-invalid') === 'true',
    warned: () => wrapper.get(`${at}.ui-datepicker__field`).attributes('data-warning') === 'true',
    note: () => {
      const line = wrapper.find(`${at}[data-tone="warning"]`)
      return line.exists() ? line.text() : ''
    },
    held: () => wrapper.emitted('incomplete')?.at(-1)?.[0] === true,
    cause: () => wrapper.emitted('incomplete')?.at(-1)?.[1],
    values: () => (wrapper.emitted('update:modelValue') ?? []).map(([value]) => value),
    value: () => (wrapper.emitted('update:modelValue')?.at(-1) ?? [stored(iso)])[0],
    own: (value: unknown) => (typeof value === 'object' && value !== null && 'to' in value ? value.to : value),
    stored,
  }
}

const said = (
  key: 'noSuchDay' | 'noSuchMonth' | 'noSuchYear',
  params: Record<string, unknown>,
  fix: 'noSuchDay.fixDay' | 'noSuchMonth.fix' | 'noSuchYear.fix',
) => `${interpolate(en[`datePicker.${key}`], params)}Fix: ${interpolate(en[`datePicker.${fix}`], params)}`
const noSuchDay = (date: string, days: number) =>
  `${interpolate(en['datePicker.noSuchDay'], { date, days })}Fix: ${interpolate(en['datePicker.noSuchDay.fix'], { date, days })}`
const partial = `${en['datePicker.partial']}Fix: ${en['datePicker.partial.fix']}`
const notPasted = (text: string, place: Place) =>
  `${interpolate(en['datePicker.notPasted'], { text })}Fix: ${interpolate(en[place.includes('time') ? 'datePicker.notPasted.fixTimed' : 'datePicker.notPasted.fix'], { local: '31.12.2028', iso: '2028-12-31' })}`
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

  it.each([
    ['de', '29022028'],
    ['en', '02292028'],
  ])('goes from part to part in the order of %s', async (locale, digits) => {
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
  ] as const)(
    'leaves %s as it was typed, holds it and says cause and fix once the field is left',
    async (_name, before, part, digits, shown, date, days) => {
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
    },
  )

  it.each([
    [
      'a day no month has',
      'de',
      '32.01.2028',
      '32|01|2028',
      said('noSuchDay', { date: '32.01.2028', days: 31 }, 'noSuchDay.fixDay'),
    ],
    [
      'a day no month has, written with one digit for the month',
      'de',
      '45.1.2028',
      '45|01|2028',
      said('noSuchDay', { date: '45.01.2028', days: 31 }, 'noSuchDay.fixDay'),
    ],
    [
      'day zero',
      'de',
      '00.02.2028',
      '00|02|2028',
      said('noSuchDay', { date: '00.02.2028', days: 29 }, 'noSuchDay.fixDay'),
    ],
    [
      'a month no year has',
      'de',
      '15.13.2028',
      '15|13|2028',
      said('noSuchMonth', { date: '15.13.2028' }, 'noSuchMonth.fix'),
    ],
    [
      'a day in the place of the month',
      'en',
      '13/01/2028',
      '01|13|2028',
      said('noSuchMonth', { date: '13/01/2028' }, 'noSuchMonth.fix'),
    ],
    ['the year zero', 'de', '29.02.0000', '29|02|0000', said('noSuchYear', { date: '29.02.0000' }, 'noSuchYear.fix')],
  ])('keeps %s as typed, stores nothing and names it with its fix', async (_name, locale, text, shown, message) => {
    const field = await open(place, null, locale)
    await field.type(locale === 'de' ? 'day' : 'month', text)
    expect(field.shown()).toBe(shown)
    expect(field.held()).toBe(true)
    await field.leave()
    expect(field.shown()).toBe(shown)
    expect(plain(field.message())).toBe(message)
    expect(message.startsWith(String(field.cause()))).toBe(true)
    expect(field.values()).toEqual([])
  })

  it.each(['45.01.28', '99.99.99', '41.01.28'])('makes no other date of "%s"', async (text) => {
    const field = await open(place, null)
    await field.type('day', text)
    await field.leave()
    expect(field.values()).toEqual([])
    expect(field.held()).toBe(true)
  })

  it('goes from an impossible day or month to the nearest one with the arrow keys', async () => {
    const field = await open(place, '2026-01-15')
    await field.type('day', '32.13.2028')
    await field.focus('month')
    await field.keys('ArrowUp')
    expect(field.shown()).toBe('32|12|2028')
    await field.focus('day')
    await field.keys('ArrowUp')
    expect(field.shown()).toBe('31|12|2028')
    expect(field.value()).toEqual(field.stored('2028-12-31'))
  })

  it('keeps message, mark and description when the focus comes back, until the date is one', async () => {
    const field = await open(place, '2028-02-29')
    await field.type('year', '2027')
    await field.leave()
    await field.focus('day')
    expect(plain(field.message())).toBe(noSuchDay('29.02.2027', 28))
    expect(field.marked()).toBe(true)
    expect(plain(field.described())).toContain(noSuchDay('29.02.2027', 28))
    await field.keys('2', '8')
    expect(field.message()).toBe('')
    expect(field.marked()).toBe(false)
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

  it.each([
    ['29.02.2028', 'de'],
    [' 29. 2. 2028 ', 'de'],
    ['2028-02-29', 'de'],
    ['02/29/2028', 'en'],
    ['2028-02-29', 'en'],
  ])('takes the pasted date "%s" in %s', async (text, locale) => {
    const field = await open(place, '2026-01-15', locale)
    await field.paste('month', text)
    expect(field.shown()).toBe('29|02|2028')
    expect(field.values()).toEqual([field.stored('2028-02-29')])
  })

  it.each([
    ['31.04.2027', '31|04|2027', noSuchDay('31.04.2027', 30)],
    ['32.01.2028', '32|01|2028', said('noSuchDay', { date: '32.01.2028', days: 31 }, 'noSuchDay.fixDay')],
    ['15.13.2028', '15|13|2028', said('noSuchMonth', { date: '15.13.2028' }, 'noSuchMonth.fix')],
  ])('takes the parts of the pasted "%s", holds them and names why they are no date', async (text, shown, message) => {
    const field = await open(place, '2026-01-15')
    await field.paste('day', text)
    expect(field.shown()).toBe(shown)
    await field.leave()
    expect(plain(field.message())).toBe(message)
    expect(field.values()).toEqual([])
  })

  it.each([
    ['next   Tuesday', 'next Tuesday'],
    ['290.2.2028 10:00', '290.2.2028 10:00'],
    ['x'.repeat(90), `${'x'.repeat(40)}…`],
  ])(
    'takes nothing from the pasted "%s", says so with the form that works and goes on with the next digit',
    async (text, named) => {
      const field = await open(place, '2026-01-15')
      await field.paste('day', text)
      expect(field.shown()).toBe('15|01|2026')
      expect(plain(field.note())).toBe(notPasted(named, place))
      expect(plain(field.described())).toContain(named)
      expect(field.held()).toBe(false)
      expect(field.marked()).toBe(false)
      expect(field.warned()).toBe(true)
      await field.keys('1')
      expect(field.note()).toBe('')
      expect(field.warned()).toBe(false)
    },
  )

  it('goes on with a point or a slash after a single digit', async () => {
    const field = await open(place, '2026-01-15')
    await field.type('day', '1.2.2028')
    expect(field.shown()).toBe('01|02|2028')
  })
})

describe.each(places)('digits an input method writes at once into %s', (place) => {
  it.each([
    ['de', 'day', '02', '02|01|2026', '2026-01-02'],
    ['de', 'month', '02', '15|02|2026', '2026-02-15'],
    ['de', 'month', '12', '15|12|2026', '2026-12-15'],
    ['de', 'day', '0212', '02|12|2026', '2026-12-02'],
    ['de', 'day', '28022031', '28|02|2031', '2031-02-28'],
    ['en', 'day', '02', '02|01|2026', '2026-01-02'],
    ['en', 'month', '02', '15|02|2026', '2026-02-15'],
    ['en', 'month', '12', '15|12|2026', '2026-12-15'],
    ['en', 'month', '1202', '02|12|2026', '2026-12-02'],
    ['en', 'month', '02282031', '28|02|2031', '2031-02-28'],
    ['de', 'year', '2031', '15|01|2031', '2031-01-15'],
    ['en', 'year', '2031', '15|01|2031', '2031-01-15'],
  ] as const)('stand there and are stored once, in %s from the %s on: %s', async (locale, part, digits, shown, iso) => {
    const field = await open(place, '2026-01-15', locale)
    await field.focus(part)
    await field.compose(digits)
    expect(field.shown()).toBe(shown)
    expect(field.values()).toEqual([field.stored(iso)])
    expect(field.held()).toBe(false)
  })

  it.each(LOCALES)('go on where the ones before ended, two by two, in %s', async (locale) => {
    const field = await open(place, null, locale)
    await field.focus(FIRST[locale])
    for (const digits of [locale === 'de' ? '29' : '02', locale === 'de' ? '02' : '29', '20', '28'])
      await field.compose(digits)
    expect(field.shown()).toBe('29|02|2028')
    expect(field.own(field.value())).toBe(place.includes('time') ? null : '2028-02-29')
    expect(field.held()).toBe(place.includes('time'))
  })

  it('hold the field without a word to the value where they make no date', async () => {
    const field = await open(place, '2026-01-15')
    await field.focus('day')
    await field.compose('02130')
    expect(field.shown()).toBe('02|13|0')
    expect(field.values()).toEqual([])
    expect(field.held()).toBe(true)
  })
})

describe.each(places.filter((place) => place.includes('time')))('a time an input method writes into %s', (place) => {
  it.each(
    LOCALES.flatMap(
      (locale) =>
        [
          [locale, ['0745']],
          [locale, ['07', '45']],
          [locale, ['07', ':', '45']],
        ] as const,
    ),
  )('is stored with hour and minute, in %s as %j', async (locale, pieces) => {
    const field = await open(place, '2026-01-15', locale)
    const time = field.time()
    time?.focus()
    if (time) time.value = ''
    for (const piece of pieces) await field.compose(piece)
    await field.leave()
    expect(field.time()?.value).toBe('07:45')
    expect(field.own(field.value())).toBe('2026-01-15T07:45:00')
    expect(field.held()).toBe(false)
  })
})

const RUNS = 12
const STROKES = 30
const SEPARATORS = ['.', '/', '-', ' ', ',', ':']

function dice(seed: number) {
  let state = seed
  const below = (limit: number) => {
    state = (state * 48271) % 2147483647
    return state % limit
  }
  return { below, one: <T>(of: readonly [T, ...T[]]): T => of[below(of.length)] ?? of[0] }
}

function isoOf([day = '', month = '', year = '']: readonly string[]): string | null {
  if (!/^\d{1,2}$/.test(day) || !/^\d{1,2}$/.test(month) || !/^\d{4}$/.test(year)) return null
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  const date = new Date(`${iso}T00:00:00Z`)
  return Number(year) > 0 && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null
}

type Field = Awaited<ReturnType<typeof open>>
const partsShown = (field: Field) =>
  field
    .shown()
    .split('|')
    .map((text) => (/^\d+$/.test(text) ? text : ''))

function storable(field: Field, parts: readonly string[]): string | null | undefined {
  const date = isoOf(parts)
  const time = field.time()?.value
  if (parts.join('') === '' && !time) return null
  if (date === null) return undefined
  if (time === undefined) return date
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? `${date}T${time}:00` : undefined
}

function expectStoredOrHeld(field: Field, parts: readonly string[], told: string): void {
  const expected = storable(field, parts)
  expect({ held: field.held(), named: Boolean(field.cause()) }, told).toEqual(
    expected === undefined ? { held: true, named: true } : { held: false, named: false },
  )
  if (expected !== undefined) expect(field.own(field.value()), told).toBe(expected)
}

describe.each(places)('whatever is typed into %s', (place) => {
  const timed = place.includes('time')

  it.each(LOCALES)(
    'stands there as the keys say, stored or held with its cause and fix, in %s',
    async (locale) => {
      for (let seed = 1; seed <= RUNS; seed += 1) {
        const { below, one } = dice(seed)
        const before = below(3) === 0 ? null : `20${10 + below(80)}-0${1 + below(9)}-${10 + below(19)}`
        const field = await open(place, before, locale)
        const digitsOf = (iso: string | null) => ({
          day: String(Number(iso?.slice(8)) || ''),
          month: String(Number(iso?.slice(5, 7)) || ''),
          year: iso?.slice(0, 4) ?? '',
        })
        const model = dateKeys(ORDER[locale], digitsOf(before), digitsOf(new Date().toISOString().slice(0, 10)), timed)
        const inField = () => {
          const { activeElement } = document
          return PARTS.find((part) => activeElement === field.segment(part).element)
        }
        const strokes: string[] = []
        const enter = async () => {
          const part = one(PARTS)
          await field.focus(part)
          model.enter(part)
          strokes.push(`(${part})`)
        }
        await enter()
        for (let stroke = 0; stroke < STROKES; stroke += 1) {
          const kind = below(100)
          const key =
            kind < 56
              ? String(below(10))
              : kind < 68
                ? String(below(10_000))
                : kind < 80
                  ? one(['.', ...SEPARATORS])
                  : kind < 87
                    ? one(['ArrowUp', 'ArrowDown'])
                    : kind < 94
                      ? 'Backspace'
                      : 'Tab'
          strokes.push(key)
          const composed = /^\d{2,}$/.test(key)
          if (composed) await field.compose(key)
          else await field.press(key)
          if (key === 'Tab') model.enter(inField())
          else for (const each of composed ? key : [key]) model.press(each)
          const told = `${before} ${strokes.join(' ')}`
          expect(partsShown(field), told).toEqual(model.shown())
          expect(inField(), told).toBe(model.at())
          if (document.activeElement !== field.time()) expectStoredOrHeld(field, model.shown(), told)
          if (!field.wrapper.element.contains(document.activeElement)) await enter()
        }
        await field.leave()
        const told = `${before} ${strokes.join(' ')}`
        expectStoredOrHeld(field, model.shown(), told)
        if (field.held()) expect(plain(field.message()), told).toMatch(/\.Fix: ./)
        else expect(field.message(), told).toBe('')
        field.wrapper.unmount()
      }
    },
    60_000,
  )

  it.each(LOCALES)(
    'stands there with every digit typed in one go, in %s',
    async (locale) => {
      for (let seed = 1; seed <= RUNS; seed += 1) {
        const { below } = dice(seed)
        const digits = Array.from({ length: 5 + below(9) }, () => String(below(10))).join('')
        const field = await open(place, '2026-01-15', locale)
        await field.focus(FIRST[locale])
        await field.keys(...digits)
        const [day, month, year] = partsShown(field)
        expect([locale === 'de' ? day : month, locale === 'de' ? month : day, year], digits).toEqual([
          digits.slice(0, 2),
          digits.slice(2, 4),
          digits.slice(4),
        ])
        field.wrapper.unmount()
      }
    },
    60_000,
  )

  it.each(LOCALES)(
    'is the date and the time that were written one after the other, typed or pasted, in %s',
    async (locale) => {
      for (let seed = 1; seed <= RUNS; seed += 1) {
        const { below, one } = dice(seed)
        const [day, month, year] = [1 + below(28), 1 + below(12), 1900 + below(200)]
        const two = (value: number) => String(value).padStart(2, '0')
        const written = (value: number) => (below(2) ? two(value) : String(value))
        const separator = one(['.', '/', '-'])
        const text = [
          ...(locale === 'de' ? [written(day), written(month)] : [written(month), written(day)]),
          year,
        ].join(separator)
        const time = `${two(below(24))}:${two(below(60))}`
        const iso = `${year}-${two(month)}-${two(day)}`
        for (const way of ['typed', 'pasted'] as const) {
          const field = await open(place, below(2) ? null : '2026-01-15', locale)
          const enter = async (line: string) => {
            await field.focus(FIRST[locale])
            if (way === 'pasted') await field.paste(FIRST[locale], line)
            else for (const key of line) await field.press(key)
            await field.leave()
          }
          const told = `${way} ${text} ${time}`
          await enter(timed ? `${text}${one([' ', ', '])}${time}` : text)
          expect(field.own(field.value()), told).toBe(timed ? `${iso}T${time}:00` : iso)
          expect(field.held(), told).toBe(false)
          field.wrapper.unmount()
        }
      }
    },
    60_000,
  )
})

describe.each(places.filter((place) => !place.includes('time')))(
  'a time behind the date in %s, which has none',
  (place) => {
    it('is not pasted, and the field says so', async () => {
      const field = await open(place, '2026-01-15')
      await field.paste('day', '2028-02-29T10:00')
      expect(field.shown()).toBe('15|01|2026')
      expect(plain(field.note())).toBe(notPasted('2028-02-29T10:00', place))
      expect(field.held()).toBe(false)
    })

    it('is kept as typed and held, since the year has too many digits', async () => {
      const field = await open(place, null)
      await field.type('day', '01.02.2028 10:30')
      expect(field.shown()).toBe('01|02|20281030')
      await field.leave()
      expect(field.held()).toBe(true)
      expect(plain(field.message())).toBe(
        `${interpolate(en['datePicker.longYear'], { year: '20281030' })}Fix: ${en['datePicker.longYear.fix']}`,
      )
      expect(field.value()).toEqual(field.stored(null))
      await field.focus('year')
      await field.keys('ArrowUp')
      expect(field.shown()).toBe('01|02|2029')
    })
  },
)

describe.each(places.filter((place) => place.includes('time')))('a time behind the date in %s', (place) => {
  it.each(['typed', 'pasted'] as const)(
    'that is none, %s, stands in the field for the time and is named there',
    async (way) => {
      const field = await open(place, null)
      const text = '01.02.2028 25:00'
      if (way === 'pasted') await field.paste('day', text)
      else {
        await field.focus('day')
        for (const key of text) await field.press(key)
      }
      await field.leave()
      expect(field.shown()).toBe('01|02|2028')
      expect(field.time()?.value).toBe('25:00')
      expect(field.time()?.getAttribute('aria-invalid')).toBe('true')
      expect(field.marked()).toBe(false)
      expect(plain(field.message())).toBe(
        `${interpolate(en['timeInput.invalid'], { text: '25:00' })}Fix: ${en['timeInput.invalid.fix']}`,
      )
      expect(field.held()).toBe(true)
    },
  )
})

describe.each(places)('an arrow key in %s', (place) => {
  it('is followed by a new number, not by more digits of the one it set', async () => {
    const field = await open(place, '2028-01-31')
    await field.focus('day')
    await field.keys('ArrowUp', '2', '5')
    expect(field.shown()).toBe('25|01|2028')
    expect(field.value()).toEqual(field.stored('2028-01-25'))
  })

  it('is followed by the next part after a point', async () => {
    const field = await open(place, '2028-01-31')
    await field.focus('day')
    await field.keys('ArrowUp', '.', '0', '5')
    expect(field.shown()).toBe('01|05|2028')
  })
})
