import { describe, expect, it } from 'vitest'
import { isParentCode, pathReasonText } from './path-reasons'
import { answeredPreview } from '../actions/__fixtures__/error-answers'

const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)

describe('pathReasonText', () => {
  it('names a path that starts with a language code', () => {
    expect(pathReasonText(t, { path: '/en', reasonDetail: { code: 'locale', segment: 'en' } })).toBe(
      t('field.slug.reason.locale', { slug: 'en' }),
    )
  })

  it('names a path under a path the system uses', () => {
    expect(pathReasonText(t, { path: '/admin/team', reasonDetail: { code: 'reserved', reservedPath: '/admin' } })).toBe(
      t('field.slug.reason.reserved', { path: '/admin/team', reserved: '/admin' }),
    )
  })

  it('names a path another document holds', () => {
    expect(pathReasonText(t, { path: '/plan', reasonDetail: { code: 'taken' } })).toBe('field.slug.reason.taken')
  })

  it('names a page above without a slug in the language, never by a title', () => {
    expect(pathReasonText(t, { path: '', reasonDetail: { code: 'parentWithoutSlug' } })).toBe(
      'field.slug.reason.parentWithoutSlug',
    )
  })

  it('names a page above that is not stored', () => {
    expect(pathReasonText(t, { path: '', reasonDetail: { code: 'parentMissing' } })).toBe(
      'field.slug.reason.parentMissing',
    )
  })

  it('words each reason a booted kestrel gives in its preview, from the answer as it is', () => {
    expect(pathReasonText(t, answeredPreview('previewLocale'))).toBe(t('field.slug.reason.locale', { slug: 'en' }))
    expect(pathReasonText(t, answeredPreview('previewReserved'))).toBe(
      t('field.slug.reason.reserved', { path: '/admin', reserved: '/admin' }),
    )
    expect(pathReasonText(t, answeredPreview('previewParentWithoutSlug'))).toBe('field.slug.reason.parentWithoutSlug')
    expect(pathReasonText(t, answeredPreview('previewParentMissing'))).toBe('field.slug.reason.parentMissing')
    expect(pathReasonText(t, answeredPreview('previewTaken'))).toBe('field.slug.reason.taken')
    expect(pathReasonText(t, answeredPreview('previewTakenHidden'))).toBe('field.slug.reason.taken')
  })

  it('reads whatever the reason text says as the code says', () => {
    const preview = { path: '', reason: 'a page above has no slug in this locale', reasonDetail: { code: 'taken' } }
    expect(pathReasonText(t, preview)).toBe('field.slug.reason.taken')
  })

  it('answers a general sentence for a code it does not know or a code without the value its sentence needs', () => {
    expect(pathReasonText(t, { path: '/x', reasonDetail: { code: 'somethingNew' } })).toBe('field.slug.reason.unknown')
    expect(pathReasonText(t, { path: '/en', reasonDetail: { code: 'locale' } })).toBe('field.slug.reason.unknown')
    expect(pathReasonText(t, { path: '/x', reasonDetail: { code: 'reserved' } })).toBe('field.slug.reason.unknown')
    expect(pathReasonText(t, { path: '', reasonDetail: { code: 'reserved', reservedPath: '/admin' } })).toBe(
      'field.slug.reason.unknown',
    )
  })

  it('answers a general sentence for a preview without a code', () => {
    expect(pathReasonText(t, { path: '/x', reasonDetail: null })).toBe('field.slug.reason.unknown')
    expect(pathReasonText(t, { path: '/x' })).toBe('field.slug.reason.unknown')
    expect(pathReasonText(t, null)).toBe('field.slug.reason.unknown')
  })
})

describe('isParentCode', () => {
  it('tells the codes that blame a page above from the others', () => {
    expect(isParentCode('parentWithoutSlug')).toBe(true)
    expect(isParentCode('parentMissing')).toBe(true)
    expect(isParentCode('taken')).toBe(false)
    expect(isParentCode(undefined)).toBe(false)
  })
})
