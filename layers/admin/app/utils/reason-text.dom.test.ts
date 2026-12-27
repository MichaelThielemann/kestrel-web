import { afterEach, describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { interpolate } from '../i18n/translate'
import { apiErrorDisplay } from './api-failure'
import { holdSystemManager, readerFailure, reasonText, wordedFailure } from './reason-text'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { plainText } from './display-text'

const t = (key: string, params?: Record<string, unknown>) =>
  interpolate(new Map(Object.entries(en)).get(key) ?? key, params)

const storage = { step: 'content.update', details: { reason: 'storage-io-failed' } }

afterEach(() => holdSystemManager(false))

describe('reasonText', () => {
  it('words the refusals over account rights, the second factor too, and names the roles that cannot be given', () => {
    const beyond = {
      message: en['reason.authn.account-beyond-rights'],
      fix: en['reason.authn.account-beyond-rights.fix'],
    }
    for (const step of ['authn.updateUser', 'authn.setPassword', 'mfa.reset', 'mfa.forget']) {
      expect(reasonText(t, { step, details: { reason: 'account-beyond-rights' } }), step).toEqual(beyond)
    }
    expect(
      reasonText(t, { step: 'authn.createUser', details: { reason: 'role-beyond-rights', roles: ['admin', 'chef'] } })
        ?.message,
    ).toBe(en['reason.authn.role-beyond-rights.counted_other'].replace('{roles}', 'admin, chef'))
    expect(
      reasonText(t, { step: 'authn.createUser', details: { reason: 'role-beyond-rights', roles: ['admin'] } })?.message,
    ).toBe(en['reason.authn.role-beyond-rights.counted_one'].replace('{roles}', 'admin'))
  })

  it('refers somebody who may not manage the system to an administrator', () => {
    expect(reasonText(t, storage)).toEqual({
      message: en['reason.storage.storage-io-failed'],
      fix: en['reason.askAdministrator'],
    })
  })

  it('names the database check to an administrator only where the database failed', () => {
    holdSystemManager(true)

    expect(reasonText(t, storage)?.fix).toBe(
      `${en['reason.storage.storage-io-failed.adminFix']} ${en['reason.databaseCheck']}`,
    )
    expect(reasonText(t, { ...storage, step: 'media.upload' })?.fix).toBe(
      en['reason.storage.storage-io-failed.adminFix'],
    )
  })

  it('says that another process took over a rebuild of the reference index', () => {
    holdSystemManager(true)

    expect(reasonText(t, { step: 'references.rebuild', details: { reason: 'reference-index-taken-over' } })).toEqual({
      message: en['reason.references.reference-index-taken-over'],
      fix: en['reason.references.reference-index-taken-over.adminFix'],
    })
  })

  it('names the field and the path the answer states', () => {
    expect(reasonText(t, { step: 'content.create', details: { reason: 'unique', field: 'slug' } })?.message).toContain(
      '“slug”',
    )
    expect(reasonText(t, { step: 'site.claimPaths', details: { reason: 'taken', path: '/a' } })?.message).toContain(
      '“/a”',
    )
    expect(reasonText(t, { step: 'content.create', details: { reason: 'unique' } })?.message).toBe(
      en['reason.content.unique'],
    )
  })

  it('words a refusal for a field the account does not see alike for every area', () => {
    for (const step of [
      'content.update:pages',
      'media.update',
      'images.setFraming',
      'authn.updateUser',
      'revisions.restore:pages',
      'workflow.transition:pages',
    ]) {
      expect(reasonText(t, { step, details: { reason: 'kept-field' } }), step).toEqual({
        message: en['reason.kept.kept-field'],
        fix: en['reason.kept.kept-field.fix'],
      })
    }
  })

  it('shows the name of an unknown reason to an administrator only', () => {
    const source = { step: 'content.update', details: { reason: 'sideways' } }
    expect(reasonText(t, source)).toEqual({ message: en['reason.unknownCause'], fix: en['reason.details.editor'] })

    holdSystemManager(true)

    expect(reasonText(t, source)?.message).toContain('“sideways”')
    expect(reasonText(t, source)?.message).toContain(en['reason.details.admin'])
  })

  it('words a text that is not read by its reason, whatever step refused it, and a drawing as a drawing', () => {
    const text = { message: en['reason.markup.markup-too-deep'], fix: en['reason.markup.markup-too-deep.fix'] }
    for (const step of [
      'validate.sanitize:pages.body',
      'validate.check:pages.body',
      'content.complete:pages',
      'workflow.step:pages',
      undefined,
    ]) {
      expect(
        reasonText(t, {
          ...(step === undefined ? {} : { step }),
          details: { reason: 'markup-too-deep', field: 'body', path: '/body/0/props/body' },
        }),
      ).toEqual(text)
    }
    expect(reasonText(t, { step: 'sanitize.svg', details: { reason: 'markup-too-deep' } })).toEqual({
      message: en['reason.svg.markup-too-deep'],
      fix: en['reason.svg.markup-too-deep.fix'],
    })
    expect(reasonText(t, { step: 'sanitize.svg', details: { reason: 'style-too-complex' } })).toEqual({
      message: en['reason.svg.style-too-complex'],
      fix: en['reason.svg.style-too-complex.fix'],
    })
  })

  it('puts the referral of a reader into the fix, never into the cause', () => {
    expect(readerFailure(t, 'boom', 'storage-full', 'media.put')).toEqual({
      cause: en['reason.storage.storage-full'],
      fix: en['reason.askAdministrator'],
      server: null,
    })
    expect(readerFailure(t, 'boom', null)).toEqual({
      cause: en['reason.unknownCause'],
      fix: en['reason.details.editor'],
      server: null,
    })
  })

  it('says that the server was busy with other requests, whatever step or none the answer names', () => {
    const words = { message: en['reason.server.body-budget'], fix: en['reason.server.body-budget.fix'] }
    expect(reasonText(t, { details: { reason: 'body-budget' } })).toEqual(words)
    expect(reasonText(t, { step: 'content.update', details: { reason: 'body-budget' } })).toEqual(words)

    const refused = new ApiError(
      503,
      'request body not accepted',
      'TRANSIENT',
      true,
      'r1',
      undefined,
      { reason: 'body-budget', pot: 'json', retryAfterSeconds: 5 },
      { requestId: 'a1b2c3d4e5f6' },
    )
    expect(apiErrorDisplay(t, refused, 'The page was not saved.')).toMatchObject({
      message: `The page was not saved. ${words.message}`,
      fix: words.fix,
    })
  })

  it('words a refused start of a job on many entries by the step that refused it', () => {
    expect(
      reasonText(t, {
        step: 'bulk.start:bulkUpdatePage?action=publish&set.status=published',
        details: { reason: 'too-many-jobs' },
      }),
    ).toEqual({ message: en['reason.bulk.too-many-jobs'], fix: en['reason.bulk.too-many-jobs.fix'] })
    expect(reasonText(t, { step: 'bulk.advance', details: { reason: 'local-start' } })).toEqual({
      message: en['reason.bulk.local-start'],
      fix: en['reason.askAdministrator'],
    })
  })

  it('leaves a failure alone that names no reason of a module', () => {
    expect(reasonText(t, { step: 'other.step', details: { reason: 'sideways' } })).toBeNull()
    expect(reasonText(t, { step: 'content.update' })).toBeNull()
  })

  it('reaches the message a failed request shows', () => {
    const error = new ApiError(
      503,
      'blobstore: could not write',
      'TRANSIENT',
      false,
      undefined,
      'media.upload',
      { reason: 'storage-full' },
      { requestId: 'a1b2c3d4e5f6' },
    )

    const shown = plainText(apiErrorDisplay(t, error, 'Upload failed'))

    expect(shown).toContain(en['reason.storage.storage-full'])
    expect(shown).toContain(en['reason.askAdministrator'])
    expect(shown).not.toContain('blobstore')
  })

  it('words no reason of another module than the one of the step, except one of the storage', () => {
    const t = (key: string) => key

    expect(reasonText(t, { step: 'settings.set', details: { reason: 'exists' } })).toBeNull()
    expect(reasonText(t, { step: 'images.render', details: { reason: 'unknown' } })).toBeNull()
    expect(reasonText(t, { details: { reason: 'exists' } })).toBeNull()
    expect(reasonText(t, { step: 'media.put', details: { reason: 'storage-full' } })?.message).toBe(
      'reason.storage.storage-full',
    )
  })

  it('states no cause where neither a reason nor a text of the server is known', () => {
    expect(wordedFailure(t, null, undefined)).toEqual({ cause: null, server: null })
  })
})
