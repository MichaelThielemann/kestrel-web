import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { BatchDeleteReport } from '../utils/collection-ops'
import CollectionDeleteDialog from './CollectionDeleteDialog.vue'

function reportOf(overrides: Partial<BatchDeleteReport>): BatchDeleteReport {
  return { count: 1, referencedCount: 0, referenced: [], references: [], checked: true, verifiable: true, ...overrides }
}

describe('CollectionDeleteDialog', () => {
  it('warns about unverified references only when the collection has a referrers route', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ checked: false, verifiable: true }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(en['list.deleteRefsUnverified'])
  })

  it('skips the reference check for a collection without a referrers route', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ checked: false, verifiable: false }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).not.toContain(en['list.deleteRefsUnverified'])
  })

  it('reports unverified references when the referrers route fails', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ checked: false, verifiable: true }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(en['list.deleteRefsUnverified'])
  })

  it('shows no warning once the references were checked', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ checked: true, verifiable: true }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).not.toContain(en['list.deleteRefsUnverified'])
  })

  it('keeps the translation-only delete option when the whole record cannot be deleted', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        report: reportOf({}),
        translation: { locale: 'en', others: ['de'], defaultLocale: 'en' },
        canDeleteAll: false,
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(en['list.deleteTranslationOnly'].replace('{locale}', 'EN'))
    expect(document.body.textContent).not.toContain(en['list.deleteAllLocales'].replace('{locales}', 'EN, DE'))
  })

  it('still offers deleting all locales when the whole record can be deleted', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        report: reportOf({}),
        translation: { locale: 'en', others: ['de'], defaultLocale: 'en' },
        canDeleteAll: true,
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(en['list.deleteTranslationOnly'].replace('{locale}', 'EN'))
    expect(document.body.textContent).toContain(en['list.deleteAllLocales'].replace('{locales}', 'EN, DE'))
  })

  it('shows the sign-in notice instead of the unverified warning and blocks deleting while the session is expired', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ checked: false, verifiable: true, sessionExpired: true }), error: 'Delete failed' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(en['error.sessionExpired'])
    expect(document.body.textContent).not.toContain(en['list.deleteRefsUnverified'])
    expect(document.body.textContent).not.toContain('Delete failed')
    const link = document.body.querySelector<HTMLAnchorElement>('.session-notice a')
    expect(link?.getAttribute('href')).toBe('/admin/login')
    expect(link?.getAttribute('target')).toBe('_blank')
    expect(link?.getAttribute('rel')).toBe('noopener')
    const deleteButton = [...document.body.querySelectorAll('button')].find((button) => button.textContent?.trim() === en['common.delete'])
    expect(deleteButton?.disabled).toBe(true)
  })

  it('asks for a new check at most once in a short while when the window is focused again while the session is expired, and not otherwise', async () => {
    const expired = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({}), sessionExpired: true },
      attachTo: document.body,
    })
    window.dispatchEvent(new Event('focus'))
    window.dispatchEvent(new Event('focus'))
    expect(expired.emitted('recheck')).toHaveLength(1)
    expired.unmount()

    const signedIn = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({}) },
      attachTo: document.body,
    })
    onTestFinished(() => signedIn.unmount())
    window.dispatchEvent(new Event('focus'))
    expect(signedIn.emitted('recheck')).toBeUndefined()
  })

  it('shows the pages that use the records as link chips, with the rest counted, and no bare list', async () => {
    const references = Array.from({ length: 7 }, (_, i) => ({ type: 'pages', id: `p${i}`, field: 'hero' }))
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ count: 2, referencedCount: 2, references }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const warn = document.body.querySelector('.collection-delete__warn')
    expect(warn?.classList.contains('ui-alert--warning')).toBe(true)
    const chips = Array.from(warn?.querySelectorAll('a.ui-reference-list__chip') ?? [])
    expect(chips).toHaveLength(5)
    expect(chips[0]?.getAttribute('href')).toBe('/admin/pages/p0')
    expect(warn?.querySelector('.ui-reference-list__more')?.textContent).toBe(en['refs.referencedByMore'].replace('{n}', '2'))
    expect(warn?.querySelectorAll('ul')).toHaveLength(1)
    const deleteButton = [...document.body.querySelectorAll('button')].find((button) => button.textContent?.trim() === en['common.delete'])
    expect(deleteButton?.disabled).toBe(false)
  })

  it('shows a warning with the pages instead of the error when the server refused after the check', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({}), error: 'Delete failed (HTTP 409)', conflict: [{ type: 'pages', id: 'p1', field: 'body' }] },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const warning = document.body.querySelector('.ui-alert--warning.collection-delete__warn')
    expect(warning?.textContent).toContain(en['refs.conflictAfterPrecheck'])
    expect(warning?.querySelector('a')?.getAttribute('href')).toBe('/admin/pages/p1')
    expect(document.body.querySelector('.ui-alert--error')).toBeNull()
    expect(document.body.textContent).not.toContain('HTTP 409')
  })
})
