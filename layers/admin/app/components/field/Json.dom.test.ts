import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '../../i18n/en'
import { de } from '../../i18n/de'
import { editorFormContextKey, fieldScopeKey } from '../../utils/editor-form-context'
import type { EditorFormContext } from '../../utils/editor-form-context'
import FieldJson from './Json.vue'

interface MountOptions {
  scope?: string
  fieldKey?: string
  withContext?: boolean
  localized?: boolean
}

async function mountField(options: MountOptions = {}) {
  const field = boundaryCast<FieldDef>({ type: 'json', label: 'Meta', localized: options.localized }, 'json')
  const markInvalid = vi.fn<EditorFormContext['markInvalid']>()
  const provide: Record<symbol, unknown> = {}
  if (options.withContext !== false)
    provide[editorFormContextKey] = boundaryCast<EditorFormContext>({ markInvalid }, 'host')
  if (options.scope) provide[fieldScopeKey] = options.scope
  const wrapper = await mountSuspended(FieldJson, {
    props: {
      field,
      name: 'Meta',
      fieldKey: options.fieldKey,
      locale: 'en',
      modelValue: boundaryCast<unknown>({ a: 1 }, 'json'),
    },
    global: { provide },
  })
  return { wrapper, markInvalid }
}

describe('field/Json', () => {
  afterEach(() => {
    document.cookie = 'kestrel-admin-lang=; Max-Age=0; path=/'
  })

  it('names unparsable input in the admin language', async () => {
    document.cookie = 'kestrel-admin-lang=de; path=/'
    const { wrapper } = await mountField()
    await wrapper.get('textarea').setValue('{ "a": ')
    expect(wrapper.get('.ui-field__error').text()).toBe(
      `${de['validation.invalidJson']}${de['fix.label']}: ${de['validation.invalidJson.fix']}`,
    )
    wrapper.unmount()
  })

  it('names unparsable input in English by default', async () => {
    document.cookie = 'kestrel-admin-lang=en; path=/'
    const { wrapper } = await mountField()
    await wrapper.get('textarea').setValue('{ "a": ')
    expect(wrapper.get('.ui-field__error').text()).toBe(
      `${en['validation.invalidJson']}${en['fix.label']}: ${en['validation.invalidJson.fix']}`,
    )
    wrapper.unmount()
  })

  it('shows no error for valid input', async () => {
    const { wrapper } = await mountField()
    await wrapper.get('textarea').setValue('{ "a": 2 }')
    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('field/Json language', () => {
  it('marks the textarea of a localized field with the edited locale', async () => {
    const { wrapper } = await mountField({ localized: true })
    expect(wrapper.get('textarea').attributes('lang')).toBe('en')
    wrapper.unmount()
  })

  it('leaves the textarea of a field shared by all locales without a language', async () => {
    const { wrapper } = await mountField()
    expect(wrapper.get('textarea').attributes('lang')).toBeUndefined()
    wrapper.unmount()
  })
})

describe('field/Json reporting input it cannot turn into a value', () => {
  it('keeps a text that holds a key twice, says which, and hands no value on until one is gone', async () => {
    document.cookie = 'kestrel-admin-lang=de; path=/'
    const { wrapper, markInvalid } = await mountField({ fieldKey: 'meta' })
    const typed = '{ "size": 1, "size": 2 }'
    await wrapper.get('textarea').setValue(typed)
    expect(wrapper.get('.ui-field__error').text()).toBe(
      'Der Schlüssel „size“ steht mehrfach im selben Objekt. Gespeichert würde nur der letzte Wert.Lösung: Überzählige Einträge mit diesem Schlüssel entfernen oder umbenennen.',
    )
    expect(wrapper.get('textarea').element.value).toBe(typed)
    expect(markInvalid).toHaveBeenLastCalledWith(
      'meta',
      expect.any(Symbol),
      true,
      'Meta',
      expect.stringContaining('„size“'),
      '/meta',
    )
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()

    await wrapper.get('textarea').setValue('{ "": 1, "": 2 }')
    expect(wrapper.get('.ui-field__error').text()).toContain('Ein leerer Schlüssel steht mehrfach')

    await wrapper.get('textarea').setValue('{ "size": 1, "width": 2 }')
    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    expect(wrapper.emitted('update:modelValue')).toEqual([[{ size: 1, width: 2 }]])
    wrapper.unmount()
  })

  it('marks its field key while the input is not valid JSON and takes the mark back when it is', async () => {
    const { wrapper, markInvalid } = await mountField({ fieldKey: 'meta' })
    await wrapper.get('textarea').setValue('{ "a": ')
    expect(markInvalid).toHaveBeenLastCalledWith(
      'meta',
      expect.any(Symbol),
      true,
      'Meta',
      expect.stringContaining('JSON'),
      '/meta',
    )

    await wrapper.get('textarea').setValue('{ "a": 2 }')
    expect(markInvalid).toHaveBeenLastCalledWith('meta', expect.any(Symbol), false, 'Meta', expect.any(String), '/meta')
    wrapper.unmount()
  })

  it('takes the mark back when the input is emptied', async () => {
    const { wrapper, markInvalid } = await mountField({ fieldKey: 'meta' })
    await wrapper.get('textarea').setValue('{')
    await wrapper.get('textarea').setValue('')
    expect(markInvalid).toHaveBeenLastCalledWith('meta', expect.any(Symbol), false, 'Meta', expect.any(String), '/meta')
    wrapper.unmount()
  })

  it('takes the mark back when the model is set from outside', async () => {
    const { wrapper, markInvalid } = await mountField({ fieldKey: 'meta' })
    await wrapper.get('textarea').setValue('{')
    await wrapper.setProps({ modelValue: boundaryCast<unknown>({ b: 2 }, 'json') })
    expect(markInvalid).toHaveBeenLastCalledWith('meta', expect.any(Symbol), false, 'Meta', expect.any(String), '/meta')
    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    wrapper.unmount()
  })

  it('takes the mark back when it is unmounted', async () => {
    const { wrapper, markInvalid } = await mountField({ fieldKey: 'meta' })
    await wrapper.get('textarea').setValue('{')
    wrapper.unmount()
    expect(markInvalid).toHaveBeenLastCalledWith('meta', expect.any(Symbol), false, 'Meta', expect.any(String), '/meta')
  })

  it('reports under the scope of the repeater or block it sits in instead of its own key', async () => {
    const { wrapper, markInvalid } = await mountField({ fieldKey: 'meta', scope: 'blocks:b1' })
    await wrapper.get('textarea').setValue('{')
    expect(markInvalid).toHaveBeenLastCalledWith(
      'blocks:b1',
      expect.any(Symbol),
      true,
      'Meta',
      expect.any(String),
      'blocks:b1/meta',
    )
    wrapper.unmount()
  })

  it('reports with one token per instance', async () => {
    const first = await mountField({ fieldKey: 'meta' })
    const second = await mountField({ fieldKey: 'meta' })
    await first.wrapper.get('textarea').setValue('{')
    await second.wrapper.get('textarea').setValue('{')
    expect(first.markInvalid.mock.calls[0]?.[1]).not.toBe(second.markInvalid.mock.calls[0]?.[1])
    first.wrapper.unmount()
    second.wrapper.unmount()
  })

  it('shows its error and reports nothing without an editor form', async () => {
    const { wrapper, markInvalid } = await mountField({ withContext: false, fieldKey: 'meta' })
    await wrapper.get('textarea').setValue('{')
    expect(wrapper.find('.ui-field__error').exists()).toBe(true)
    expect(markInvalid).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
