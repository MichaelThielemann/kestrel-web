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

vi.mock('#kestrel-admin/composables/useBlocks', () => ({
  useBlocks: () => ({ blocks: computed(() => [teaser]), load: () => [teaser] }),
}))

function validate(props: Record<string, unknown>) {
  const fields = ref<Record<string, SerializedField>>({})
  const values = reactive({ body: [{ id: 'b1', type: 'teaser', props }] })
  const validation = useEditFormValidation({ fields, values, blocksField: computed(() => 'body'), t: catalogTranslate('en'), written: () => [] })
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
})
