import { afterEach, describe, expect, it } from 'vitest'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import { answeredMessage, apiErrorDisplay, itemMessage } from './api-failure'
import { fixOf, messageOf, plainText, technicalOf } from './display-text'
import { holdSystemManager } from './reason-text'

const t = catalogTranslate('en')
const LEAD = 'Saving failed.'
const SECRET = 'setting replication.target is unreadable'
const ask = t('reason.details.editor')

const refused = (status: number, code: string, message = `content: ${SECRET}`, details?: ApiErrorDetails) =>
  new ApiError(status, message, code, false, undefined, undefined, details, { requestId: 'a1b2c3d4e5f6' })

const UNWORDED: [string, unknown][] = [
  ['400 VALIDATION without a field', refused(400, 'VALIDATION')],
  ['409 CONFLICT without a reason', refused(409, 'CONFLICT')],
  ['422 with an unknown reason', refused(422, 'VALIDATION', `content: ${SECRET}`, { reason: 'never-heard-of' })],
  ['an error of the page itself', new TypeError(SECRET)],
]

describe('text the admin has no wording for', () => {
  afterEach(() => holdSystemManager(false))

  describe.each(UNWORDED)('%s', (_name, error) => {
    it('tells an editor what failed and whom to ask, and nothing of the text', () => {
      const shown = apiErrorDisplay(t, error, LEAD)
      expect(messageOf(shown)).toContain('Saving failed')
      expect(fixOf(shown)).toBe(ask)
      expect(plainText(shown)).not.toContain(SECRET)
    })

    it('gives an administrator the text apart from the sentence', () => {
      holdSystemManager(true)
      const shown = apiErrorDisplay(t, error, LEAD)
      expect(messageOf(shown)).not.toContain(SECRET)
      expect(
        technicalOf(shown)
          .filter((part) => part.server)
          .map((part) => part.text),
      ).toEqual([SECRET])
    })
  })

  it('says the cause is unknown where nothing names what failed', () => {
    const said = answeredMessage(t, refused(409, 'CONFLICT'), '')
    expect(messageOf(said)).toBe(t('reason.unknownCause'))
    expect(fixOf(said)).toBe(ask)
  })

  it.each<[string, ApiErrorDetails, string]>([
    [
      'a problem of the schema check',
      { problems: [{ path: '/internalKey', message: 'must be string' }] },
      `Internal Key: ${t('validation.required')}`,
    ],
    [
      'a missing property',
      { problems: [{ path: '/', message: "must have required property 'title'" }] },
      `Title: ${t('validation.required')}`,
    ],
    [
      'a field error a rule words',
      { fields: [{ field: 'title', message: 'required' }] },
      `Title: ${t('validation.required')}`,
    ],
    [
      'a reference to nothing',
      {
        fields: [{ field: 'parent', message: 'references pages/6f1c-uuid which does not exist' }],
        refs: [{ field: 'parent', to: 'pages', id: '6f1c-uuid' }],
      },
      `Parent: ${t('field.relation.missing')}`,
    ],
    [
      'a reference to a file that is gone',
      {
        fields: [{ field: 'picture', message: 'references media/6f1c-uuid which does not exist' }],
        refs: [{ field: 'picture', to: 'media', id: '6f1c-uuid' }],
      },
      `Picture: ${t('field.media.missing')}`,
    ],
    [
      'a taken path',
      { fields: [{ field: 'slug', message: '/about (de) is taken', reason: 'taken', path: '/about', locale: 'de' }] },
      t('editor.pathTaken', { path: '/about', locale: 'DE' }),
    ],
  ])('words %s from the details, without the message of the server', (_name, details, expected) => {
    for (const manages of [false, true]) {
      holdSystemManager(manages)
      const shown = apiErrorDisplay(
        t,
        refused(
          400,
          'VALIDATION',
          'validate.check:pages: payload does not match schema (/internalKey must be string) 6f1c-uuid',
          details,
        ),
        LEAD,
      )
      expect(messageOf(shown)).toContain(expected)
      expect(plainText(shown)).not.toContain('payload does not match')
      expect(plainText(shown)).not.toContain('6f1c-uuid')
    }
  })

  it('tells an editor whom to ask about a field error it cannot word, and gives an administrator the text apart', () => {
    const error = refused(400, 'VALIDATION', `content: code ${SECRET}`, {
      fields: [{ field: 'code', message: SECRET }],
    })
    const editor = apiErrorDisplay(t, error, LEAD)
    expect(fixOf(editor)).toBe(ask)
    expect(plainText(editor)).not.toContain(SECRET)

    holdSystemManager(true)
    const admin = apiErrorDisplay(t, error, LEAD)
    expect(messageOf(admin)).not.toContain(SECRET)
    expect(
      technicalOf(admin)
        .filter((part) => part.server)
        .map((part) => part.text),
    ).toEqual([`code ${SECRET}`])
  })

  it('names both what a removal is blocked by, where subpages and a mounted collection do, in one sentence each', () => {
    const shown = answeredMessage(
      t,
      refused(409, 'CONFLICT', 'pages/p1 still has', { children: [{ type: 'pages', id: 'p2' }], mounted: ['blog'] }),
      LEAD,
    )

    expect(messageOf(shown)).toContain(
      t('error.removalBlockedBoth_one', { names: t('list.outcomeName', { name: 'Blog' }) }).replace(/\.$/, ''),
    )
    expect(messageOf(shown)).not.toContain(t('reason.site.child'))
    expect(fixOf(shown)).toBe(t('error.removalBlockedBoth.fix'))
  })

  it('keeps the words of the admin for a request held back for the account', () => {
    const error = refused(400, 'SIGNED_OUT', t('account.write.signedOut'))
    expect(messageOf(apiErrorDisplay(t, error, LEAD))).toContain(t('account.write.signedOut').replace(/\.$/, ''))
  })

  it.each<[string, ApiErrorDetails, string]>([
    ['children', { children: [{ type: 'pages', id: 'p2' }], mounted: [] }, t('error.removalBlockedChild')],
    [
      'mounted',
      { children: [], mounted: ['blog'] },
      t('error.removalBlockedMount_one', { names: t('list.outcomeName', { name: 'Blog' }) }),
    ],
  ])('words the refusal to remove a page with %s', (_name, details, sentence) => {
    const said = answeredMessage(
      t,
      refused(409, 'CONFLICT', 'pages/p1 still has subpages or mounted collections', details),
      LEAD,
    )
    expect(plainText(said)).toContain(sentence.replace(/\.$/, ''))
    expect(plainText(said)).not.toContain('pages/p1')
  })

  it('treats one item of a run over several the same way', () => {
    expect(plainText(itemMessage(t, refused(409, 'CONFLICT'), LEAD))).not.toContain(SECRET)
  })

  it.each<[string, 'mediaViewer.alt' | 'mediaViewer.titleLabel' | 'mediaViewer.descriptionLabel']>([
    ['alt', 'mediaViewer.alt'],
    ['title', 'mediaViewer.titleLabel'],
    ['description', 'mediaViewer.descriptionLabel'],
  ])('words a media %s that is too long, with the limit, for everybody', (field, label) => {
    const error = refused(
      400,
      'VALIDATION',
      `media/default: ${field} has 2005 characters, more than the 2000 allowed`,
      { reason: 'too-long', field, limit: 2000 },
    )
    for (const manages of [false, true]) {
      holdSystemManager(manages)
      const shown = apiErrorDisplay(t, error, LEAD)
      expect(messageOf(shown)).toContain(t('media.textRefused', { field: t(label), max: 2000 }))
      expect(fixOf(shown)).toBe(t('media.textRefused.fix'))
      expect(technicalOf(shown).filter((part) => part.server)).toEqual([])
      expect(plainText(shown)).not.toContain('2005')
    }
  })
})

describe('a failure without words and without a lead of its own', () => {
  afterEach(() => holdSystemManager(false))

  it('starts the same for an administrator and an editor', () => {
    const shown = () => messageOf(apiErrorDisplay(t, refused(400, 'VALIDATION'), ''))
    const editor = shown()
    holdSystemManager(true)
    expect(shown()).toBe(editor)
    expect(editor).toBe(t('reason.unknownCause'))
  })
})
