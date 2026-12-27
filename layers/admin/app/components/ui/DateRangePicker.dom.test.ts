import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { now, today } from '@internationalized/date'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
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

async function mountRange(props: Record<string, unknown>) {
  const wrapper = await mountSuspended(DateRangePicker, {
    props: { locale: 'en-GB', timeZone: 'UTC', ariaLabel: 'Campaign', ...props },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

function trigger(name: string): HTMLButtonElement {
  const button = document.body.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)
  if (!button) throw new Error(`no trigger named ${name}`)
  return button
}

async function openFrom(end: 'From' | 'To') {
  trigger(`${end}: open selection`).click()
  await flushPromises()
}

function content(): HTMLElement | null {
  return document.body.querySelector<HTMLElement>('.ui-datepicker__content')
}

function footerButton(label: string): HTMLButtonElement {
  const button = [...document.body.querySelectorAll<HTMLButtonElement>('.ui-datepicker__content button')].find(
    (b) => b.textContent?.trim() === label,
  )
  if (!button) throw new Error(`no ${label} button in the open calendar`)
  return button
}

function dayButton(day: string): HTMLElement {
  const cell = [...document.body.querySelectorAll<HTMLElement>('.ui-datepicker__cell:not([data-outside-view])')].find(
    (c) => c.textContent?.trim() === day,
  )
  if (!cell) throw new Error(`no day ${day} in the open calendar`)
  return cell
}

function lastValue(wrapper: VueWrapper): unknown {
  return wrapper.emitted('update:modelValue')?.at(-1)?.[0]
}

function lastRange(wrapper: VueWrapper): { from: string | null; to: string | null } {
  const value = lastValue(wrapper)
  if (typeof value !== 'object' || value === null || !('from' in value) || !('to' in value))
    throw new Error('no range emitted')
  return {
    from: typeof value.from === 'string' ? value.from : null,
    to: typeof value.to === 'string' ? value.to : null,
  }
}

function ends(wrapper: VueWrapper) {
  const groups = wrapper.findAll('.ui-daterange__field')
  return { from: groups[0]!, to: groups[1]! }
}

function nameOf(element: Element): string {
  const ids = element.getAttribute('aria-labelledby') ?? ''
  return ids
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent?.trim() ?? '')
    .join(' ')
    .trim()
}

describe('KestrelUiDateRangePicker names', () => {
  it('names the group, both ends and both calendar buttons', async () => {
    const wrapper = await mountRange({ precision: 'date', modelValue: null })
    expect(wrapper.get('.ui-daterange').attributes('aria-label')).toBe('Campaign')
    const { from, to } = ends(wrapper)
    expect(nameOf(from.element)).toBe('From')
    expect(nameOf(to.element)).toBe('To')
    expect(trigger('From: open selection').getAttribute('aria-haspopup')).toBe('dialog')
    expect(trigger('To: open selection').getAttribute('aria-expanded')).toBe('false')
  })

  it('takes custom end labels and an outer label by id', async () => {
    const wrapper = await mountRange({
      precision: 'date',
      modelValue: null,
      ariaLabel: undefined,
      labelledby: 'outer',
      fromLabel: 'Start',
      toLabel: 'Finish',
      fromId: 'start-input',
    })
    expect(wrapper.get('.ui-daterange').attributes('aria-labelledby')).toBe('outer')
    expect(nameOf(ends(wrapper).from.element)).toBe('Start')
    expect(trigger('Finish: open selection')).toBeTruthy()
    expect(document.getElementById('start-input')).not.toBeNull()
  })

  it('names the calendar after the end it edits', async () => {
    await mountRange({ precision: 'date', modelValue: null })
    await openFrom('To')
    expect(content()?.getAttribute('role')).toBe('dialog')
    expect(content()?.getAttribute('aria-label')).toBe('To: choose a date')
    expect(trigger('To: open selection').getAttribute('aria-expanded')).toBe('true')
    expect(content()?.querySelector('.ui-daterange__popover-label')?.textContent).toBe('To')
  })
})

describe('KestrelUiDateRangePicker for dates', () => {
  it('sets the start from the From calendar and moves on to the empty end', async () => {
    const wrapper = await mountRange({ precision: 'date', modelValue: { from: null, to: null } })
    await openFrom('From')
    dayButton('12').click()
    await flushPromises()
    const { from, to } = lastRange(wrapper)
    expect(from?.slice(8)).toBe('12')
    expect(to).toBeNull()
    expect(content()?.getAttribute('aria-label')).toBe('To: choose a date')
  })

  it('sets the end from the To calendar and closes', async () => {
    const wrapper = await mountRange({ precision: 'date', modelValue: { from: '2026-03-05', to: '2026-03-09' } })
    await openFrom('To')
    dayButton('20').click()
    await flushPromises()
    expect(lastValue(wrapper)).toEqual({ from: '2026-03-05', to: '2026-03-20' })
    expect(content()).toBeNull()
  })

  it('accepts an end before the start without swapping them', async () => {
    const wrapper = await mountRange({ precision: 'date', modelValue: { from: '2026-03-05', to: '2026-03-09' } })
    await openFrom('To')
    dayButton('2').click()
    await flushPromises()
    expect(lastValue(wrapper)).toEqual({ from: '2026-03-05', to: '2026-03-02' })
  })

  it('highlights the start, the end and the days between, each with an in-range hint', async () => {
    await mountRange({ precision: 'date', modelValue: { from: '2026-03-05', to: '2026-03-09' } })
    await openFrom('From')
    expect(dayButton('5').hasAttribute('data-range-start')).toBe(true)
    expect(dayButton('9').hasAttribute('data-range-end')).toBe(true)
    for (const day of ['6', '7', '8']) expect(dayButton(day).hasAttribute('data-in-range')).toBe(true)
    expect(dayButton('4').hasAttribute('data-in-range')).toBe(false)
    expect(dayButton('10').hasAttribute('data-in-range')).toBe(false)
    const hint = document.getElementById(dayButton('7').getAttribute('aria-describedby') ?? '')
    expect(hint?.textContent).toBe('in range')
    expect(dayButton('7').getAttribute('aria-label')).toBeTruthy()
    expect(dayButton('5').hasAttribute('data-selected')).toBe(true)
  })

  it('sets today on the end being edited and clears only that end', async () => {
    const wrapper = await mountRange({ precision: 'date', modelValue: { from: '2026-03-05', to: '2026-03-09' } })
    await openFrom('To')
    footerButton('Today').click()
    await flushPromises()
    expect(lastValue(wrapper)).toEqual({ from: '2026-03-05', to: today('UTC').toString() })
    await wrapper.setProps({ modelValue: { from: '2026-03-05', to: '2026-03-09' } })
    await openFrom('From')
    footerButton('Clear').click()
    await flushPromises()
    expect(lastValue(wrapper)).toEqual({ from: null, to: '2026-03-09' })
    expect(content()).toBeNull()
  })

  it('closes on Escape and returns focus to the button that opened it', async () => {
    await mountRange({ precision: 'date', modelValue: { from: '2026-03-05', to: '2026-03-09' } })
    await openFrom('To')
    const focused = document.activeElement
    expect(focused?.hasAttribute('data-selected')).toBe(true)
    focused?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(content()).toBeNull()
    expect(document.activeElement).toBe(trigger('To: open selection'))
  })
})

describe('KestrelUiDateRangePicker for dates and times', () => {
  function timeInput(end: 'From' | 'To'): HTMLInputElement {
    const input = document.body.querySelector<HTMLInputElement>(`input[aria-label="${end}: Time"]`)
    if (!input) throw new Error(`no time input for ${end}`)
    return input
  }

  function typeTime(end: 'From' | 'To', text: string) {
    const time = timeInput(end)
    time.value = text
    time.dispatchEvent(new Event('input'))
    time.dispatchEvent(new Event('blur'))
  }

  it('shows date and time of each end in their own fields and has no time row in the calendar', async () => {
    await mountRange({ precision: 'datetime', modelValue: { from: '2026-03-05T08:00', to: '2026-03-09T18:00' } })
    expect(timeInput('From').value).toBe('08:00')
    expect(timeInput('To').value).toBe('18:00')
    await openFrom('To')
    expect(document.body.querySelector('.ui-datepicker__content .ui-datepicker__time')).toBeNull()
    expect(document.body.querySelector('.ui-datepicker__content input')).toBeNull()
  })

  it('keeps the time of the end when a day is picked in the calendar', async () => {
    const wrapper = await mountRange({
      precision: 'datetime',
      modelValue: { from: '2026-03-05T08:00', to: '2026-03-09T18:00' },
    })
    await openFrom('To')
    dayButton('12').click()
    await flushPromises()
    expect(lastValue(wrapper)).toEqual({ from: '2026-03-05T08:00', to: '2026-03-12T18:00:00' })
    expect(content()).toBeNull()
  })

  it('writes a changed time as soon as it is entered', async () => {
    const wrapper = await mountRange({
      precision: 'datetime',
      modelValue: { from: '2026-03-05T08:00', to: '2026-03-09T18:00' },
    })
    typeTime('To', '1615')
    await flushPromises()
    expect(lastValue(wrapper)).toEqual({ from: '2026-03-05T08:00', to: '2026-03-09T16:15:00' })
  })

  it('starts an empty From at midnight and an empty To at the last minute of the day', async () => {
    const wrapper = await mountRange({ precision: 'datetime', modelValue: null })
    await openFrom('From')
    dayButton('12').click()
    await flushPromises()
    const from = String(lastRange(wrapper).from)
    expect(from).toMatch(/-12T00:00:00$/)
    expect(timeInput('From').value).toBe('00:00')
    expect(content()?.getAttribute('aria-label')).toBe('To: choose a date and time')
    await wrapper.setProps({ modelValue: { from, to: null } })
    dayButton('14').click()
    await flushPromises()
    expect(String(lastRange(wrapper).to)).toMatch(/-14T23:59:00$/)
    expect(timeInput('To').value).toBe('23:59')
  })

  it('fills in the current date and time of the given zone with Now', async () => {
    const wrapper = await mountRange({ precision: 'datetime', modelValue: { from: '2026-03-05T08:00', to: null } })
    const before = now('UTC')
    const nowButtons = [...document.body.querySelectorAll<HTMLButtonElement>('.ui-daterange button')].filter(
      (b) => b.textContent?.trim() === 'Now',
    )
    expect(nowButtons).toHaveLength(2)
    nowButtons[1]?.click()
    await flushPromises()
    const to = String(lastRange(wrapper).to)
    expect(to.slice(0, 10)).toBe(before.toString().slice(0, 10))
    expect(to.slice(11, 16)).toMatch(/^\d{2}:\d{2}$/)
  })

  it('reports a half end as incomplete, names what is missing and writes no value for it', async () => {
    const wrapper = await mountRange({
      precision: 'datetime',
      modelValue: { from: '2026-03-05T08:00', to: '2026-03-09T18:00' },
    })
    typeTime('To', '')
    await flushPromises()
    expect(lastValue(wrapper)).toEqual({ from: '2026-03-05T08:00', to: null })
    expect(wrapper.emitted('incomplete')?.at(-1)).toEqual([true, 'Time missing.'])
    expect(document.body.querySelector('.ui-datepicker__missing')).toBeNull()
    timeInput('To')
      .closest('.ui-datepicker')
      ?.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }))
    await flushPromises()
    expect(document.body.querySelector('.ui-datepicker__missing')?.textContent).toBe(
      'Time missing.Fix: Add a time or clear the date.',
    )
    expect(timeInput('To').getAttribute('aria-invalid')).toBe('true')
    timeInput('To').dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await flushPromises()
    expect(document.body.querySelector('.ui-datepicker__missing')?.textContent).toContain('Time missing.')
    typeTime('To', '1800')
    await flushPromises()
    expect(wrapper.emitted('incomplete')?.at(-1)).toEqual([false])
  })

  it('clears only the end being edited', async () => {
    const wrapper = await mountRange({
      precision: 'datetime',
      modelValue: { from: '2026-03-05T08:00', to: '2026-03-09T18:00' },
    })
    await openFrom('To')
    footerButton('Clear').click()
    await flushPromises()
    expect(lastValue(wrapper)).toEqual({ from: '2026-03-05T08:00', to: null })
  })
})

