import { afterEach, describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '../../i18n/en'
import { de } from '../../i18n/de'
import FieldJson from './Json.vue'

function mountField() {
  const field = boundaryCast<FieldDef>({ type: 'json', label: 'Meta' }, 'json')
  return mountSuspended(FieldJson, { props: { field, name: 'Meta', locale: 'en', modelValue: { a: 1 } } })
}

describe('field/Json', () => {
  afterEach(() => {
    document.cookie = 'kestrel-admin-lang=; Max-Age=0; path=/'
  })

  it('names unparsable input in the admin language', async () => {
    document.cookie = 'kestrel-admin-lang=de; path=/'
    const wrapper = await mountField()
    await wrapper.get('textarea').setValue('{ "a": ')
    expect(wrapper.get('.ui-field__error').text()).toBe(de['validation.invalidJson'])
    wrapper.unmount()
  })

  it('names unparsable input in English by default', async () => {
    document.cookie = 'kestrel-admin-lang=en; path=/'
    const wrapper = await mountField()
    await wrapper.get('textarea').setValue('{ "a": ')
    expect(wrapper.get('.ui-field__error').text()).toBe(en['validation.invalidJson'])
    wrapper.unmount()
  })

  it('shows no error for valid input', async () => {
    const wrapper = await mountField()
    await wrapper.get('textarea').setValue('{ "a": 2 }')
    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    wrapper.unmount()
  })
})
