import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, reactive } from 'vue'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { interpolate } from '#kestrel-admin/composables/useT'
import { en } from '#kestrel-admin/i18n/en'
import { boundaryCast } from '#kestrel/cast'
import { editorFormContextKey } from '../../utils/editor-form-context'
import type { EditorFormContext } from '../../utils/editor-form-context'
import { useEditFormHistory } from '../../composables/useEditFormHistory'
import { useValueVersions } from '../../composables/useValueVersions'
import { useToast } from '../../composables/useToast'
import Repeater from './Repeater.vue'

const field: FieldDef = { type: 'repeater', options: { fields: { label: { type: 'text' } } } }
const label = (key: keyof typeof en, params: Record<string, string | number> = {}) => interpolate(en[key], params)
const rowName = (n: number, title: string) => label('field.repeater.row_name', { n, title })

let mounted: VueWrapper | null = null
afterEach(() => {
  useToast().clear()
  mounted?.unmount()
  mounted = null
  document.body.innerHTML = ''
})

async function form() {
  const values = reactive<Record<string, unknown>>({ items: [{ label: 'One' }, { label: 'Two' }] })
  const versions = useValueVersions()
  let wrapper: VueWrapper | null = null
  const show = () => wrapper?.setProps({ modelValue: values.items })
  const history = useEditFormHistory({ values, versions, onRestore: () => undefined })
  const context = boundaryCast<EditorFormContext>(
    { markInvalid: vi.fn(), restores: computed(() => history.restores.value), ownStep: history.ownStep },
    'host',
  )
  wrapper = await mountSuspended(Repeater, {
    attachTo: document.body,
    props: {
      field,
      name: 'Items',
      fieldKey: 'items',
      locale: 'en',
      modelValue: boundaryCast<Record<string, unknown>[]>(values.items, 'json'),
      'onUpdate:modelValue': (next: unknown) => {
        history.recordHistory('items')
        values.items = next
        versions.bump('items')
        void show()
      },
    },
    global: { provide: { [editorFormContextKey]: context } },
  })
  mounted = wrapper
  const labels = () => boundaryCast<{ label: string }[]>(values.items, 'json').map((row) => row.label)
  const type = async (text: string) => {
    await wrapper.findAll('.ui-repeater__body input')[0]!.setValue(text)
    await flushPromises()
  }
  const press = async (selector: string, at = 0) => {
    await wrapper.findAll(selector)[at]!.trigger('click')
    await flushPromises()
  }
  const step = async (go: () => void) => {
    go()
    await show()
    await flushPromises()
  }
  return { wrapper, labels, type, press, undo: () => step(history.undo), redo: () => step(history.redo) }
}

const button = (key: 'move_down' | 'duplicate_label' | 'remove_label', n: number, title: string) =>
  `button[aria-label="${label(`field.repeater.${key}`, { row: rowName(n, title) })}"]`

const ACTIONS: readonly [string, string, number, string[]][] = [
  ['adding a row', '.ui-repeater__add', 0, ['Typed', 'Two', '']],
  ['inserting a row', '.ui-insert-divider__button', 0, ['', 'Typed', 'Two']],
  ['duplicating a row', button('duplicate_label', 1, 'Typed'), 0, ['Typed', 'Typed', 'Two']],
  ['moving a row', button('move_down', 1, 'Typed'), 0, ['Two', 'Typed']],
  ['deleting a row', button('remove_label', 2, 'Two'), 0, ['Typed']],
]

describe('every row action is an undo step of its own', () => {
  it.each(ACTIONS)(
    '%s right after typing leaves the typed text to its own step, and typing right after it too',
    async (_name, selector, at, after) => {
      const { labels, type, press, undo, redo } = await form()
      await type('Typed')
      await press(selector, at)
      expect(labels()).toEqual(after)

      await undo()
      expect(labels()).toEqual(['Typed', 'Two'])
      await redo()
      expect(labels()).toEqual(after)

      await type('Later')
      await undo()
      expect(labels()).toEqual(after)
    },
  )

  it('putting a deleted row back from the toast is a step of its own too', async () => {
    const { labels, type, press, undo } = await form()
    await press(button('remove_label', 2, 'Two'))
    await type('Typed')
    void useToast().items[0]!.action!.run()
    await flushPromises()
    expect(labels()).toEqual(['Typed', 'Two'])
    await undo()
    expect(labels()).toEqual(['Typed'])
  })
})
