import { describe, expect, it } from 'vitest'
import { pathReasonText } from './path-reasons'
import { answeredPreview } from '../actions/__fixtures__/error-answers'

const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)

describe('pathReasonText', () => {
  it('names a path that starts with a language code', () => {
    expect(pathReasonText(t, '"en" is a locale code and cannot start a path')).toBe(t('field.slug.reason.locale', { slug: 'en' }))
  })

  it('names a path under a path the system uses', () => {
    expect(pathReasonText(t, 'the path /admin/team lies under the reserved path /admin')).toBe(t('field.slug.reason.reserved', { path: '/admin/team', reserved: '/admin' }))
  })

  it('names a parent page without a slug in the language', () => {
    expect(pathReasonText(t, 'a page above has no slug in this locale')).toBe('field.slug.reason.parentWithoutSlug')
  })

  it('names a path another document holds, with or without the holder in the reason', () => {
    expect(pathReasonText(t, 'taken')).toBe('field.slug.reason.taken')
    expect(pathReasonText(t, 'taken by pages "Our team"')).toBe('field.slug.reason.taken')
  })

  it('names an invalid path without repeating the server text', () => {
    expect(pathReasonText(t, 'the slug "a b" is not a valid path segment')).toBe('field.slug.reason.invalid')
  })

  it('words each reason a booted kestrel gives in its preview, from the answer as it is', () => {
    const text = (name: Parameters<typeof answeredPreview>[0]) => {
      const preview = answeredPreview(name)
      return pathReasonText(t, preview.reason ?? '', preview)
    }
    expect(text('previewLocale')).toBe(t('field.slug.reason.locale', { slug: 'en' }))
    expect(text('previewReserved')).toBe(t('field.slug.reason.reserved', { path: '/admin', reserved: '/admin' }))
    expect(text('previewParentWithoutSlug')).toBe('field.slug.reason.parentWithoutSlug')
    expect(text('previewTaken')).toBe('field.slug.reason.taken')
    expect(text('previewTakenHidden')).toBe('field.slug.reason.taken')
  })

  it('words the reason from the code of the preview, whatever its text says', () => {
    const preview = (path: string, reasonDetail: { code: string, segment?: string, reservedPath?: string }) => ({ path, reasonDetail })
    expect(pathReasonText(t, 'refused', preview('/en', { code: 'locale', segment: 'en' }))).toBe(t('field.slug.reason.locale', { slug: 'en' }))
    expect(pathReasonText(t, 'refused', preview('/admin/team', { code: 'reserved', reservedPath: '/admin' }))).toBe(t('field.slug.reason.reserved', { path: '/admin/team', reserved: '/admin' }))
    expect(pathReasonText(t, 'refused', preview('', { code: 'parentWithoutSlug' }))).toBe('field.slug.reason.parentWithoutSlug')
    expect(pathReasonText(t, 'refused', preview('/plan', { code: 'taken' }))).toBe('field.slug.reason.taken')
  })

  it('falls back to the text for a code it does not know or a code without the value its sentence needs', () => {
    expect(pathReasonText(t, '"en" is a locale code and cannot start a path', { path: '/en', reasonDetail: { code: 'locale' } })).toBe(t('field.slug.reason.locale', { slug: 'en' }))
    expect(pathReasonText(t, 'refused', { path: '/x', reasonDetail: { code: 'somethingNew' } })).toBe('field.slug.reason.invalid')
    expect(pathReasonText(t, 'taken', { path: '/x', reasonDetail: null })).toBe('field.slug.reason.taken')
  })
})