describe('KestrelUiDateRangePicker states', () => {
  it('marks only the To end invalid when invalid names it', async () => {
    const wrapper = await mountRange({ precision: 'date', modelValue: null, invalid: 'to' })
    const { from, to } = ends(wrapper)
    expect(from.attributes('aria-invalid')).toBeUndefined()
    expect(to.attributes('aria-invalid')).toBe('true')
  })

  it('marks both ends invalid, required and warned', async () => {
    const wrapper = await mountRange({
      precision: 'date',
      modelValue: null,
      invalid: true,
      required: true,
      warning: true,
    })
    for (const end of Object.values(ends(wrapper))) {
      expect(end.attributes('aria-invalid')).toBe('true')
      expect(end.attributes('aria-required')).toBe('true')
      expect(end.attributes('data-warning')).toBe('true')
    }
  })

  it('disables both ends and both calendar buttons', async () => {
    const wrapper = await mountRange({ precision: 'date', modelValue: null, disabled: true })
    for (const end of Object.values(ends(wrapper))) expect(end.attributes('data-disabled')).toBeDefined()
    expect(trigger('From: open selection').disabled).toBe(true)
    expect(trigger('To: open selection').disabled).toBe(true)
  })

  it('shows an empty read-only end as a dash for assistive technology, without its calendar button', async () => {
    const wrapper = await mountRange({
      precision: 'date',
      modelValue: { from: '2026-03-05', to: null },
      readonly: true,
    })
    const empty = wrapper.findAll('.ui-datepicker__segment--empty')
    expect(empty).toHaveLength(1)
    expect(empty[0]!.get('[aria-hidden="true"]').text()).toBe('—')
    expect(empty[0]!.get('.ui-datepicker__empty-text').text()).toBe('no value')
    expect(wrapper.findAll('.ui-datepicker__trigger')).toHaveLength(1)
  })

  it('shows a read-only range without the buttons that change it', async () => {
    const wrapper = await mountRange({
      precision: 'datetime',
      modelValue: { from: '2026-03-05T08:00', to: '2026-03-09T18:00' },
      readonly: true,
    })
    for (const end of Object.values(ends(wrapper))) {
      expect(end.attributes('data-readonly')).toBeDefined()
      expect(end.attributes('data-disabled')).toBeUndefined()
    }
    await openFrom('From')
    expect(content()).not.toBeNull()
    expect(document.body.querySelector('.ui-datepicker__footer')).toBeNull()
    expect(document.body.querySelector('.ui-datepicker__time')).toBeNull()
  })
})

