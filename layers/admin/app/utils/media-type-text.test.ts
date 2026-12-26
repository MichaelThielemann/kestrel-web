import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { fixApart, mediaTypeText } from './media-type-text'
import { validationText } from './validation-text'

const t = catalogTranslate('en')
const refused = mediaTypeText(t, ['image/*'], 'application/pdf')

describe('the refusal of a file of another type', () => {
  it('names the types the field takes, the type of the file and the way out, or only the first two in a wording of its own', () => {
    expect(refused).toBe('This field takes only images, but the file is PDF. Choose another file.')
    expect(mediaTypeText(t, ['image/*'], 'application/pdf', 'revisions.restoreMediaType')).not.toContain('Choose another file.')
  })

  it('gives the way out once beside the causes, unless another problem is among them', () => {
    const cause = 'This field takes only images, but the file is PDF.'
    expect(fixApart(t, [{ pointer: '/a', cause: refused }, { pointer: '/b', cause: refused }])).toEqual({ problems: [{ pointer: '/a', cause }, { pointer: '/b', cause }], fix: 'Choose another file.' })
    expect(fixApart(t, [{ cause: refused }, { cause: 'Too long.' }])).toEqual({ problems: [{ cause }, { cause: 'Too long.' }] })
    expect(fixApart(t, [{ path: '/a', cause: refused }, { path: '/b' }])).toEqual({ problems: [{ path: '/a', cause }, { path: '/b' }] })
    expect(fixApart(t, [])).toEqual({ problems: [] })
  })

  it('does the same for a refused link address, and names no common way out for two different ones', () => {
    const address = validationText(t, 'en', { key: 'validation.linkAddress' })
    const [cause, fix] = [t('validation.linkAddress'), t('validation.linkAddress.fix')]
    expect(fixApart(t, [{ pointer: '/a', cause: address }, { pointer: '/b', cause: address }])).toEqual({ problems: [{ pointer: '/a', cause }, { pointer: '/b', cause }], fix })
    expect(fixApart(t, [{ cause: address }, { cause: refused }])).toEqual({ problems: [{ cause }, { cause: 'This field takes only images, but the file is PDF.' }] })
  })

  it('takes the way out off each of two refusals joined in one cause', () => {
    const zip = mediaTypeText(t, ['image/*'], 'application/zip')
    const { problems, fix } = fixApart(t, [{ cause: `${refused} ${zip}` }])
    expect(problems).toEqual([{ cause: 'This field takes only images, but the file is PDF. This field takes only images, but the file is ZIP.' }])
    expect(fix).toBe('Choose another file.')
  })
})
