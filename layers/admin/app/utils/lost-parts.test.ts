import { describe, expect, it } from 'vitest'
import { namedLoss } from './lost-parts'
import { strayNamed, straysIn, type StraySchema } from './stray-values'
import type { DeletedParts } from './undeclared-consent'

const schema: StraySchema = {
  fields: { body: { type: 'json', required: false, unique: false } },
  blocks: [{ name: 'card', fields: {}, slots: ['main'] }],
  fieldTypes: {},
}
const stored = {
  body: [
    {
      id: 'a',
      type: 'card',
      props: { subtitle: 'Late', '1': 'one' },
      slots: { main: [{ id: 'b', type: 'banner', props: {} }] },
    },
  ],
}
const known = straysIn(stored, ['body'], 'body', schema)
const lossOf = (parts: Omit<DeletedParts, 'unhidden'>, found = known) => {
  const { named, ...rest } = namedLoss({ unhidden: 0, ...parts }, found, (place) =>
    strayNamed(stored, place, 'body', schema),
  )
  return { named: named.map(({ pointer, kind, name, value }) => [pointer, kind, name, value]), ...rest }
}
const subtitle = { path: '/body/0/props/subtitle', kind: 'member', name: 'subtitle' } as const
const banner = { path: '/body/0/slots/main/0', kind: 'type', name: 'banner' } as const

describe('what can be said of the parts the server counted', () => {
  it('are the known ones, and of more only those the server names', () => {
    expect(known).toHaveLength(3)
    expect(lossOf({ total: 3 }).named).toHaveLength(3)
    expect(lossOf({ total: 1, places: [subtitle] })).toEqual({
      named: [['/body/0/props/subtitle', 'field', 'subtitle', 'Late']],
      more: 0,
      unread: [],
    })
  })

  it('reads a part only the server names from the stored content', () => {
    expect(
      lossOf(
        {
          total: 4,
          places: [
            subtitle,
            banner,
            { path: '/body/0/props/1', kind: 'member', name: '1' },
            { path: '/body/5', kind: 'type', name: 'teaser' },
          ],
        },
        [],
      ),
    ).toEqual({
      named: [
        ['/body/0/props/subtitle', 'field', 'subtitle', 'Late'],
        ['/body/0/slots/main/0', 'type', 'banner', stored.body[0]?.slots.main[0]],
        ['/body/0/props/1', 'field', '1', 'one'],
        ['/body/5', 'type', 'teaser', undefined],
      ],
      more: 0,
      unread: [],
    })
  })

  it('names no more than the server counted, and counts the ones nobody names', () => {
    const moved = { path: '/body/7/props/subtitle', kind: 'member', name: 'subtitle' } as const
    expect(lossOf({ total: 3, places: [moved] }).named).toHaveLength(3)
    expect(lossOf({ total: 30, places: [subtitle, moved] })).toMatchObject({
      named: [
        expect.anything(),
        expect.anything(),
        expect.anything(),
        ['/body/7/props/subtitle', 'field', 'subtitle', undefined],
      ],
      more: 26,
    })
  })

  it('keeps a field that is too large apart from the parts without a field', () => {
    const large = { path: '/body', kind: 'value', name: 'body' } as const
    expect(lossOf({ total: 1, places: [large] }, [])).toEqual({ named: [], more: 0, unread: ['/body'] })
    expect(lossOf({ total: 1, places: [large] })).toMatchObject({
      named: known.map(({ pointer }) => expect.arrayContaining([pointer]) as unknown),
      more: 0,
      unread: ['/body'],
    })
  })
})
