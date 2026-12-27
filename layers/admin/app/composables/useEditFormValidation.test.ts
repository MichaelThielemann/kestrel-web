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
vi.mock('#kestrel-admin/composables/useBlocks', () => ({
  useBlocks: () => ({ blocks: { value: blocks.definitions } }),
}))
vi.mock('#kestrel/block-images', () => ({ blockImages: {} }))

const fieldsDef: Record<string, SerializedField> = {
  title: { type: 'text', required: true, unique: false },
  subtitle: { type: 'text', required: false, unique: false, condition: { field: 'title' } },
}

function setup(
  defs: Record<string, SerializedField> = fieldsDef,
  lang: 'en' | 'de' = 'en',
  written: () => readonly string[] = () => [],
) {
  const fields = ref(defs)
  const values = reactive<Record<string, unknown>>({ title: '', subtitle: '' })
  const validation = useEditFormValidation({
    fields,
    values,
    blocksField: computed(() => ''),
    t: catalogTranslate(lang),
    lang: () => lang,
    written,
  })
  return { values, validation }
}

const field = (type: string, extra: Record<string, unknown> = {}) =>
  boundaryCast<SerializedField>({ type, required: false, unique: false, ...extra }, 'json')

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

  describe('a required field the next save may leave empty', () => {
    const required = {
      title: field('text', { required: true }),
      tags: field('choice', { required: true, options: { multiple: true, choices: [{ label: 'A', value: 'a' }] } }),
      note: field('text', { required: true, condition: { field: 'title', is: 'Fair' } }),
    }
    function open(defs: Record<string, SerializedField> = required) {
      const live = ref(false)
      const values = reactive<Record<string, unknown>>({ title: '', tags: [] })
      const validation = useEditFormValidation({
        fields: ref(defs),
        values,
        blocksField: computed(() => ''),
        t: catalogTranslate('en'),
        lang: () => 'en',
        written: () => [],
        mayBeEmpty: (name) => name !== 'note',
        savesLive: () => live.value,
      })
      return { live, values, validation }
    }

    it('is a gap once a save was tried, and refuses nothing', () => {
      const { values, validation } = open()
      expect(validation.gaps.value).toEqual({})
      expect(validation.validateAll()).toBe(true)
      expect(validation.gaps.value).toEqual({ title: 'Required for publishing.', tags: 'Required for publishing.' })
      expect(validation.errors).toEqual({ title: '', tags: '', note: '' })
      values.tags = ['a']
      validation.validateOne('title')
      expect(validation.gaps.value).toEqual({ title: 'Required for publishing.' })
      expect(validation.errors.title).toBe('')
    })

    it('is refused when the content goes live', () => {
      const { live, validation } = open()
      live.value = true
      expect(validation.validateAll()).toBe(false)
      expect(validation.errors).toMatchObject({ title: 'This field is required.', tags: 'Select at least one option.' })
      expect(validation.gaps.value).toEqual({})
      live.value = false
      expect(validation.validateAll()).toBe(true)
      expect(validation.refuseEmpty()).toBe(false)
      expect(validation.errors).toMatchObject({
        title: 'This field is required.',
        tags: 'Select at least one option.',
        note: 'This field is required.',
      })
      expect(validation.gaps.value).toEqual({})
    })

    it('refuses going live for a required range with one end, and marks it', () => {
      const { validation, values } = open({ when: field('dateRange', { required: true }) })
      values.when = { from: 1, to: null }
      expect(validation.refuseEmpty()).toBe(false)
      expect(validation.errors.when).toBe(catalogTranslate('en')('validation.dateRangeBothEnds'))
    })

    it('refuses going live for a required field its condition hides', () => {
      const { live, validation, values } = open()
      live.value = true
      values.title = 'x'
      values.tags = ['a']
      expect(validation.validateAll()).toBe(false)
    })

    it('leaves every other problem a refusal', () => {
      const { values, validation } = open()
      values.title = 'Fair'
      expect(validation.validateAll()).toBe(false)
      expect(validation.errors.note).toBe('This field is required.')
      const { validation: held } = open()
      held.markInvalid('title', Symbol('title'), true)
      expect(held.validateAll()).toBe(false)
    })
  })

  it('validateBlocksClientSide is a no-op when the collection has no blocks field', () => {
    const { validation } = setup()

    expect(validation.validateBlocksClientSide()).toBe(true)
    expect(validation.blockErrors.value.size).toBe(0)
  })

  it.each<['en' | 'de', Record<'title' | 'short' | 'count' | 'kind' | 'target', string>]>([
    [
      'en',
      {
        title: 'This field is required.',
        short: 'Must be at least 3 characters.',
        count: 'Must be at most 5.',
        kind: 'The chosen value is not one of the options.\nFix: Choose one of the options.',
        target:
          'This address is not allowed.\nFix: Use an http(s), mailto or tel address, or a path starting with /, # or ?.',
      },
    ],
    [
      'de',
      {
        title: 'Dieses Feld ist erforderlich.',
        short: 'Muss mindestens 3 Zeichen lang sein.',
        count: 'Darf höchstens 5 sein.',
        kind: 'Der gewählte Wert gehört nicht zur Auswahl.\nLösung: Eine der Optionen wählen.',
        target:
          'Diese Adresse ist nicht erlaubt.\nLösung: Eine http(s)-, mailto- oder tel-Adresse oder einen Pfad verwenden, der mit /, # oder ? beginnt.',
      },
    ],
  ])('words the problems of a form in the admin language %s', (lang, text) => {
    const { values, validation } = setup(formFields, lang, () => Object.keys(formFields))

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
    const defs = {
      title: field('text', { options: { minLength: 10000 } }),
      count: field('number', { options: { min: 1.5 } }),
    }
    const { values, validation } = setup(defs, 'de', () => Object.keys(defs))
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
  blocks.definitions.push({
    name: 'gallery',
    label: 'Gallery',
    fields: { images: field('media', { label: 'Images', options: { multiple: true, max: 2 } }) },
  })

  function blockSetup(props: Record<string, unknown>) {
    const values = reactive<Record<string, unknown>>({ body: [{ id: 'b1', type: 'event', props }] })
    return useEditFormValidation({
      fields: ref({}),
      values,
      blocksField: computed(() => 'body'),
      t: catalogTranslate('en'),
      written: () => ['body'],
    })
  }

  it('flags a block that holds more files than its field allows, before any save, and names it with the field', () => {
    const values = reactive<Record<string, unknown>>({
      body: [
        { id: 'g1', type: 'gallery', props: { images: ['a', 'b', 'c'] } },
        { id: 'g2', type: 'gallery', props: { images: ['a'] } },
      ],
    })
    const validation = useEditFormValidation({
      fields: ref({}),
      values,
      blocksField: computed(() => 'body'),
      t: catalogTranslate('en'),
      written: () => ['body'],
    })

    expect([...validation.limitBlocks.value.keys()]).toEqual(['g1'])
    expect(validation.limitBlocks.value.get('g1')).toEqual([
      'This field holds 3 files, more than the 2 allowed.\nFix: Remove files.',
    ])
    expect(validation.limitPlaces.value.map((place) => place.where)).toEqual(['Gallery (position 1) › Images'])
  })

  it('refuses a block list above its maximum at its field, and only in a write that carries it', () => {
    const written = ref<string[]>([])
    const values = reactive<Record<string, unknown>>({
      body: [{ id: 'g1', type: 'gallery', props: { images: ['a', 'b', 'c'] } }],
    })
    const validation = useEditFormValidation({
      fields: ref({}),
      values,
      blocksField: computed(() => 'body'),
      t: catalogTranslate('en'),
      written: () => written.value,
    })

    expect(validation.validateBlocksClientSide()).toBe(true)
    written.value = ['body']
    expect(validation.limitBlocked.value).toBe(true)
    expect(validation.validateBlocksClientSide()).toBe(false)
    expect(validation.blockErrors.value.get('g1')).toEqual([
      { field: 'images', message: 'This field holds 3 files, more than the 2 allowed.\nFix: Remove files.' },
    ])
  })

  it('refuses a block whose time range ends before it starts', () => {
    const validation = blockSetup({ heading: 'Open day', hours: { from: '17:30', to: '09:00' } })

    expect(validation.validateBlocksClientSide()).toBe(false)
    expect(validation.blockErrors.value.get('b1')).toEqual([
      { field: 'hours', message: 'The end must not be before the start.' },
    ])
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
    expect(validation.limitPlaces.value).toEqual([
      expect.objectContaining({ field: 'gallery', where: 'Images', blocking: false }),
    ])
    values.gallery = ['a', 'b']
    expect(validation.limitPlaces.value).toEqual([])
  })

  it('lists several fields with the label of each', () => {
    const { values, validation } = setup({ ...limited, other: field('repeater', { options: { fields: {}, max: 1 } }) })
    values.gallery = ['a']
    values.other = [{}, {}]
    expect(validation.limitPlaces.value.map((place) => place.where)).toEqual(['Other'])
    values.gallery = ['a', 'b', 'c']
    expect(validation.limitPlaces.value.map((place) => place.where)).toEqual(['Images', 'Other'])
  })

  it('lets a stored value beyond a bound the server enforces pass validateAll unless the write carries it', () => {
    const written = ref<string[]>(['status'])
    const defs = {
      title: field('text', { options: { maxLength: 5 } }),
      score: field('number', { options: { min: 3, max: 5 } }),
    }
    const { values, validation } = setup(defs, 'en', () => written.value)
    values.title = 'far too long'
    values.score = 9
    expect(validation.validateAll()).toBe(true)
    values.score = 1
    expect(validation.validateAll()).toBe(true)
    written.value = ['title', 'score']
    expect(validation.validateAll()).toBe(false)
    expect(validation.errors.score).toBe('Must be at least 3.')
  })

  it('refuses a stored value below a minimum, with a fraction or with too many decimal places only in a write that carries it', () => {
    const written = ref<string[]>([])
    const several = {
      choices: [
        { label: 'A', value: 'a' },
        { label: 'B', value: 'b' },
      ],
      multiple: true,
      min: 2,
    }
    const defs = {
      title: field('text', { options: { minLength: 3 } }),
      amount: field('number'),
      price: field('number', { options: { decimals: 2 } }),
      rows: field('repeater', { options: { fields: {}, min: 2 } }),
      files: field('media', { options: { multiple: true, min: 2 } }),
      tags: field('choice', { options: several }),
      pages: field('relation', { relation: { collection: 'pages', many: true }, options: { min: 2 } }),
    }
    const { values, validation } = setup(defs, 'en', () => written.value)
    Object.assign(values, {
      title: 'ab',
      amount: 1.5,
      price: 1.239,
      rows: [{}],
      files: ['f'],
      tags: ['a'],
      pages: ['p'],
    })
    expect(validation.validateAll()).toBe(true)
    written.value = Object.keys(defs)
    expect(validation.validateAll()).toBe(false)
    expect(validation.errors).toEqual({
      title: 'Must be at least 3 characters.',
      amount: 'Must be a whole number.',
      price: 'Must have at most 2 decimal places.',
      rows: 'This list holds 1 row, fewer than the 2 required.\nFix: Add more rows or delete all rows.',
      files: 'This field holds 1 file, fewer than the 2 required.\nFix: Add more files or empty the field.',
      tags: '1 option is chosen, fewer than the 2 required.\nFix: Choose more options or empty the field.',
      pages: '1 entry is chosen, fewer than the 2 required.\nFix: Choose more entries or empty the field.',
    })
  })

  it('lists a text above its longest length like a list above its maximum, and blocks only a write that carries it', () => {
    const written = ref<string[]>(['other'])
    const { values, validation } = setup(
      { title: field('text', { label: 'Title', options: { maxLength: 5 } }) },
      'en',
      () => written.value,
    )
    values.title = 'far too long'
    const cause = 'This text has 12 characters, more than the 5 allowed.'
    expect(validation.limitPlaces.value).toEqual([
      expect.objectContaining({
        where: 'Title',
        kind: 'length',
        message: `${cause}\nFix: Shorten the text.`,
        blocking: false,
      }),
    ])
    expect(validation.validateAll()).toBe(true)
    expect(validation.errors.title).toBe('')
    written.value = ['title']
    expect(validation.limitBlocked.value).toBe(true)
    expect(validation.validateAll()).toBe(false)
    expect(validation.errors.title).toBe(`${cause}\nFix: Shorten the text.`)
    values.title = 'fits'
    expect(validation.limitPlaces.value).toEqual([])
  })

  it('names a text of a block above its longest length at the block', () => {
    blocks.definitions.length = 0
    blocks.definitions.push({
      name: 'teaser',
      label: 'Teaser',
      fields: { lead: field('text', { label: 'Lead', options: { maxLength: 5 } }) },
    })
    const values = reactive<Record<string, unknown>>({
      body: [{ id: 't1', type: 'teaser', props: { lead: 'far too long' } }],
    })
    const validation = useEditFormValidation({
      fields: ref({}),
      values,
      blocksField: computed(() => 'body'),
      t: catalogTranslate('en'),
      written: () => ['body'],
    })
    expect(validation.limitPlaces.value).toEqual([
      expect.objectContaining({ where: 'Teaser (position 1) › Lead', kind: 'length', blockId: 't1', blocking: true }),
    ])
    expect(validation.limitBlocks.value.get('t1')).toEqual([
      'This text has 12 characters, more than the 5 allowed.\nFix: Shorten the text.',
    ])
  })

  it('lists a stored file of a type its field does not accept, and blocks only when the write carries the field', async () => {
    const written = ref<string[]>(['title'])
    const defs = { title: field('text'), cover: field('media', { label: 'Cover', options: { accept: 'image' } }) }
    const fieldsRef = ref(defs)
    const values = reactive<Record<string, unknown>>({ title: '', cover: 'f1' })
    const mediaTypes = vi.fn(() => Promise.resolve({ f1: 'application/pdf' }))
    const validation = useEditFormValidation({
      fields: fieldsRef,
      values,
      blocksField: computed(() => ''),
      t: catalogTranslate('en'),
      lang: () => 'en',
      written: () => written.value,
      mediaTypes,
    })
    await vi.waitFor(() => expect(validation.limitPlaces.value).toHaveLength(1))
    expect(mediaTypes).toHaveBeenCalledWith(['f1'])
    expect(validation.limitPlaces.value).toEqual([
      expect.objectContaining({ field: 'cover', where: 'Cover', kind: 'type', blocking: false }),
    ])
    expect(validation.limitBlocked.value).toBe(false)
    written.value = ['title', 'cover']
    expect(validation.limitBlocked.value).toBe(true)
    values.cover = null
    expect(validation.limitPlaces.value).toEqual([])
  })

  it('blocks only a place the write carries', () => {
    const written = ref<string[]>(['title'])
    const { values, validation } = setup(limited, 'en', () => written.value)
    values.gallery = ['a', 'b', 'c']
    expect(validation.limitBlocked.value).toBe(false)
    written.value = ['title', 'gallery']
    expect(validation.limitBlocked.value).toBe(true)
  })

  it('leaves the over-limit list out of the field errors, so that a save carrying other fields goes through', () => {
    const { values, validation } = setup(limited)
    values.gallery = ['a', 'b', 'c']
    expect(validation.validateAll()).toBe(true)
    expect(validation.errors.gallery).toBe('')
  })

  it('blocks the block field as a whole, and only when the write carries it', () => {
    blocks.definitions.length = 0
    blocks.definitions.push({
      name: 'gallery',
      label: 'Gallery',
      fields: { images: field('media', { label: 'Images', options: { multiple: true, max: 2 } }) },
    })
    const written = ref<string[]>(['title'])
    const values = reactive<Record<string, unknown>>({
      body: [{ id: 'g1', type: 'gallery', props: { images: ['a', 'b', 'c'] } }],
    })
    const validation = useEditFormValidation({
      fields: ref({}),
      values,
      blocksField: computed(() => 'body'),
      t: catalogTranslate('en'),
      written: () => written.value,
    })
    expect(validation.limitBlocked.value).toBe(false)
    written.value = ['body']
    expect(validation.limitBlocked.value).toBe(true)
  })

  it('names the row of a stored file of a type the field of the row does not accept, in a collection field and in a block', async () => {
    blocks.definitions.length = 0
    const icon = field('media', { label: 'Icon', options: { accept: 'image' } })
    const rows = field('repeater', { label: 'Rows', options: { fields: { icon } } })
    blocks.definitions.push({ name: 'hero', label: 'Hero', fields: { rows } })
    const values = reactive<Record<string, unknown>>({
      panels: [{ icon: 'f2' }, { icon: 'f1' }],
      body: [{ id: 'h1', type: 'hero', props: { rows: [{ icon: 'f1' }] } }],
    })
    const mediaTypes = () => Promise.resolve({ f1: 'application/pdf', f2: 'image/png' })
    const validation = useEditFormValidation({
      fields: ref({ panels: { ...rows, label: 'Panels' } }),
      values,
      blocksField: computed(() => 'body'),
      t: catalogTranslate('en'),
      written: () => ['panels'],
      mediaTypes,
    })
    await vi.waitFor(() => expect(validation.limitPlaces.value).toHaveLength(2))
    expect(validation.limitPlaces.value).toEqual([
      expect.objectContaining({
        field: 'panels',
        where: 'Panels › Row 2 › Icon',
        pointer: '/panels/1/icon',
        kind: 'type',
        blocking: true,
      }),
      expect.objectContaining({
        blockId: 'h1',
        where: 'Hero (position 1) › Rows › Row 1 › Icon',
        pointer: '/body/0/props/rows/0/icon',
        kind: 'type',
        blocking: false,
      }),
    ])
  })

  it('counts every field with a file of a type it does not accept, and leads to the first such file of a list', async () => {
    const icon = field('media', { label: 'Icon', options: { accept: 'image' } })
    const files = field('media', { label: 'Files', options: { accept: 'image', multiple: true } })
    const defs = {
      panels: field('repeater', { label: 'Panels', options: { fields: { icon, files } } }),
      gallery: { ...files, label: 'Gallery' },
    }
    const values = reactive<Record<string, unknown>>({
      panels: [{ icon: 'pdf' }, { files: ['png', 'pdf', 'pdf2'] }, { icon: 'pdf' }],
      gallery: ['png', 'pdf'],
    })
    const mediaTypes = () => Promise.resolve({ pdf: 'application/pdf', pdf2: 'application/pdf', png: 'image/png' })
    const validation = useEditFormValidation({
      fields: ref(defs),
      values,
      blocksField: computed(() => ''),
      t: catalogTranslate('en'),
      lang: () => 'en',
      written: () => [],
      mediaTypes,
    })
    await vi.waitFor(() => expect(validation.limitPlaces.value).toHaveLength(4))
    expect(
      validation.limitPlaces.value.map(({ where, pointer, field: carrier, fieldLabel }) => [
        where,
        pointer,
        carrier,
        fieldLabel,
      ]),
    ).toEqual([
      ['Panels › Row 1 › Icon', '/panels/0/icon', 'panels', 'Panels'],
      ['Panels › Row 2 › Files', '/panels/1/files/1', 'panels', 'Panels'],
      ['Panels › Row 3 › Icon', '/panels/2/icon', 'panels', 'Panels'],
      ['Gallery', '/gallery/1', 'gallery', 'Gallery'],
    ])
    expect(new Set(validation.limitPlaces.value.map(({ key }) => key)).size).toBe(4)
  })

  it('names a stored file of a type its field does not accept also where a condition hides the field', async () => {
    const defs = {
      kind: field('text', { label: 'Kind' }),
      cover: field('media', {
        label: 'Cover',
        options: { accept: 'image' },
        condition: { field: 'kind', is: 'image' },
      }),
    }
    const values = reactive<Record<string, unknown>>({ kind: '', cover: 'f1' })
    const validation = useEditFormValidation({
      fields: ref(defs),
      values,
      blocksField: computed(() => ''),
      t: catalogTranslate('en'),
      lang: () => 'en',
      written: () => ['cover'],
      mediaTypes: () => Promise.resolve({ f1: 'application/pdf' }),
    })
    await vi.waitFor(() => expect(validation.limitPlaces.value).toHaveLength(1))
    expect(validation.limitPlaces.value).toMatchObject([
      { where: 'Cover (hidden, depends on Kind)', pointer: '/kind', hiddenBy: ['Kind'], blocking: true },
    ])
  })

  it('lists the places in the order of the form, also those a condition hides', async () => {
    const image = (label: string, extra: Partial<SerializedField> = {}) =>
      field('media', { label, options: { accept: 'image' }, ...extra })
    const defs = {
      cover: image('Cover'),
      hidden: image('Hidden', { condition: { field: 'kind', is: 'image' } }),
      gallery: field('media', { label: 'Gallery', options: { multiple: true, max: 1 } }),
      kind: field('text', { label: 'Kind' }),
    }
    const values = reactive<Record<string, unknown>>({ cover: 'f1', hidden: 'f1', gallery: ['a', 'b'], kind: '' })
    const placeSchema = () => ({ fields: defs, blocks: [], order: ['hidden', 'gallery', 'kind', 'cover'] })
    const validation = useEditFormValidation({
      fields: ref(defs),
      values,
      blocksField: computed(() => ''),
      t: catalogTranslate('en'),
      lang: () => 'en',
      written: () => [],
      placeSchema,
      mediaTypes: () => Promise.resolve({ f1: 'application/pdf' }),
    })
    await vi.waitFor(() => expect(validation.limitPlaces.value).toHaveLength(3))
    expect(validation.limitPlaces.value.map(({ fieldLabel }) => fieldLabel)).toEqual(['Hidden', 'Gallery', 'Cover'])
  })

  it('gives each text of a block once, however many of its fields break the same rule', async () => {
    blocks.definitions.length = 0
    const icon = field('media', { label: 'Icon', options: { accept: 'image' } })
    blocks.definitions.push({
      name: 'hero',
      label: 'Hero',
      fields: { rows: field('repeater', { label: 'Rows', options: { fields: { icon } } }) },
    })
    const values = reactive<Record<string, unknown>>({
      body: [{ id: 'h1', type: 'hero', props: { rows: [{ icon: 'f1' }, { icon: 'f1' }] } }],
    })
    const validation = useEditFormValidation({
      fields: ref({}),
      values,
      blocksField: computed(() => 'body'),
      t: catalogTranslate('en'),
      written: () => [],
      mediaTypes: () => Promise.resolve({ f1: 'application/pdf' }),
    })
    await vi.waitFor(() => expect(validation.limitPlaces.value).toHaveLength(2))
    expect(validation.limitPlaces.value.map(({ fieldLabel }) => fieldLabel)).toEqual(['Blocks', 'Blocks'])
    expect(validation.limitBlocks.value.get('h1')).toHaveLength(1)
  })

  it('lists the stored file of a block field that its field no longer accepts, whether or not the block is shown', async () => {
    blocks.definitions.length = 0
    blocks.definitions.push({
      name: 'hero',
      label: 'Hero',
      fields: { image: field('media', { label: 'Image', options: { accept: 'image' } }) },
    })
    const values = reactive<Record<string, unknown>>({ body: [{ id: 'h1', type: 'hero', props: { image: 'f1' } }] })
    const mediaTypes = () => Promise.resolve({ f1: 'application/pdf' })
    const validation = useEditFormValidation({
      fields: ref({}),
      values,
      blocksField: computed(() => 'body'),
      t: catalogTranslate('en'),
      written: () => ['body'],
      mediaTypes,
    })
    await vi.waitFor(() =>
      expect(validation.limitBlocks.value.get('h1')).toEqual([
        'This field takes only images, but the file is PDF.\nFix: Choose another file.',
      ]),
    )
    expect(validation.limitPlaces.value).toEqual([
      expect.objectContaining({ blockId: 'h1', where: 'Hero (position 1) › Image', kind: 'type', blocking: true }),
    ])
  })

  describe('empty required places inside blocks and rows', () => {
    const rows = field('repeater', { options: { fields: { label: field('text', { required: true }) } } })
    const teaser = { name: 'teaser', fields: { heading: field('text', { required: true }), items: rows } }

    function open(live: boolean, values: Record<string, unknown>) {
      blocks.definitions.splice(0, blocks.definitions.length, teaser)
      const state = reactive<Record<string, unknown>>(values)
      const validation = useEditFormValidation({
        fields: ref({ links: rows, body: field('blocks') }),
        values: state,
        blocksField: computed(() => 'body'),
        t: catalogTranslate('en'),
        lang: () => 'en',
        written: () => ['links', 'body'],
        savesLive: () => live,
      })
      return { state, validation }
    }

    const body = [
      { id: 'a', type: 'teaser', props: { heading: '', items: [{ label: 'x' }, { label: '' }] } },
      { id: 'b', type: 'teaser', hidden: true, props: { heading: '' } },
    ]

    it('leaves the marks of an edited block on the places that are still empty', () => {
      const { state, validation } = open(true, { links: [], body })
      validation.validateBlocksClientSide()
      const marks = validation.blockErrors.value.get('a') ?? []

      state.body = [{ id: 'a', type: 'teaser', props: { heading: 'News', items: [{ label: 'x' }, { label: '' }] } }]

      expect(validation.stillEmpty('a', marks)).toEqual([
        { field: 'items', message: 'This field is required.', path: ['1', 'label'] },
      ])
    })

    it('refuses a save that goes live and marks the block, the prop and the row', () => {
      const { validation } = open(true, { links: [{ label: '' }], body })

      expect(validation.validateAll()).toBe(false)
      expect(validation.errors.links).toBe('')
      expect(validation.rowErrors.links).toEqual({ 0: { fields: { label: 'This field is required.' } } })
      expect(validation.validateBlocksClientSide()).toBe(false)
      expect([...validation.blockErrors.value]).toEqual([
        [
          'a',
          [
            { field: 'heading', message: 'This field is required.' },
            { field: 'items', message: 'This field is required.', path: ['1', 'label'] },
          ],
        ],
      ])
    })

    it('lets a draft save keep them empty', () => {
      const { validation } = open(false, { links: [{ label: '' }], body })

      expect(validation.validateAll()).toBe(true)
      expect(validation.validateBlocksClientSide()).toBe(true)
    })

    it('holds back applying a copy, whatever the next save would do', () => {
      const { validation } = open(false, { links: [], body })

      expect(validation.refuseEmpty()).toBe(false)
      expect([...validation.blockErrors.value.keys()]).toEqual(['a'])
    })
  })
})

describe('useEditFormValidation and a stored address above its bound', () => {
  const long = 'a'.repeat(300)

  it('does not block a write that does not send the address', () => {
    const { values, validation } = setup({ slug: field('slug') })
    values.slug = long

    expect(validation.validateAll()).toBe(true)
  })

  it('refuses a write that sends it', () => {
    const { values, validation } = setup({ slug: field('slug') }, 'en', () => ['slug'])
    values.slug = long

    expect(validation.validateAll()).toBe(false)
  })
})
