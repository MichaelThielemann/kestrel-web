import { describe, expect, it, vi } from 'vitest'
import { fieldOfText } from './text-source'

describe('fieldOfText', () => {
  it('reads the texts of a block once, however many of its texts are refused', async () => {
    const props = {
      intro: '<p>short</p>',
      body: '<b>deep</b>',
      rows: Array.from({ length: 40 }, () => ({ text: '<p>row</p>' })),
    }
    const block = { place: { type: 'prose', position: '1' }, props }
    const isRefused = vi.fn((html: string) => Promise.resolve(html.includes('deep')))

    const fields = await Promise.all(
      Array.from({ length: 40 }, (_, i) => fieldOfText(`<i>${i}</i><b>deep</b>`, { block }, isRefused)),
    )

    expect(new Set(fields)).toEqual(new Set(['/body']))
    expect(isRefused).toHaveBeenCalledTimes(2)
  })

  it('reads the texts of another block with the same text on their own', async () => {
    const isRefused = (html: string) => Promise.resolve(html.includes('deep'))
    const blockOf = (props: Record<string, unknown>) => ({ block: { place: { type: 'prose', position: '1' }, props } })

    expect(await fieldOfText('x', blockOf({ body: '<b>deep</b>' }), isRefused)).toBe('/body')
    expect(await fieldOfText('x', blockOf({ lead: '<b>deep</b>' }), isRefused)).toBe('/lead')
    expect(
      await fieldOfText('x', { block: { place: { type: 'prose', position: '1' }, props: undefined } }, isRefused),
    ).toBeUndefined()
  })
})
