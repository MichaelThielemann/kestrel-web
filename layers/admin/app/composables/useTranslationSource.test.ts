import { ref, shallowRef } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { useTranslationSource } from './useTranslationSource'

const fields = ref(
  boundaryCast<Record<string, SerializedField>>(
    {
      title: { type: 'text', required: true, unique: false, localized: true },
      slug: { type: 'slug', required: true, unique: true, localized: true },
      status: { type: 'enum', required: false, unique: false, localized: false },
    },
    'json',
  ),
)

function setup(doc: Record<string, unknown> | null) {
  const setField = vi.fn()
  const source = shallowRef<Document | null>(
    doc === null ? null : boundaryCast<Document>({ id: 'p1', createdAt: 0, updatedAt: 0, ...doc }, 'json'),
  )
  const result = useTranslationSource({
    source,
    primaryLocale: ref('de'),
    fields,
    startPage: () => ({ field: 'slug', slug: 'home' }),
    setField,
  })
  return { ...result, setField }
}

describe('useTranslationSource', () => {
  it('offers the primary-locale document only once it is loaded', () => {
    expect(setup(null).translationSource.value).toBeNull()
    expect(setup({ title: 'Hallo' }).translationSource.value).toMatchObject({ locale: 'de', doc: { title: 'Hallo' } })
  })

  it('writes the source value of a localized field into the form', () => {
    const { copyFromSource, setField } = setup({ title: 'Hallo' })
    copyFromSource('title')
    expect(setField).toHaveBeenCalledWith('title', 'Hallo')
  })

  it('turns the home slug of the source into the empty slug the form holds', () => {
    const { copyFromSource, setField } = setup({ slug: 'home' })
    copyFromSource('slug')
    expect(setField).toHaveBeenCalledWith('slug', '')
  })

  it('writes nothing for a field that is not localized or that the source lacks', () => {
    const { copyFromSource, setField } = setup({ title: 'Hallo', status: 'draft' })
    copyFromSource('status')
    copyFromSource('missing')
    expect(setField).not.toHaveBeenCalled()
  })
})
