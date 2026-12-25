import { describe, expect, it } from 'vitest'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { rowReferences } from './row-references'

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({ type, required: false, unique: false, ...extra })
const office = field('relation', { relation: { collection: 'offices', many: false } })
const steps = field('repeater', { options: { fields: { icon: field('media'), offices: field('relation', { relation: { collection: 'offices', many: true } }) } } })
const panels = field('repeater', { options: { fields: { heading: field('text'), files: field('media', { options: { multiple: true } }), office, steps } } })

describe('rowReferences', () => {
  it('names the files and entries in the rows of a repeater, at any depth, with the place of each', () => {
    const values = { panels: [{ heading: 'Low tide', files: ['f1', 'f2'] }, { office: 'o1', steps: [{}, { icon: 'f3', offices: ['o2'] }] }] }
    expect(rowReferences({ panels }, values)).toEqual([
      { pointer: '/panels/0/files', target: 'media', id: 'f1' },
      { pointer: '/panels/0/files', target: 'media', id: 'f2' },
      { pointer: '/panels/1/office', target: 'offices', id: 'o1' },
      { pointer: '/panels/1/steps/1/icon', target: 'media', id: 'f3' },
      { pointer: '/panels/1/steps/1/offices', target: 'offices', id: 'o2' },
    ])
  })

  it('leaves out empty values, fields outside a row and fields their condition hides', () => {
    const shown = field('repeater', { options: { fields: { kind: field('text'), office: { ...office, condition: { field: 'kind', is: 'inside' } } } } })
    const values = { office: 'o1', panels: [{ files: [], office: '' }, null, 'text'], shown: [{ kind: 'outside', office: 'o2' }, { kind: 'inside', office: 'o3' }], hidden: [{ office: 'o4' }] }
    expect(rowReferences({ office, panels, shown, hidden: { ...panels, condition: { field: 'kind', is: 'x' } } }, values)).toEqual([{ pointer: '/shown/1/office', target: 'offices', id: 'o3' }])
  })
})
