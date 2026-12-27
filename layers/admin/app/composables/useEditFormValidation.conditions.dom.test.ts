import { computed, reactive, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { useEditFormValidation } from './useEditFormValidation'

const teaser: SerializedBlock = {
  name: 'teaser',
  label: 'Teaser',
  fields: {
    kind: { type: 'text', required: false, unique: false },
    url: { type: 'text', required: true, unique: false, condition: { field: 'kind', is: 'link' } },
  },
}

const news: SerializedBlock = {
  name: 'news',
  label: 'News',
  fields: {
    heading: { type: 'text', required: true, unique: false, default: 'News' },
    dated: { type: 'boolean', required: false, unique: false, default: true },
    format: { type: 'text', required: true, unique: false, condition: { field: 'dated', is: true } },
    note: { type: 'text', required: true, unique: false, condition: { not: { field: 'dated', is: true } } },
  },
}

const range = (name: string, value: unknown): SerializedBlock => ({
  name,
  label: name,
  fields: { period: { type: 'dateRange', required: true, unique: false, default: value } },
})
const open = range('open', { from: null, to: null })
const closed = range('closed', { from: 0, to: 1 })

vi.mock('#kestrel-admin/composables/useBlocks', () => ({
  useBlocks: () => ({ blocks: computed(() => [teaser, news, open, closed]), load: () => [teaser, news, open, closed] }),
}))

function validate(props: Record<string, unknown>, type = 'teaser') {
  const fields = ref<Record<string, SerializedField>>({})
  const values = reactive({ body: [{ id: 'b1', type, props }] })
  const validation = useEditFormValidation({
    fields,
    values,
    blocksField: computed(() => 'body'),
    t: catalogTranslate('en'),
    written: () => [],
  })
  return { ok: validation.validateBlocksClientSide(), errors: validation.blockErrors.value }
}

describe('useEditFormValidation and the conditions of block fields', () => {
  it('passes an empty required field its condition hides', () => {
    expect(validate({ kind: 'plain', url: '' })).toEqual({ ok: true, errors: new Map() })
  })

  it('names an empty required field its condition shows', () => {
    const { ok, errors } = validate({ kind: 'link', url: '' })
    expect(ok).toBe(false)
    expect(errors.get('b1')?.map((entry) => entry.field)).toEqual(['url'])
  })

  it('takes the default for a required field that is not stored, but not for an emptied one', () => {
    expect(validate({ format: 'long' }, 'news')).toEqual({ ok: true, errors: new Map() })
    expect(
      validate({ format: 'long', heading: null }, 'news')
        .errors.get('b1')
        ?.map((entry) => entry.field),
    ).toEqual(['heading'])
    expect(
      validate({ format: 'long', heading: '' }, 'news')
        .errors.get('b1')
        ?.map((entry) => entry.field),
    ).toEqual(['heading'])
  })

  it('does not take a range without both ends as the default of a required one', () => {
    expect(
      validate({}, 'open')
        .errors.get('b1')
        ?.map((entry) => entry.field),
    ).toEqual(['period'])
    expect(validate({}, 'closed').ok).toBe(true)
  })

  it('judges a condition by the default of a field that is not stored', () => {
    expect(
      validate({}, 'news')
        .errors.get('b1')
        ?.map((entry) => entry.field),
    ).toEqual(['format'])
    expect(
      validate({ dated: false }, 'news')
        .errors.get('b1')
        ?.map((entry) => entry.field),
    ).toEqual(['note'])
  })
})
