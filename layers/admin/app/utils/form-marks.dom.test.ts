import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import type { BlockErrors } from '../composables/useEditFormValidation'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { formMarks, type MarkedDocument } from './form-marks'

const t = catalogTranslate('en')
const field = (type: string, label: string, extra: Record<string, unknown> = {}) =>
  boundaryCast<SerializedField>({ type, label, required: false, unique: false, ...extra }, 'json')
const rows = field('repeater', 'Rows', { options: { fields: { url: field('text', 'Address') } } })

const form = (over: Partial<MarkedDocument> = {}): MarkedDocument => ({
  errors: {},
  rowErrors: {},
  blockErrors: new Map(),
  held: [],
  heldCause: () => undefined,
  values: {
    layout: 'plain',
    links: [{}, {}],
    photo: 'm1',
    body: [
      { id: 'a', type: 'hero', props: { rows: [{}] } },
      { id: 'b', type: 'hero', props: {} },
    ],
  },
  blocksField: 'body',
  schema: {
    fields: {
      body: field('blocks', 'Body'),
      title: field('text', 'Title'),
      links: field('repeater', 'Links', { options: { fields: { label: field('text', 'Label') } } }),
      layout: field('text', 'Layout'),
      photo: field('media', 'Photo', { condition: { field: 'layout', is: 'wide' } }),
    },
    blocks: [
      boundaryCast<SerializedBlock>(
        { name: 'hero', label: 'Hero', fields: { heading: field('text', 'Heading'), rows } },
        'json',
      ),
    ],
    order: ['links', 'title', 'layout', 'photo'],
  },
  ...over,
})
const listed = (over: Partial<MarkedDocument>) =>
  formMarks(form(over), 'en', t).map(({ label, pointer, cause }) => [label, pointer, cause])

describe('formMarks', () => {
  it('lists fields, rows and blocks in the order of the form, whatever was marked first', () => {
    const blockErrors: BlockErrors = new Map([['b', [{ field: 'heading', message: 'Too long.' }]]])
    expect(
      listed({
        errors: { title: 'Required.', slug: '' },
        rowErrors: { links: { 1: { fields: { label: 'Too long.' } } } },
        blockErrors,
      }),
    ).toEqual([
      ['Links › Row 2 › Label', '/links/1/label', 'Too long.'],
      ['Title', '/title', 'Required.'],
      ['Hero (position 2) › Heading', '/body/1/props/heading', 'Too long.'],
    ])
  })

  it('leads to the row of a list in a block, to the block for its alias and for a problem without a field', () => {
    const blockErrors: BlockErrors = new Map([
      [
        'a',
        [
          { field: 'rows', path: ['0', 'url'], message: 'Not an address.' },
          { field: 'alias', alias: true, message: 'Taken.' },
        ],
      ],
      ['b', [{ message: 'Not allowed here.' }, { field: 'heading', path: ['to'], message: 'Required.' }]],
    ])
    expect(listed({ blockErrors })).toEqual([
      ['Hero (position 1)', '/body/0', 'Taken.'],
      ['Hero (position 1) › Rows › Row 1 › Address', '/body/0/props/rows/0/url', 'Not an address.'],
      ['Hero (position 2)', '/body/1', 'Not allowed here.'],
      ['Hero (position 2) › Heading', '/body/1/props/heading', 'Required.'],
    ])
  })

  it('names the held input in place of what else is wrong there, also where nothing else is', () => {
    const blockErrors: BlockErrors = new Map([
      [
        'b',
        [
          { field: 'heading', message: 'Required.' },
          { field: 'heading', message: 'Too long.' },
        ],
      ],
    ])
    expect(
      listed({
        errors: { title: 'Required.' },
        blockErrors,
        held: [
          { pointer: '/title', cause: 'Unreadable.' },
          { pointer: '/layout', cause: 'Unreadable.' },
          { pointer: '/links/0/label', cause: 'Unreadable.' },
        ],
        heldCause: (id, name) => (id === 'b' && name === 'heading' ? 'Unreadable.' : undefined),
      }),
    ).toEqual([
      ['Links › Row 1 › Label', '/links/0/label', 'Unreadable.'],
      ['Title', '/title', 'Unreadable.'],
      ['Layout', '/layout', 'Unreadable.'],
      ['Hero (position 2) › Heading', '/body/1/props/heading', 'Unreadable.'],
    ])
  })

  it('names the list of blocks as the editor does', () => {
    expect(listed({ errors: { body: 'Add a block.' } })).toEqual([
      [t('editor.conflictBlocks'), '/body', 'Add a block.'],
    ])
  })

  it('says of a file a condition hides which field hides it and leads there, keeping its own place', () => {
    expect(formMarks(form({ errors: { photo: 'Gone.' } }), 'en', t)).toEqual([
      {
        label: 'Photo (hidden, depends on Layout)',
        pointer: '/layout',
        place: '/photo',
        cause: 'Gone.',
        hiddenBy: ['Layout'],
      },
    ])
    expect(formMarks(form({ errors: { photo: 'Gone.' }, values: { layout: 'wide', photo: 'm1' } }), 'en', t)).toEqual([
      { label: 'Photo', pointer: '/photo', cause: 'Gone.' },
    ])
  })

  it('leads to the field that decides about any other hidden field as well, in the document, in a row and in a block', () => {
    const wide = { condition: { field: 'layout', is: 'wide' } }
    const cells = { layout: field('text', 'Layout'), note: field('text', 'Note', wide) }
    const schema = {
      fields: {
        ...cells,
        links: field('repeater', 'Links', { options: { fields: cells } }),
        body: field('blocks', 'Body'),
      },
      blocks: [boundaryCast<SerializedBlock>({ name: 'hero', label: 'Hero', fields: cells }, 'json')],
    }
    const marked = formMarks(
      form({
        schema,
        values: { layout: 'plain', links: [{ note: 'x' }], body: [{ id: 'a', type: 'hero', props: {} }] },
        errors: { note: 'Too long.' },
        rowErrors: { links: { 0: { fields: { note: 'Too long.' } } } },
        blockErrors: new Map([['a', [{ field: 'note', message: 'Too long.' }]]]),
      }),
      'en',
      t,
    )
    const hidden = { cause: 'Too long.', hiddenBy: ['Layout'] }
    expect(marked).toEqual([
      { label: 'Note (hidden, depends on Layout)', pointer: '/layout', place: '/note', ...hidden },
      {
        label: 'Links › Row 1 › Note (hidden, depends on Layout)',
        pointer: '/links/0/layout',
        place: '/links/0/note',
        ...hidden,
      },
      {
        label: 'Hero (position 1) › Note (hidden, depends on Layout)',
        pointer: '/body/0/props/layout',
        place: '/body/0/props/note',
        ...hidden,
      },
    ])
  })
})
