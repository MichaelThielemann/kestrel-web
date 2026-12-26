import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { mediaTypeText, typeFixApart } from './media-type-text'

const t = catalogTranslate('en')
const refused = mediaTypeText(t, ['image/*'], 'application/pdf')

describe('the refusal of a file of another type', () => {
  it('names the types the field takes, the type of the file and the way out, or only the first two in a wording of its own', () => {
    expect(refused).toBe('This field takes only images, but the file is PDF. Choose another file.')
    expect(mediaTypeText(t, ['image/*'], 'application/pdf', 'revisions.restoreMediaType')).not.toContain('Choose another file.')
  })

  it('gives the way out once beside the causes, unless another problem is among them', () => {
    const cause = 'This field takes only images, but the file is PDF.'
    expect(typeFixApart(t, [{ pointer: '/a', cause: refused }, { pointer: '/b', cause: refused }])).toEqual({ problems: [{ pointer: '/a', cause }, { pointer: '/b', cause }], fix: 'Choose another file.' })
    expect(typeFixApart(t, [{ cause: refused }, { cause: 'Too long.' }])).toEqual({ problems: [{ cause }, { cause: 'Too long.' }] })
    expect(typeFixApart(t, [{ path: '/a', cause: refused }, { path: '/b' }])).toEqual({ problems: [{ path: '/a', cause }, { path: '/b' }] })
    expect(typeFixApart(t, [])).toEqual({ problems: [] })
  })

  it('takes the way out off each of two refusals joined in one cause', () => {
    const zip = mediaTypeText(t, ['image/*'], 'application/zip')
    const { problems, fix } = typeFixApart(t, [{ cause: `${refused} ${zip}` }])
    expect(problems).toEqual([{ cause: 'This field takes only images, but the file is PDF. This field takes only images, but the file is ZIP.' }])
    expect(fix).toBe('Choose another file.')
  })
})
