import { nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { resetLocalTimeZone } from '@internationalized/date'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import UiDatePicker from '../ui/DatePicker.vue'
import UiDateRangePicker from '../ui/DateRangePicker.vue'
import UiTimeInput from '../ui/TimeInput.vue'
import FieldDatetime from './Datetime.vue'
import DateRange from './DateRange.vue'
import { editorFormContextKey, type EditorFormContext } from '../../utils/editor-form-context'

function mountField(options: Record<string, unknown>, modelValue: unknown = null) {
  const field = boundaryCast<FieldDef>({ type: 'datetime', label: 'When', options }, 'json')
  return mountSuspended(FieldDatetime, { props: { field, name: 'When', locale: 'en', modelValue: boundaryCast<number | null>(modelValue, 'json') } })
}

function emitFrom(vm: unknown, held: boolean) {
  boundaryCast<{ $emit: (event: string, held: boolean) => void }>(vm, 'host').$emit('incomplete', held)
}

describe('field/Datetime holds a half-entered value', () => {
  it('reports held input to the form and shows its own message instead of the stored error', async () => {
    const markInvalid = vi.fn()
    const form = boundaryCast<EditorFormContext>({ markInvalid }, 'host')
    const field = boundaryCast<FieldDef>({ type: 'datetime', label: 'When', options: {} }, 'json')
    const wrapper = await mountSuspended(FieldDatetime, {
      props: { field, name: 'When', fieldKey: 'when', locale: 'en', error: 'Stored error', modelValue: boundaryCast<number | null>(1772700600000, 'json') },
      global: { provide: { [editorFormContextKey as symbol]: form } },
    })
    emitFrom(wrapper.getComponent(UiDatePicker).vm, true)
    await nextTick()
    expect(markInvalid).toHaveBeenLastCalledWith('when', expect.any(Symbol), true, 'When', en['datePicker.incomplete'])
    expect(wrapper.text()).not.toContain('Stored error')
    emitFrom(wrapper.getComponent(UiDatePicker).vm, false)
    await nextTick()
    expect(markInvalid).toHaveBeenLastCalledWith('when', expect.any(Symbol), false, 'When', en['datePicker.incomplete'])
    wrapper.unmount()
  })

  it('does the same for a date range with a half end', async () => {
    const markInvalid = vi.fn()
    const form = boundaryCast<EditorFormContext>({ markInvalid }, 'host')
    const field = boundaryCast<FieldDef>({ type: 'dateRange', label: 'Period', options: {} }, 'json')
    const wrapper = await mountSuspended(DateRange, {
      props: { field, name: 'Period', fieldKey: 'period', locale: 'en', modelValue: null },
      global: { provide: { [editorFormContextKey as symbol]: form } },
    })
    emitFrom(wrapper.getComponent(UiDateRangePicker).vm, true)
    await nextTick()
    expect(markInvalid).toHaveBeenLastCalledWith('period', expect.any(Symbol), true, 'Period', en['dateRange.incomplete'])
    wrapper.unmount()
  })
})

describe('field/Datetime', () => {
  afterEach(() => {
    document.cookie = 'kestrel-admin-lang=; Max-Age=0; path=/'
  })

  it('shows the picker in the admin language', async () => {
    document.cookie = 'kestrel-admin-lang=de; path=/'
    const wrapper = await mountField({})
    expect(wrapper.getComponent(UiDatePicker).props('locale')).toBe('de')
    wrapper.unmount()
  })

  it('renders the single picker and writes a number', async () => {
    const wrapper = await mountField({})
    expect(wrapper.findComponent(UiDateRangePicker).exists()).toBe(false)
    await wrapper.getComponent(UiDatePicker).setValue('2026-03-04T10:30')
    const emitted = wrapper.emitted('update:modelValue')
    expect(emitted).toHaveLength(1)
    expect(typeof emitted?.[0]?.[0]).toBe('number')
    wrapper.unmount()
  })

  it.each([
    ['a stored range object', { start: 1, end: 2 }, '{"start":1,"end":2}'],
    ['a stored string', '2026-03-04', '2026-03-04'],
    ['a number that is not finite', Number.NaN, 'NaN'],
  ])('says as an error that %s cannot be shown, names it and offers to remove it', async (_name, stored, shown) => {
    const wrapper = await mountField({}, stored)
    const error = wrapper.get('.ui-field__error')
    expect(error.text()).toBe(interpolate(en['field.datetime.unreadable'], { value: shown }))
    expect(wrapper.get('[aria-describedby]').attributes('aria-describedby')).toContain(error.attributes('id'))
    const remove = wrapper.get('[data-test="datetime-clear-stored"]')
    expect(remove.text()).toBe(en['field.datetime.clearStored'])
    await remove.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([null])
    wrapper.unmount()
  })

  it('cuts a long stored value and moves focus to the date input after it is removed', async () => {
    const field = boundaryCast<FieldDef>({ type: 'datetime', label: 'When', options: {} }, 'json')
    const wrapper = await mountSuspended(FieldDatetime, { attachTo: document.body, props: { field, name: 'When', locale: 'en', modelValue: boundaryCast<number | null>('x'.repeat(200), 'json') } })
    expect(wrapper.get('.ui-field__error').text()).toContain(`${'x'.repeat(80)}…`)
    await wrapper.get('[data-test="datetime-clear-stored"]').trigger('click')
    await wrapper.setProps({ modelValue: null })
    await nextTick()
    await nextTick()
    expect(document.activeElement?.classList.contains('ui-datepicker__segment')).toBe(true)
    wrapper.unmount()
  })

  it.each([[null], [''], [1_767_225_600_000]])('shows no notice and no remove button for %s', async (stored) => {
    const wrapper = await mountField({}, stored)
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    expect(wrapper.find('[data-test="datetime-clear-stored"]').exists()).toBe(false)
    wrapper.unmount()
  })
})

const FIRST_OF_DECEMBER_IN_BERLIN = 1_796_079_600_000
const processZone = process.env.TZ
const SITE_ZONE = 'Europe/Berlin'

function useZones(site: string, process_: string) {
  useRuntimeConfig().public.kestrelTimeZone = site
  process.env.TZ = process_
  resetLocalTimeZone()
}

function emittedValue(wrapper: Awaited<ReturnType<typeof mountField>>): unknown {
  return wrapper.emitted('update:modelValue')?.[0]?.[0]
}

describe('field/Datetime in the site time zone', () => {
  afterEach(() => {
    useRuntimeConfig().public.kestrelTimeZone = SITE_ZONE
    if (processZone === undefined) delete process.env.TZ
    else process.env.TZ = processZone
    resetLocalTimeZone()
    vi.restoreAllMocks()
  })

  it.each(['UTC', 'America/Los_Angeles', 'Pacific/Auckland'])('stores and shows a date in the site time zone while the process runs in %s', async (processTimeZone) => {
    useZones('Europe/Berlin', processTimeZone)
    const wrapper = await mountField({ precision: 'date' })
    await wrapper.getComponent(UiDatePicker).setValue('2026-12-01')
    expect(emittedValue(wrapper)).toBe(FIRST_OF_DECEMBER_IN_BERLIN)
    await wrapper.setProps({ modelValue: FIRST_OF_DECEMBER_IN_BERLIN })
    expect(wrapper.getComponent(UiDatePicker).props('modelValue')).toBe('2026-12-01')
    wrapper.unmount()
  })

  it.each(['UTC', 'America/Los_Angeles'])('stores and shows a date and time in the site time zone while the process runs in %s', async (processTimeZone) => {
    useZones('Europe/Berlin', processTimeZone)
    const wrapper = await mountField({ precision: 'datetime' })
    await wrapper.getComponent(UiDatePicker).setValue('2026-12-01T18:30')
    expect(emittedValue(wrapper)).toBe(Date.UTC(2026, 11, 1, 17, 30))
    await wrapper.setProps({ modelValue: Date.UTC(2026, 11, 1, 17, 30) })
    expect(wrapper.getComponent(UiDatePicker).props('modelValue')).toBe('2026-12-01T18:30')
    wrapper.unmount()
  })

  it.each(['UTC', 'America/Los_Angeles'])('stores and shows a time on 1970-01-01 in the site time zone while the process runs in %s', async (processTimeZone) => {
    useZones('Europe/Berlin', processTimeZone)
    const wrapper = await mountField({ precision: 'time' })
    await wrapper.getComponent(UiTimeInput).setValue('18:30')
    expect(emittedValue(wrapper)).toBe(Date.UTC(1970, 0, 1, 17, 30))
    await wrapper.setProps({ modelValue: Date.UTC(1970, 0, 1, 17, 30) })
    expect(wrapper.getComponent(UiTimeInput).props('modelValue')).toBe('18:30')
    wrapper.unmount()
  })

  it('shows only the format message while a typed time is no time of day, not the field error', async () => {
    useZones('UTC', 'UTC')
    const field = boundaryCast<FieldDef>({ type: 'datetime', label: 'Start', required: true, options: { precision: 'time' } }, 'json')
    const wrapper = await mountSuspended(FieldDatetime, { props: { field, name: 'Start', locale: 'en', modelValue: null, error: 'Choose a time.' } })
    expect(wrapper.get('.ui-field__error').text()).toContain('Choose a time.')
    const input = wrapper.get('input')
    await input.setValue('25:00')
    await input.trigger('blur')
    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    expect(wrapper.get('.ui-time__invalid').text()).toContain('HH:MM')
    await input.setValue('08:00')
    await input.trigger('blur')
    await wrapper.setProps({ modelValue: Date.UTC(1970, 0, 1, 8) })
    expect(wrapper.find('.ui-time__invalid').exists()).toBe(false)
    expect(wrapper.get('.ui-field__error').text()).toContain('Choose a time.')
    wrapper.unmount()
  })

  it('lets Today and Now of the picker read the site time zone', async () => {
    useZones('Pacific/Auckland', 'UTC')
    const wrapper = await mountField({ precision: 'datetime' })
    expect(wrapper.getComponent(UiDatePicker).props('timeZone')).toBe('Pacific/Auckland')
    wrapper.unmount()
  })

  it('takes no input without a site time zone', async () => {
    useZones('', 'America/New_York')
    const wrapper = await mountField({ precision: 'date' }, FIRST_OF_DECEMBER_IN_BERLIN)
    const picker = wrapper.getComponent(UiDatePicker)
    expect(picker.props('disabled')).toBe(true)
    expect(picker.props('modelValue')).toBeNull()
    await picker.setValue('2026-12-01')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it('takes no input and points to the notice when the browser does not know the site time zone', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    useZones('Mars/Olympus_Mons', 'UTC')
    const wrapper = await mountField({ precision: 'date' }, FIRST_OF_DECEMBER_IN_BERLIN)
    const picker = wrapper.getComponent(UiDatePicker)
    expect(picker.props('disabled')).toBe(true)
    expect(picker.props('modelValue')).toBeNull()
    expect(wrapper.get('.ui-field__warning').text()).toBe(en['field.datetime.zone_unavailable'])
    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    await picker.setValue('2026-12-01')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })
})
