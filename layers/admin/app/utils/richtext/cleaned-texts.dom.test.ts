import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { cleanedPlaces, cleanedTextsReader, type CleanedText } from './cleaned-texts'
import { NO_LOSS } from './gone-content'

const field = (type: string, rest: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  localized: false,
  ...rest,
})
const card: SerializedBlock = { name: 'card', label: 'Card', fields: { text: field('richtext'), title: field('text') } }
const fields = {
  intro: field('richtext'),
  rows: field('repeater', { options: { fields: { text: field('richtext') } } }),
  body: field('json'),
}
const SCRIPTED = '<p>Quay</p><script>open()</script>'
const read = (values: Record<string, unknown>, reader = cleanedTextsReader()) =>
  reader({ fields, values, blocksField: 'body', blocks: [card] })

describe('cleanedTextsReader', () => {
  it('finds the texts of the entry, of its rows and of its blocks, those of the entry first', () => {
    const body = [
      { id: 'a', type: 'card', props: { text: '<p>Fine</p>', title: SCRIPTED } },
      { id: 'b', type: 'card', props: { text: SCRIPTED } },
    ]
    expect(
      read({ body, rows: [{ text: '<p>Fine</p>' }, { text: SCRIPTED }], intro: SCRIPTED }).map(({ pointer, block }) => [
        pointer,
        block,
      ]),
    ).toEqual([
      ['/intro', null],
      ['/rows/1/text', null],
      ['/body/1/props/text', 'b'],
    ])
  })

  it('names nothing for texts the server stores as they are, and for a form without content', () => {
    expect(read({ intro: '<p><strong>Quay</strong></p>', body: [], rows: [] })).toEqual([])
    expect(read({})).toEqual([])
  })

  it('says whether the words stay', () => {
    expect(read({ intro: SCRIPTED })[0]).toMatchObject({ keepsWords: true, loss: { cleaned: [{ kind: 'script' }] } })
    expect(read({ intro: '<p>Quay</p><iframe src="https://video.example/7"></iframe>' })[0]).toMatchObject({
      keepsWords: false,
    })
  })

  it('answers the same for a text it has read before, wherever it stands then', () => {
    const reader = cleanedTextsReader()
    const [first] = read({ intro: SCRIPTED }, reader)
    const [second] = read({ rows: [{ text: SCRIPTED }] }, reader)
    expect(second).toEqual({ ...first, pointer: '/rows/0/text' })
  })
})

describe('cleanedPlaces', () => {
  const text = (pointer: string, more: Partial<CleanedText>): CleanedText => ({
    pointer,
    block: null,
    text: '',
    loss: NO_LOSS,
    keepsWords: true,
    ...more,
  })

  it('needs no `Map.groupBy`, which Safari has from 17.4 on', () => {
    vi.spyOn(Map, 'groupBy').mockImplementation(() => {
      throw new TypeError('Map.groupBy is not a function')
    })
    onTestFinished(() => {
      vi.restoreAllMocks()
    })
    expect(cleanedPlaces([text('/intro', {}), text('/intro', {})])).toHaveLength(1)
  })

  it('names a field that holds several texts once, with everything they lose', () => {
    const script = { ...NO_LOSS, cleaned: [{ kind: 'script' as const }] }
    expect(
      cleanedPlaces([
        text('/quotes', { loss: script }),
        text('/intro', { loss: { ...NO_LOSS, anchors: 1 } }),
        text('/quotes', {
          loss: { ...script, anchors: 2, alignment: true, formats: ['richtext.bold'] },
          keepsWords: false,
        }),
      ]),
    ).toEqual([
      {
        pointer: '/quotes',
        loss: {
          ...NO_LOSS,
          cleaned: [{ kind: 'script' }, { kind: 'script' }],
          anchors: 2,
          alignment: true,
          formats: ['richtext.bold'],
        },
        keepsWords: false,
      },
      { pointer: '/intro', loss: { ...NO_LOSS, anchors: 1 }, keepsWords: true },
    ])
  })
})
