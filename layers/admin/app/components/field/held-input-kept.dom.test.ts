import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, nextTick, ref, type Component } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import FieldJson from './Json.vue'
import FieldTime from './Time.vue'
import FieldDatetime from './Datetime.vue'
import FieldDateRange from './DateRange.vue'
import { editorFormContextKey, type EditorFormContext } from '../../utils/editor-form-context'
import { keptInputs } from '../../utils/kept-inputs'

async function mountToggled(component: Component, type: string, options: Record<string, unknown> = {}) {
  const markInvalid = vi.fn<EditorFormContext['markInvalid']>()
  const kept = keptInputs({ markInvalid, shown: () => true })
  const shown = ref(true)
  const field = boundaryCast<FieldDef>({ type, label: 'Held', options }, 'json')
  const value = ref<unknown>(null)
  const update = (next: unknown) => {
    value.value = next
  }
  const Host = defineComponent({
    render: () =>
      shown.value
        ? h(component, {
            field,
            name: 'Held',
            fieldKey: 'held',
            locale: 'en',
            id: 'held',
            modelValue: value.value,
            'onUpdate:modelValue': update,
          })
        : h('div'),
  })
  const wrapper = await mountSuspended(Host, {
    attachTo: document.body,
    global: {
      provide: { [editorFormContextKey as symbol]: boundaryCast<EditorFormContext>({ markInvalid, kept }, 'host') },
    },
  })
  onTestFinished(() => wrapper.unmount())
  const toggle = async () => {
    shown.value = !shown.value
    await nextTick()
    await nextTick()
  }
  const heldNow = () => {
    const held = new Set<symbol>()
    for (const [, token, invalid] of markInvalid.mock.calls) {
      if (invalid) held.add(token)
      else held.delete(token)
    }
    return held.size
  }
  return { wrapper, kept, toggle, heldNow }
}

async function type(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new FocusEvent('blur'))
  await nextTick()
}

function expectKept(kept: ReturnType<typeof keptInputs>, typed: string) {
  const texts = kept.texts()
  expect(texts.map((held) => held.label)).toEqual(['Held'])
  expect(texts[0]?.text).toContain(typed)
}

const inputs = () =>
  [
    ...document.body.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      'textarea, input:not([type=hidden]):not([aria-hidden])',
    ),
  ].filter((element) => element.tabIndex !== -1)

describe('input a field holds, after it left the screen', () => {
  it.each([
    ['broken JSON', FieldJson, 'json', {}, 0, '{ "a": '],
    ['a time that is none', FieldTime, 'time', {}, 0, '25:99'],
    ['a time without its date', FieldDatetime, 'datetime', {}, 0, '10:30'],
    ['a time of a date and time that is none', FieldDatetime, 'datetime', {}, 0, '25:99'],
    ['an end of a range without its date', FieldDateRange, 'dateRange', {}, 1, '10:30'],
    ['an opening time that is none', FieldDateRange, 'dateRange', { mode: 'time' }, 0, '25:99'],
  ])('is back, still counts and is named: %s', async (_case, component, fieldType, options, index, typed) => {
    const { kept, toggle, heldNow } = await mountToggled(component, fieldType, options)
    await type(inputs()[index]!, typed)
    expect(heldNow()).toBeGreaterThan(0)

    await toggle()
    expect(heldNow()).toBe(1)
    expectKept(kept, typed)

    await toggle()
    expect(inputs()[index]?.value).toBe(typed)
    expect(heldNow()).toBe(1)
    expectKept(kept, typed)

    await type(inputs()[index]!, '')
    expect(heldNow()).toBe(0)
    expect(kept.texts()).toEqual([])
  })
})

describe('a typed date that makes none, after it left the screen', () => {
  const segment = (part: string, at: number) =>
    document.body.querySelectorAll<HTMLElement>(`[data-date-part="${part}"]`)[at]
  async function typeDate(at: number, day: string, month: string, year: string) {
    for (const [part, digits] of Object.entries({ day, month, year })) {
      segment(part, at)?.focus()
      for (const key of digits === '' ? ['Backspace', 'Backspace', 'Backspace', 'Backspace'] : digits) {
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
        await nextTick()
      }
    }
  }

  it.each([
    ['a date', FieldDatetime, 'datetime', { precision: 'date' }, 0],
    ['a date with a time', FieldDatetime, 'datetime', {}, 0],
    ['the end of a period', FieldDateRange, 'dateRange', { mode: 'date' }, 1],
    ['the end of a period with times', FieldDateRange, 'dateRange', {}, 1],
  ])('is back, still counts, says why and is named: %s', async (_case, component, fieldType, options, at) => {
    const { wrapper, kept, toggle, heldNow } = await mountToggled(component, fieldType, options)
    await typeDate(at, '29', '02', '2027')
    expect(heldNow()).toBe(1)

    await toggle()
    expect(heldNow()).toBe(1)
    expectKept(kept, '02/29/2027')

    await toggle()
    expect(segment('day', at)?.textContent).toBe('29')
    expect(wrapper.text()).toContain('02/29/2027 does not exist. The month has 28 days.')
    expect(heldNow()).toBe(1)

    await typeDate(at, '', '', '')
    expect(heldNow()).toBe(0)
  })
})

describe('a JSON field and a number it cannot store exactly', () => {
  it('keeps the text, says why, and does not take over the rounded value', async () => {
    const { wrapper, heldNow } = await mountToggled(FieldJson, 'json')
    await type(inputs()[0]!, '{ "id": 12345678901234567890 }')
    expect(heldNow()).toBe(1)
    expect(wrapper.text()).toContain('cannot be stored exactly')
    expect(inputs()[0]?.value).toBe('{ "id": 12345678901234567890 }')
    await type(inputs()[0]!, '{ "id": "12345678901234567890" }')
    expect(heldNow()).toBe(0)
  })
})
