import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import FieldDateRange from './DateRange.vue'

function field(def: Record<string, unknown>): FieldDef {
  return boundaryCast<FieldDef>({ type: 'dateRange', ...def }, 'json')
}

const hours = field({ required: true, options: { mode: 'time' } })

function invalidEnds(wrapper: {
  findAll: (selector: 'input') => { attributes: (name: string) => string | undefined }[]
}): boolean[] {
  return wrapper.findAll('input').map((input) => input.attributes('aria-invalid') === 'true')
}

describe('the date range field under an error', () => {
  it('names the missing end of a required range and marks only that end, whatever message the server sent', async () => {
    const wrapper = await mountSuspended(FieldDateRange, {
      props: {
        field: hours,
        name: 'Opening hours',
        id: 'hours',
        locale: 'en',
        error: 'The value does not match the schema.',
        modelValue: { from: '09:00', to: null },
      },
    })
    expect(wrapper.get('.ui-field__error').text()).toContain(en['validation.dateRangeBothEnds'])
    expect(invalidEnds(wrapper)).toEqual([false, true])
  })

  it('names the order when To lies before From, and marks To', async () => {
    const wrapper = await mountSuspended(FieldDateRange, {
      props: {
        field: hours,
        name: 'Opening hours',
        id: 'hours',
        locale: 'en',
        error: 'The value does not match the schema.',
        modelValue: { from: '17:00', to: '09:00' },
      },
    })
    expect(wrapper.get('.ui-field__error').text()).toContain(en['validation.dateRangeOrder'])
    expect(invalidEnds(wrapper)).toEqual([false, true])
  })

  it('keeps the message it was given for a complete range in order', async () => {
    const wrapper = await mountSuspended(FieldDateRange, {
      props: {
        field: hours,
        name: 'Opening hours',
        id: 'hours',
        locale: 'en',
        error: 'Something else is wrong.',
        modelValue: { from: '09:00', to: '17:00' },
      },
    })
    expect(wrapper.get('.ui-field__error').text()).toContain('Something else is wrong.')
    expect(invalidEnds(wrapper)).toEqual([true, true])
  })

  it('labels the time list button of each end with that end', async () => {
    const wrapper = await mountSuspended(FieldDateRange, {
      props: { field: hours, name: 'Opening hours', id: 'hours', locale: 'en', modelValue: { from: null, to: null } },
    })
    const labels = wrapper.findAll('button').map((button) => button.attributes('aria-label'))
    expect(labels).toContain(en['dateRange.showTimes'].replace('{label}', en['dateRange.from']))
    expect(labels).toContain(en['dateRange.showTimes'].replace('{label}', en['dateRange.to']))
  })
})
