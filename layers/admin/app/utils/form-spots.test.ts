import { describe, expect, it, vi } from 'vitest'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { formSpots } from './form-spots'

vi.mock('#kestrel/field-types', () => ({ default: {} }))
vi.mock('#kestrel/consumer-admin-i18n', () => ({ default: {} }))

const field = (type: string, extra: Record<string, unknown> = {}) =>
  boundaryCast<SerializedField>({ type, required: false, unique: false, ...extra }, 'json')
const rows = field('repeater', {
  options: {
    fields: {
      title: field('text'),
      more: field('repeater', { options: { fields: { n: field('number') } } }),
      hint: field('text', { condition: { field: 'title', is: 'a' } }),
    },
  },
})
const block = boundaryCast<SerializedBlock>(
  {
    name: 'box',
    fields: {
      rows,
      tone: field('text', { default: 'calm' }),
      extra: field('text', { condition: { field: 'tone', is: 'calm' } }),
    },
    slots: ['main'],
  },
  'json',
)

const found = (form: Parameters<typeof formSpots>[0]) =>
  [...formSpots(form)].map(({ pointer, carrier, blockId, way, value }) => ({
    pointer,
    carrier,
    blockId,
    way: way.join(' '),
    value,
  }))

describe('formSpots', () => {
  it('gives the fields of the document and of its rows at every depth, also those a condition hides, as the server judges them', () => {
    const values = {
      'a/b': 1,
      rows: [{ title: 'a', hint: 'x', more: [{ n: 2 }] }, { title: 'b', hint: 'y' }, 'no row'],
    }
    expect(found({ fields: { 'a/b': field('number'), rows }, values, blocksField: '', blocks: [] })).toEqual([
      { pointer: '/a~1b', carrier: 'a/b', blockId: undefined, way: 'a/b', value: 1 },
      { pointer: '/rows', carrier: 'rows', blockId: undefined, way: 'rows', value: values.rows },
      { pointer: '/rows/0/title', carrier: 'rows', blockId: undefined, way: 'rows 0 title', value: 'a' },
      { pointer: '/rows/0/more', carrier: 'rows', blockId: undefined, way: 'rows 0 more', value: [{ n: 2 }] },
      { pointer: '/rows/0/more/0/n', carrier: 'rows', blockId: undefined, way: 'rows 0 more 0 n', value: 2 },
      { pointer: '/rows/0/hint', carrier: 'rows', blockId: undefined, way: 'rows 0 hint', value: 'x' },
      { pointer: '/rows/1/title', carrier: 'rows', blockId: undefined, way: 'rows 1 title', value: 'b' },
      { pointer: '/rows/1/more', carrier: 'rows', blockId: undefined, way: 'rows 1 more', value: undefined },
      { pointer: '/rows/1/hint', carrier: 'rows', blockId: undefined, way: 'rows 1 hint', value: 'y' },
    ])
  })

  it('gives the props of blocks in slots, with the field the blocks are written in', () => {
    const body = [
      {
        id: 'b1',
        type: 'box',
        props: { tone: 'loud' },
        slots: { main: [{ id: 'b2', type: 'box', props: { rows: [{ title: 'c' }] } }] },
      },
    ]
    const spots = found({ fields: { body: field('json') }, values: { body }, blocksField: 'body', blocks: [block] })
    expect(spots.map(({ pointer, blockId }) => `${blockId} ${pointer}`)).toEqual([
      'b1 /body/0/props/rows',
      'b1 /body/0/props/tone',
      'b1 /body/0/props/extra',
      'b2 /body/0/slots/main/0/props/rows',
      'b2 /body/0/slots/main/0/props/rows/0/title',
      'b2 /body/0/slots/main/0/props/rows/0/more',
      'b2 /body/0/slots/main/0/props/rows/0/hint',
      'b2 /body/0/slots/main/0/props/tone',
      'b2 /body/0/slots/main/0/props/extra',
    ])
    expect(new Set(spots.map(({ carrier }) => carrier))).toEqual(new Set(['body']))
    expect(spots[4]?.way).toBe('rows 0 title')
  })
})
