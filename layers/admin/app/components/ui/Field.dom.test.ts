import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import Field from './Field.vue'
import Fieldset from './Fieldset.vue'

describe('KestrelUiField messages', () => {
  it('marks an error with a circle-x icon and a warning with a triangle icon', async () => {
    const error = await mountSuspended(Field, { props: { label: 'Titel', error: 'Pflichtfeld' }, slots: { default: '<input>' } })
    expect(error.get('.ui-field__error .ui-icon').attributes('data-icon')).toBe('circle-x')

    const warning = await mountSuspended(Field, { props: { label: 'Titel', warning: 'Zu lang' }, slots: { default: '<input>' } })
    expect(warning.get('.ui-field__warning .ui-icon').attributes('data-icon')).toBe('triangle-alert')
  })

  it('shows a warning only while there is no error and accepts null for both', async () => {
    const both = await mountSuspended(Field, { props: { label: 'Titel', error: 'Pflichtfeld', warning: 'Zu lang' }, slots: { default: '<input>' } })
    expect(both.find('.ui-field__warning').exists()).toBe(false)

    const none = await mountSuspended(Field, { props: { label: 'Titel', error: null, warning: null }, slots: { default: '<input>' } })
    expect(none.find('.ui-field__error, .ui-field__warning').exists()).toBe(false)
  })

  it('draws the same two icons in a fieldset', async () => {
    const error = await mountSuspended(Fieldset, { props: { label: 'Status', error: 'Pflichtfeld' }, slots: { default: '<input>' } })
    expect(error.get('.ui-fieldset__error .ui-icon').attributes('data-icon')).toBe('circle-x')

    const warning = await mountSuspended(Fieldset, { props: { label: 'Status', warning: 'Prüfen' }, slots: { default: '<input>' } })
    expect(warning.get('.ui-fieldset__warning .ui-icon').attributes('data-icon')).toBe('triangle-alert')
  })
})
