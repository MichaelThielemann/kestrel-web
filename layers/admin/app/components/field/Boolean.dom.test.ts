import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { h, ref } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import FieldBoolean from './Boolean.vue'

const YES = en['field.boolean.yes']
const NO = en['field.boolean.no']

async function mountField(stored: boolean | undefined) {
  const value = ref(stored)
  const written: unknown[] = []
  const wrapper = await mountSuspended({
    setup: () => () =>
      h(FieldBoolean, {
        field: { type: 'boolean', required: false, unique: false },
        name: 'Show the date',
        locale: 'en',
        modelValue: value.value,
        'onUpdate:modelValue': (next: boolean | undefined) => {
          written.push(next)
          value.value = next
        },
      }),
  })
  const option = (label: string) => wrapper.findAll('button').find((button) => button.text() === label)!
  const chosen = () =>
    wrapper
      .findAll('button')
      .filter((button) => button.attributes('aria-pressed') === 'true')
      .map((button) => button.text())
  return { option, chosen, written }
}

describe('KestrelFieldBoolean', () => {
  it('chooses neither option without a value', async () => {
    expect((await mountField(undefined)).chosen()).toEqual([])
  })

  it.each([undefined, false, true])(
    'keeps the chosen option when it is clicked again, starting from %s',
    async (stored) => {
      const { option, chosen, written } = await mountField(stored)
      if (stored !== true) await option(YES).trigger('click')
      const before = [...written]
      for (let click = 0; click < 2; click++) {
        await option(YES).trigger('click')
        expect(chosen()).toEqual([YES])
      }
      expect(written).toEqual(before)

      await option(NO).trigger('click')
      expect(chosen()).toEqual([NO])
      expect(written).toEqual([...before, false])
    },
  )
})
