import { h, nextTick, provide, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { resetLocalTimeZone } from '@internationalized/date'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import UiDatePicker from '../ui/DatePicker.vue'
import UiDateRangePicker from '../ui/DateRangePicker.vue'
import FieldDatetime from './Datetime.vue'
import DateRange from './DateRange.vue'
import { viewOnlyKey } from '../../composables/useViewOnly'
import { editorFormContextKey, type EditorFormContext } from '../../utils/editor-form-context'

function mountField(options: Record<string, unknown>, modelValue: unknown = null) {
  const field = boundaryCast<FieldDef>({ type: 'datetime', label: 'When', options }, 'json')
  return mountSuspended(FieldDatetime, {
    props: { field, name: 'When', locale: 'en', modelValue: boundaryCast<number | null>(modelValue, 'json') },
  })
}

describe('field/Datetime holds a half-entered value', () => {
  const settings = [
    { name: 'a date and time', component: FieldDatetime, type: 'datetime', value: 1772700600000 },
    {
      name: 'an end of a period',
      component: DateRange,
      type: 'dateRange',
      value: { from: 1772700600000, to: 1772787000000 },
    },
  ]
  it.each(settings)(
    'reports a missing and an unreadable time of $name with the statement the field shows, instead of the stored error',
    async ({ component, type, value }) => {
      const markInvalid = vi.fn()
      const form = boundaryCast<EditorFormContext>({ markInvalid }, 'host')
      const field = boundaryCast<FieldDef>({ type, label: 'When', options: {} }, 'json')
      const wrapper = await mountSuspended(boundaryCast<typeof FieldDatetime>(component, 'host'), {
        props: {
          field,
          name: 'When',
          fieldKey: 'when',
          locale: 'en',
          error: 'Stored error',
          modelValue: boundaryCast<number | null>(value, 'json'),
        },
        global: { provide: { [editorFormContextKey as symbol]: form } },
        attachTo: document.body,
      })
      const input = wrapper.get('.ui-datepicker__clock input')
      const enter = async (text: string) => {
        await input.setValue(text)
        await input.trigger('blur')
        await input.trigger('focusout', { relatedTarget: document.body })
      }

      await enter('')
      expect(markInvalid).toHaveBeenLastCalledWith(
        'when',
        expect.any(Symbol),
        true,
        'When',
        en['datePicker.timeMissing'],
        '/when',
      )
      expect(wrapper.get('.ui-datepicker__missing').text()).toBe(
        `${en['datePicker.timeMissing']}Fix: ${en['datePicker.timeMissing.fix']}`,
      )
      expect(wrapper.text()).not.toContain('Stored error')

      await enter('25:00')
      expect(markInvalid).toHaveBeenLastCalledWith(
        'when',
        expect.any(Symbol),
        true,
        'When',
        '“25:00” is not a time.',
        '/when',
      )
      expect(wrapper.findAll('.ui-datepicker__missing').map((line) => line.text())).toEqual([
        `“25:00” is not a time.Fix: ${en['timeInput.invalid.fix']}`,
      ])
      expect(wrapper.findAll('[aria-invalid="true"]').map((marked) => marked.element)).toEqual([input.element])
      expect(wrapper.text()).not.toContain('Stored error')

      await enter('10:15')
      expect(markInvalid).toHaveBeenLastCalledWith(
        'when',
        expect.any(Symbol),
        false,
        'When',
        expect.any(String),
        '/when',
      )
      expect(wrapper.text()).toContain('Stored error')
      wrapper.unmount()
    },
  )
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

  it('keeps the remove button of an unreadable value, locked, while disabled', async () => {
    const field = boundaryCast<FieldDef>({ type: 'datetime', label: 'When', options: {} }, 'json')
    const wrapper = await mountSuspended(FieldDatetime, {
      props: {
        field,
        name: 'When',
        locale: 'en',
        disabled: true,
        modelValue: boundaryCast<number | null>('2026-03-04', 'json'),
      },
    })
    expect(wrapper.get('[data-test="datetime-clear-stored"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('cuts a long stored value and moves focus to the date input after it is removed', async () => {
    const field = boundaryCast<FieldDef>({ type: 'datetime', label: 'When', options: {} }, 'json')
    const wrapper = await mountSuspended(FieldDatetime, {
      attachTo: document.body,
      props: { field, name: 'When', locale: 'en', modelValue: boundaryCast<number | null>('x'.repeat(200), 'json') },
    })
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

  it.each(['UTC', 'America/Los_Angeles', 'Pacific/Auckland'])(
    'stores and shows a date in the site time zone while the process runs in %s',
    async (processTimeZone) => {
      useZones('Europe/Berlin', processTimeZone)
      const wrapper = await mountField({ precision: 'date' })
      await wrapper.getComponent(UiDatePicker).setValue('2026-12-01')
      expect(emittedValue(wrapper)).toBe(FIRST_OF_DECEMBER_IN_BERLIN)
      await wrapper.setProps({ modelValue: FIRST_OF_DECEMBER_IN_BERLIN })
      expect(wrapper.getComponent(UiDatePicker).props('modelValue')).toBe('2026-12-01')
      wrapper.unmount()
    },
  )

  it.each(['UTC', 'America/Los_Angeles'])(
    'stores and shows a date and time in the site time zone while the process runs in %s',
    async (processTimeZone) => {
      useZones('Europe/Berlin', processTimeZone)
      const wrapper = await mountField({ precision: 'datetime' })
      await wrapper.getComponent(UiDatePicker).setValue('2026-12-01T18:30')
      expect(emittedValue(wrapper)).toBe(Date.UTC(2026, 11, 1, 17, 30))
      await wrapper.setProps({ modelValue: Date.UTC(2026, 11, 1, 17, 30) })
      expect(wrapper.getComponent(UiDatePicker).props('modelValue')).toBe('2026-12-01T18:30')
      wrapper.unmount()
    },
  )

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
    expect(picker.props('readonly')).toBe(true)
    expect(picker.props('timeZone')).toBe('UTC')
    expect(picker.props('modelValue')).toBe('2026-11-30')
    expect(wrapper.get('.ui-field__label').text()).toContain('When (UTC)')
    await picker.setValue('2026-12-01')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it('takes no input and points to the notice when the browser does not know the site time zone', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    useZones('Mars/Olympus_Mons', 'UTC')
    const wrapper = await mountField({ precision: 'date' }, FIRST_OF_DECEMBER_IN_BERLIN)
    const picker = wrapper.getComponent(UiDatePicker)
    expect(picker.props('readonly')).toBe(true)
    expect(picker.props('modelValue')).toBe('2026-11-30')
    expect(wrapper.get('.ui-field__warning').text()).toBe(en['field.datetime.zone_unavailable'])
    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    await picker.setValue('2026-12-01')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })
})

describe('field/Datetime for a reader who may not write', () => {
  it('shows the value readonly, without the now button, as the date range does', async () => {
    const field = boundaryCast<FieldDef>({ type: 'datetime', label: 'When', options: {} }, 'json')
    const Host = {
      setup() {
        provide(viewOnlyKey, ref(true))
        return () => h(FieldDatetime, { field, name: 'When', locale: 'en', disabled: true, modelValue: 1772700600000 })
      },
    }
    const wrapper = await mountSuspended(Host)
    const picker = wrapper.getComponent(UiDatePicker)
    expect(picker.props('readonly')).toBe(true)
    expect(picker.props('disabled')).toBe(false)
    expect(wrapper.find('.ui-datepicker__now').exists()).toBe(false)
    wrapper.unmount()
  })
})
