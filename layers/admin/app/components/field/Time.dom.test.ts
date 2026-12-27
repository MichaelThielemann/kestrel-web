import { describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'
import { editorFormContextKey, type EditorFormContext } from '../../utils/editor-form-context'
import { ref } from 'vue'
import UiTimeInput from '../ui/TimeInput.vue'
import FieldTime from './Time.vue'

function mountTime(
  props: {
    modelValue?: string | null
    error?: string | null
    step?: number
    required?: boolean
    fieldKey?: string
  } = {},
  provide: Record<symbol, unknown> = {},
) {
  const field = boundaryCast<FieldDef>(
    {
      type: 'time',
      label: 'Start',
      required: props.required ?? false,
      options: props.step === undefined ? {} : { step: props.step },
    },
    'json',
  )
  return mountSuspended(FieldTime, {
    props: {
      field,
      name: 'Start',
      fieldKey: props.fieldKey,
      locale: 'en',
      modelValue: props.modelValue ?? null,
      error: props.error ?? null,
    },
    global: { provide },
  })
}

describe('field/Time', () => {
  it('writes the typed time as an HH:mm text and shows a stored one', async () => {
    const wrapper = await mountTime()
    const input = wrapper.get('input')
    await input.setValue('9:30')
    await input.trigger('blur')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['09:30'])
    await wrapper.setProps({ modelValue: '17:45' })
    expect(wrapper.getComponent(UiTimeInput).props('modelValue')).toBe('17:45')
    wrapper.unmount()
  })

  it('writes null for a cleared input', async () => {
    const wrapper = await mountTime({ modelValue: '08:00' })
    const input = wrapper.get('input')
    await input.setValue('')
    await input.trigger('blur')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([null])
    wrapper.unmount()
  })

  it('hands the step of the field to the list and defaults to half an hour', async () => {
    const stepped = await mountTime({ step: 15 })
    expect(stepped.getComponent(UiTimeInput).props('step')).toBe(15)
    stepped.unmount()
    const plain = await mountTime()
    expect(plain.getComponent(UiTimeInput).props('step')).toBe(30)
    plain.unmount()
  })

  it('names the field in the accessible name of the list button', async () => {
    const wrapper = await mountTime()
    expect(wrapper.get('.ui-time__toggle').attributes('aria-label')).toBe('Start: show times')
    wrapper.unmount()
  })

  it('shows only the format message while a typed time is no time of day, not the field error', async () => {
    const wrapper = await mountTime({ required: true, error: 'Choose a time.' })
    expect(wrapper.get('.ui-field__error').text()).toContain('Choose a time.')
    const input = wrapper.get('input')
    await input.setValue('25:00')
    await input.trigger('blur')
    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    expect(wrapper.get('.ui-time__invalid').text()).toContain('HH:MM')
    await input.setValue('08:00')
    await input.trigger('blur')
    expect(wrapper.find('.ui-time__invalid').exists()).toBe(false)
    expect(wrapper.get('.ui-field__error').text()).toContain('Choose a time.')
    wrapper.unmount()
  })

  it('holds the form while a typed time is no time of day', async () => {
    const markInvalid = vi.fn()
    const form = boundaryCast<EditorFormContext>({ markInvalid }, 'host')
    const wrapper = await mountTime({ fieldKey: 'start' }, { [editorFormContextKey as symbol]: form })
    const input = wrapper.get('input')
    await input.setValue('25:00')
    await input.trigger('blur')
    expect(markInvalid).toHaveBeenLastCalledWith('start', expect.any(Symbol), true, 'Start', '“25:00” is not a time.')
    await input.setValue('9:75')
    await input.trigger('blur')
    expect(markInvalid).toHaveBeenLastCalledWith('start', expect.any(Symbol), true, 'Start', '“9:75” is not a time.')
    expect(wrapper.get('.ui-time__invalid').text()).toBe(
      '“9:75” is not a time.Fix: Enter a time as HH:MM, for example 09:30.',
    )
    await input.setValue('08:00')
    await input.trigger('blur')
    expect(markInvalid).toHaveBeenLastCalledWith('start', expect.any(Symbol), false, 'Start', expect.any(String))
    wrapper.unmount()
  })

  it('is read-only for a reader who may not change the record', async () => {
    const wrapper = await mountTime({ modelValue: '08:00' }, { [viewOnlyKey as symbol]: ref(true) })
    expect(wrapper.get('input').attributes('readonly')).toBeDefined()
    expect(wrapper.find('.ui-time__toggle').exists()).toBe(false)
    wrapper.unmount()
  })
})