describe('KestrelUiDateRangePicker for times of day', () => {
  function timeInput(id: string): HTMLInputElement {
    const label = [...document.body.querySelectorAll('label')].find((l) => l.textContent?.trim() === id)
    const input = label ? document.getElementById(label.htmlFor) : null
    if (!(input instanceof HTMLInputElement)) throw new Error(`no time input labelled ${id}`)
    return input
  }

  function type(input: HTMLInputElement, text: string) {
    input.value = text
    input.dispatchEvent(new Event('input'))
    input.dispatchEvent(new Event('blur'))
  }

  it('shows two labelled time inputs in a named group and no calendar', async () => {
    const wrapper = await mountRange({
      precision: 'time',
      modelValue: { from: '09:00', to: '17:30' },
      ariaLabel: 'Opening hours',
    })
    expect(wrapper.get('.ui-daterange').attributes('role')).toBe('group')
    expect(wrapper.get('.ui-daterange').attributes('aria-label')).toBe('Opening hours')
    expect(timeInput('From').value).toBe('09:00')
    expect(timeInput('To').value).toBe('17:30')
    expect(document.body.querySelector('.ui-datepicker__calendar')).toBeNull()
    expect(
      [...document.body.querySelectorAll('.ui-time__toggle')].map((button) => button.getAttribute('aria-label')),
    ).toEqual(['From: show times', 'To: show times'])
  })

  it('writes each typed end as HH:mm', async () => {
    const wrapper = await mountRange({ precision: 'time', modelValue: null })
    type(timeInput('From'), '9')
    await flushPromises()
    expect(lastValue(wrapper)).toEqual({ from: '09:00', to: null })
    await wrapper.setProps({ modelValue: { from: '09:00', to: null } })
    type(timeInput('To'), '1730')
    await flushPromises()
    expect(lastValue(wrapper)).toEqual({ from: '09:00', to: '17:30' })
  })

  it('reports a mistyped end', async () => {
    const wrapper = await mountRange({ precision: 'time', modelValue: null })
    type(timeInput('To'), '25:00')
    await flushPromises()
    expect(wrapper.emitted('invalid')?.at(-1)).toEqual(['to', true])
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    const line = wrapper.get('.ui-daterange > .ui-datepicker__missing')
    expect(line.text()).toBe('“25:00” is not a time.Fix: Enter a time as HH:MM, for example 09:30.')
    expect(line.attributes('role')).toBe('alert')
    expect(timeInput('To').getAttribute('aria-describedby')).toBe(line.attributes('id'))
    expect(timeInput('From').getAttribute('aria-describedby')).toBeNull()
  })

  it('marks only To invalid, both required, and takes the From id', async () => {
    await mountRange({ precision: 'time', modelValue: null, invalid: 'to', required: true, fromId: 'opens-at' })
    expect(timeInput('From').id).toBe('opens-at')
    expect(timeInput('From').getAttribute('aria-invalid')).toBeNull()
    expect(timeInput('To').getAttribute('aria-invalid')).toBe('true')
    expect(timeInput('From').getAttribute('aria-required')).toBe('true')
    expect(timeInput('To').getAttribute('aria-required')).toBe('true')
  })

  it('disables and locks both ends', async () => {
    await mountRange({ precision: 'time', modelValue: null, disabled: true })
    expect(timeInput('From').disabled).toBe(true)
    expect(timeInput('To').disabled).toBe(true)
  })
})
