import { computed, reactive, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { useEditFormValidation } from './useEditFormValidation'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'

vi.mock('#kestrel/consumer-admin-i18n', () => ({ default: {} }))
vi.mock('#kestrel/field-types', () => ({ default: {} }))
const blocks = vi.hoisted(() => ({ definitions: [] as unknown[] }))
vi.mock('#kestrel/blocks', () => ({ blockDefinitions: [] }))
vi.mock('#kestrel-admin/composables/useBlocks', () => ({ useBlocks: () => ({ blocks: { value: blocks.definitions } }) }))
vi.mock('#kestrel/block-images', () => ({ blockImages: {} }))

const fieldsDef: Record<string, SerializedField> = {
  title: { type: 'text', required: true, unique: false },
  subtitle: { type: 'text', required: false, unique: false, condition: { field: 'title' } },
}

function setup(defs: Record<string, SerializedField> = fieldsDef, lang: 'en' | 'de' = 'en') {
  const fields = ref(defs)
  const values = reactive<Record<string, unknown>>({ title: '', subtitle: '' })
  const validation = useEditFormValidation({ fields, values, blocksField: computed(() => ''), t: catalogTranslate(lang), lang: () => lang })
  return { values, validation }
}

const field = (type: string, extra: Record<string, unknown> = {}) => boundaryCast<SerializedField>({ type, required: false, unique: false, ...extra }, 'json')

const formFields: Record<string, SerializedField> = {
  title: field('text', { required: true, options: { minLength: 3 } }),
  count: field('number', { options: { min: 1, max: 5 } }),
  kind: field('choice', { options: { choices: [{ label: 'A', value: 'a' }] } }),
  target: field('link'),
}

describe('useEditFormValidation', () => {
  it('validateOne reports a required-field error for an empty value', () => {
    const { validation } = setup()

    validation.validateOne('title')

    expect(validation.errors.title).toBe('This field is required.')
  })

  it('validateOne and validateAll drop the server reason held for a field they judge again', () => {
    const { validation } = setup()
    validation.errorReasons.title = 'parentMissing'
    validation.errorReasons.subtitle = 'parentWithoutSlug'

    validation.validateOne('title')
    expect(validation.errorReasons).toEqual({ subtitle: 'parentWithoutSlug' })

    validation.errorReasons.title = 'parentMissing'
    validation.validateAll()
    expect(validation.errorReasons).toEqual({})
  })

  it('validateOne clears the error for a field hidden by its condition', () => {
    const { validation } = setup()

    validation.validateOne('subtitle')

    expect(validation.errors.subtitle).toBe('')
  })

  it('validateAll returns false and fills in every visible field error', () => {
    const { validation } = setup()

    const ok = validation.validateAll()

    expect(ok).toBe(false)
    expect(validation.errors.title).toBe('This field is required.')
  })

  it('validateAll returns true once all visible fields are valid', () => {
    const { values, validation } = setup()
    values.title = 'Hello'

    const ok = validation.validateAll()

    expect(ok).toBe(true)
    expect(validation.errors.title).toBe('')
  })

  it('validateBlocksClientSide is a no-op when the collection has no blocks field', () => {
    const { validation } = setup()

    expect(validation.validateBlocksClientSide()).toBe(true)
    expect(validation.blockErrors.value.size).toBe(0)
  })

  it.each<['en' | 'de', Record<'title' | 'short' | 'count' | 'kind' | 'target', string>]>([
    ['en', {
      title: 'This field is required.', short: 'Must be at least 3 characters.', count: 'Must be at most 5.',
      kind: 'Invalid selection.', target: 'Use an http(s), mailto or tel address, or a path starting with /, # or ?.',
    }],
    ['de', {
      title: 'Dieses Feld ist erforderlich.', short: 'Muss mindestens 3 Zeichen lang sein.', count: 'Darf höchstens 5 sein.',
      kind: 'Ungültige Auswahl.', target: 'Eine http(s)-, mailto- oder tel-Adresse oder einen Pfad verwenden, der mit /, # oder ? beginnt.',
    }],
  ])('words the problems of a form in the admin language %s', (lang, text) => {
    const { values, validation } = setup(formFields, lang)

    expect(validation.validateAll()).toBe(false)
    expect(validation.errors.title).toBe(text.title)

    values.title = 'ab'
    values.count = 9
    values.kind = 'z'
    values.target = { type: 'external', url: 'kontakt' }
    expect(validation.validateAll()).toBe(false)
    expect(validation.errors.title).toBe(text.short)
    expect(validation.errors.count).toBe(text.count)
    expect(validation.errors.kind).toBe(text.kind)
    expect(validation.errors.target).toBe(text.target)
  })

  it('writes the limit of a problem in the number format of the admin language', () => {
    const defs = { title: field('text', { options: { minLength: 10000 } }), count: field('number', { options: { min: 1.5 } }) }
    const { values, validation } = setup(defs, 'de')
    values.title = 'kurz'
    values.count = 1

    expect(validation.validateAll()).toBe(false)
    expect(validation.errors.title).toBe('Muss mindestens 10.000 Zeichen lang sein.')
    expect(validation.errors.count).toBe('Muss mindestens 1,5 sein.')
  })
})

describe('useEditFormValidation for blocks', () => {
  const hours = field('dateRange', { options: { mode: 'time' } })
  const heading = field('text', { required: true })
  blocks.definitions.push({ name: 'event', label: 'Event', fields: { heading, hours } })
  blocks.definitions.push({ name: 'gallery', label: 'Gallery', fields: { images: field('media', { label: 'Images', options: { multiple: true, max: 2 } }) } })

  function blockSetup(props: Record<string, unknown>) {
    const values = reactive<Record<string, unknown>>({ body: [{ id: 'b1', type: 'event', props }] })
    return useEditFormValidation({ fields: ref({}), values, blocksField: computed(() => 'body'), t: catalogTranslate('en') })
  }

  it('flags a block that holds more files than its field allows, before any save, and names it with the field', () => {
    const values = reactive<Record<string, unknown>>({ body: [{ id: 'g1', type: 'gallery', props: { images: ['a', 'b', 'c'] } }, { id: 'g2', type: 'gallery', props: { images: ['a'] } }] })
    const validation = useEditFormValidation({ fields: ref({}), values, blocksField: computed(() => 'body'), t: catalogTranslate('en') })

    expect([...validation.limitBlocks.value.keys()]).toEqual(['g1'])
    expect(validation.limitBlocks.value.get('g1')).toEqual(['This field holds 3 files, more than the 2 allowed. Remove files to save.'])
    expect(validation.limitNotice.value).toContain('(Gallery › Images)')
  })

  it('refuses a block whose time range ends before it starts', () => {
    const validation = blockSetup({ heading: 'Open day', hours: { from: '17:30', to: '09:00' } })

    expect(validation.validateBlocksClientSide()).toBe(false)
    expect(validation.blockErrors.value.get('b1')).toEqual([{ field: 'hours', message: 'The end must not be before the start.' }])
  })

  it('lets the block go again once the range is in order', () => {
    const props = reactive<Record<string, unknown>>({ heading: 'Open day', hours: { from: '17:30', to: '09:00' } })
    const validation = blockSetup(props)
    validation.validateBlocksClientSide()

    props.hours = { from: '09:00', to: '17:30' }
    expect(validation.validateBlocksClientSide()).toBe(true)
  })
})

describe('useEditFormValidation stored limits', () => {
  const limited = {
    title: field('text'),
    gallery: field('media', { label: 'Images', options: { multiple: true, max: 2 } }),
  }

  it('names a field that holds more entries than allowed, live, until it is back within the limit', () => {
    const { values, validation } = setup(limited)
    values.gallery = ['a', 'b', 'c']
    expect(validation.limitNotice.value).toBe('This entry cannot be saved yet: 1 field holds more than allowed (Images). Remove entries to save.')
    values.gallery = ['a', 'b']
    expect(validation.limitNotice.value).toBe('')
  })

  it('says nothing for a list within its limit and counts several fields', () => {
    const { values, validation } = setup({ ...limited, other: field('repeater', { options: { fields: {}, max: 1 } }) })
    values.gallery = ['a']
    values.other = [{}, {}]
    expect(validation.limitNotice.value).toContain('1 field holds more than allowed (Other)')
    values.gallery = ['a', 'b', 'c']
    expect(validation.limitNotice.value).toContain('2 fields hold more than allowed (Images; Other)')
  })

  it('words the notice in German', () => {
    const { values, validation } = setup(limited, 'de')
    values.gallery = ['a', 'b', 'c']
    expect(validation.limitNotice.value).toBe('Dieser Eintrag kann noch nicht gespeichert werden: 1 Feld enthält mehr als erlaubt (Images). Entfernen Sie Einträge, um zu speichern.')
  })
})
