import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { nextTick, ref } from 'vue'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { fieldCorrectionKey, redirectCorrection } from '../../utils/field-correction'
import { rowNotesKey } from '../../utils/row-notes'
import Repeater from './Repeater.vue'

const field: FieldDef = {
  type: 'repeater',
  options: { fields: { from: { type: 'text', label: 'From' }, to: { type: 'text', label: 'To' } } },
}

async function mountRules(notes = ref({})) {
  const wrapper = await mountSuspended(Repeater, {
    props: {
      field: field,
      name: 'Rules',
      fieldKey: 'rules',
      locale: 'en',
      modelValue: [{ from: '/a', to: '/b' }],
      'onUpdate:modelValue': (value: Record<string, unknown>[] | null | undefined) => {
        void wrapper.setProps({ modelValue: value })
      },
    },
    global: { provide: { [fieldCorrectionKey as symbol]: redirectCorrection, [rowNotesKey as symbol]: notes } },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

describe('the addresses of a redirect rule', () => {
  it('are corrected once the field is left, with a note at each', async () => {
    const wrapper = await mountRules()
    const [from, to] = wrapper.findAll('input')
    await from!.setValue(' old/ ')
    await to!.setValue('new')
    expect(wrapper.findAll('.ui-field .ui-note-line--info')).toHaveLength(0)
    from!.element.dispatchEvent(new Event('change', { bubbles: true }))
    to!.element.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()
    expect(wrapper.findAll('input').map((input) => input.element.value)).toEqual(['/old', '/new'])
    expect(wrapper.findAll('.ui-field .ui-note-line--info').map((note) => note.text())).toEqual([
      `${en['corrections.edgeWhiteSpace']} ${en['corrections.slashAdded']} ${en['corrections.slashRemoved']}`,
      en['corrections.slashAdded'],
    ])
  })

  it('say beside a warning what the last save corrected', async () => {
    const wrapper = await mountRules(
      ref({
        rules: {
          0: [
            { text: 'Matches a live page', field: 'from' },
            { text: 'Spaces removed.', field: 'from', tone: 'info' },
          ],
        },
      }),
    )
    expect(wrapper.get('.redirect-note').text()).toBe('Matches a live page')
    expect(wrapper.findAll('.ui-field .ui-note-line--info').map((note) => note.text())).toEqual(['Spaces removed.'])
  })
})
