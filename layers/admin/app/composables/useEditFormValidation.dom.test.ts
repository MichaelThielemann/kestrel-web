import { computed, reactive, ref } from 'vue'
import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { blockScopeKey, useEditFormValidation } from './useEditFormValidation'

const meta = boundaryCast<SerializedField>({ type: 'json', required: false, unique: false }, 'json')

function setup(values: Record<string, unknown> = {}, blocksField = '') {
  const fields = ref<Record<string, SerializedField>>({ meta })
  return useEditFormValidation({
    fields,
    values: reactive(values),
    blocksField: computed(() => blocksField),
    t: catalogTranslate('en'),
    written: () => [],
  })
}

describe('useEditFormValidation and input a field cannot turn into a value', () => {
  it('refuses the save and names the field while it is marked, and accepts again once it is not', () => {
    const validation = setup()
    const token = Symbol('a')
    validation.markInvalid('meta', token, true)

    expect(validation.validateAll()).toBe(false)
    expect(validation.errors.meta).toBe('Not valid JSON.\nFix: Check the brackets, quotes and commas.')

    validation.markInvalid('meta', token, false)
    expect(validation.validateAll()).toBe(true)
    expect(validation.errors.meta).toBe('')
  })

  it('keeps the key marked until every instance that marked it has taken it back', () => {
    const validation = setup()
    const first = Symbol('first')
    const second = Symbol('second')
    validation.markInvalid('meta', first, true)
    validation.markInvalid('meta', second, true)

    validation.markInvalid('meta', first, false)
    expect(validation.validateAll()).toBe(false)

    validation.markInvalid('meta', second, false)
    expect(validation.validateAll()).toBe(true)
  })

  it('does not let a block key block the page fields', () => {
    const validation = setup({ body: [{ id: 'b1', type: 'hero', props: { heading: 'x' } }] }, 'body')
    validation.markInvalid(blockScopeKey('b1'), Symbol('x'), true)

    expect(validation.validateAll()).toBe(true)
    expect(validation.validateBlocksClientSide()).toBe(false)
    expect([...validation.blockErrors.value.keys()]).toEqual(['b1'])
  })

  it('names the block that holds such input among its problems and counts it', () => {
    const validation = setup(
      {
        body: [
          { id: 'b1', type: 'hero', props: { heading: 'x' } },
          { id: 'b2', type: 'hero', props: { heading: 'x' } },
        ],
      },
      'body',
    )
    validation.markInvalid(blockScopeKey('b2'), Symbol('x'), true, 'Data')

    expect(validation.validateBlocksClientSide()).toBe(false)
    expect([...validation.blockErrors.value.keys()]).toEqual(['b2'])
    expect(validation.blockErrors.value.get('b2')).toEqual([
      { message: 'Data: Not valid JSON.\nFix: Check the brackets, quotes and commas.' },
    ])
  })

  it('names every field of a block that holds such input', () => {
    const validation = setup({ body: [{ id: 'b1', type: 'hero', props: { heading: 'x' } }] }, 'body')
    validation.markInvalid(blockScopeKey('b1'), Symbol('a'), true, 'Data')
    validation.markInvalid(blockScopeKey('b1'), Symbol('b'), true, 'Notes')

    validation.validateBlocksClientSide()
    expect(validation.blockErrors.value.get('b1')?.map((entry) => entry.message)).toEqual([
      'Data: Not valid JSON.\nFix: Check the brackets, quotes and commas.',
      'Notes: Not valid JSON.\nFix: Check the brackets, quotes and commas.',
    ])
  })

  it('refuses the save for a marked repeater without repeating the message of the row at the repeater', () => {
    const items = boundaryCast<SerializedField>(
      { type: 'repeater', required: false, unique: false, options: { fields: {} } },
      'json',
    )
    const fields = ref<Record<string, SerializedField>>({ items })
    const validation = useEditFormValidation({
      fields,
      values: reactive({}),
      blocksField: computed(() => ''),
      t: catalogTranslate('en'),
      written: () => [],
    })
    validation.markInvalid('items', Symbol('row'), true, 'Data')

    expect(validation.validateAll()).toBe(false)
    expect(validation.errors.items).toBe('')
  })

  it('flags no block when only a page field is marked', () => {
    const validation = setup({ body: [{ id: 'b1', type: 'hero', props: { heading: 'x' } }] }, 'body')
    validation.markInvalid('meta', Symbol('x'), true)

    expect(validation.validateBlocksClientSide()).toBe(true)
    expect(validation.blockErrors.value.size).toBe(0)
  })
})

describe('useEditFormValidation and a number field of a block holding text', () => {
  it('marks the field itself with the cause', () => {
    const validation = setup({ body: [{ id: 'b1', type: 'hero', props: { heading: 'x', amount: 1.5 } }] }, 'body')
    validation.markInvalid(
      blockScopeKey('b1'),
      Symbol('x'),
      true,
      'Amount',
      'Not a readable number.',
      `${blockScopeKey('b1')}/amount`,
    )

    expect(validation.validateBlocksClientSide()).toBe(false)
    expect(validation.blockErrors.value.get('b1')).toEqual([{ field: 'amount', message: 'Not a readable number.' }])
  })
})

describe('useEditFormValidation and marks that follow held input', () => {
  const body = () => ({ body: [{ id: 'b1', type: 'hero', props: { heading: 'x', amount: 1, size: 2 } }] })
  const marks = [
    { field: 'amount', message: 'Same cause.' },
    { field: 'size', message: 'Same cause.' },
  ]

  it('changes the mark of the field alone, not of another that says the same', () => {
    const validation = setup(body(), 'body')
    const token = Symbol('x')
    validation.blockErrors.value = new Map([['b1', marks]])
    validation.markInvalid(
      blockScopeKey('b1'),
      token,
      true,
      'Amount',
      'Number too large.',
      `${blockScopeKey('b1')}/amount`,
    )

    expect(validation.blockErrors.value.get('b1')).toEqual([
      { field: 'amount', message: 'Number too large.' },
      { field: 'size', message: 'Same cause.' },
    ])
  })

  it('drops the mark of held input once the field holds its value again', () => {
    const validation = setup(body(), 'body')
    const token = Symbol('x')
    const place = `${blockScopeKey('b1')}/amount`
    validation.markInvalid(blockScopeKey('b1'), token, true, 'Amount', 'Not a readable number.', place)
    validation.blockErrors.value = new Map([['b1', [{ field: 'amount', message: 'Not a readable number.' }]]])
    validation.markInvalid(blockScopeKey('b1'), token, false)

    expect(validation.blockErrors.value.get('b1')).toBeUndefined()
  })
})
