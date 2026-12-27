import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { ActionContext } from '#kestrel-core/app/utils/actions'
import { fixOf, technicalOf, type DisplayText } from '../../utils/display-text'
import { holdSystemManager } from '../../utils/reason-text'
import { fakeDeps } from '../__fixtures__/fake-deps'
import type { ActionDeps, EditFormPort, SaveFailure, SaveOutcome } from '../types'
import type { BlockErrors } from '../../composables/useEditFormValidation'
import type { MarkedPlace } from '../../utils/gap-places'
import { formMapErrors } from './form'

type Input = { deps: ActionDeps; form: EditFormPort }

function noticeOf(step: string, problems: { path: string; message: string }[], message = 'refused'): DisplayText {
  let shown: DisplayText = ''
  let marked: MarkedPlace[] = []
  const form = boundaryCast<EditFormPort>(
    {
      collection: 'pages',
      fieldKeys: () => ['title', 'body'],
      blocksField: () => 'body',
      blocks: () => [{ id: 'b1', type: 'event', props: {} }],
      setRowErrors: () => {},
      setBlockErrors: (errors: BlockErrors) => {
        marked = [...errors].flatMap(([label, marks]) => marks.map(({ message }) => ({ label, cause: message })))
      },
      markedPlaces: () => marked,
      setFieldError: () => {},
      formError: () => shown,
      setFormError: (text: DisplayText) => {
        shown = text
      },
      setSessionExpired: () => {},
      workflow: () => undefined,
    },
    'json',
  )
  const failure: SaveFailure = {
    status: 400,
    code: 'VALIDATION',
    retryable: false,
    step,
    message,
    details: { problems },
  }
  const ctx: ActionContext<Input, SaveOutcome> = {
    input: { deps: fakeDeps().deps, form },
    result: { record: null, events: null, failure, failed: true },
    fail: () => {
      throw new Error('unexpected fail')
    },
    done: () => {
      throw new Error('unexpected done')
    },
  }
  void formMapErrors<Input>().run(ctx)
  return shown
}

const serverText = (step: string, problems: { path: string; message: string }[]): string =>
  technicalOf(noticeOf(step, problems))
    .filter((part) => part.server)
    .map((part) => part.text)
    .join(' | ')

describe('the server text of problems the form marks nowhere', () => {
  afterEach(() => {
    holdSystemManager(false)
    vi.restoreAllMocks()
  })

  it('keeps a block problem that matches no block while another one does', () => {
    holdSystemManager(true)

    expect(
      serverText('validate.check:pages.body', [
        { path: '/0/props/period', message: 'must be string' },
        { path: '/7/props/title', message: 'is reserved by the house style' },
      ]),
    ).toContain('/7/props/title: is reserved by the house style')
  })

  it('says beside the advice for the marked fields what to do about the place the form lacks', () => {
    holdSystemManager(true)

    expect(
      fixOf(
        noticeOf('validate.check:pages.body', [
          { path: '/0/props/period', message: 'must be string' },
          { path: '/7/props/title', message: 'is reserved by the house style' },
        ]),
      ),
    ).toBe('editor.invalidFields.fix_one editor.refusedPlace.adminFix')
  })

  it('keeps the part of a row message that names no row', () => {
    holdSystemManager(true)

    expect(
      technicalOf(noticeOf('', [], 'pages: Row 2: from is required; the list is too long'))
        .map((part) => part.text)
        .join(' | '),
    ).toContain('the list is too long')
  })

  it('keeps the problems of one field after the first, which alone is marked', () => {
    holdSystemManager(true)

    expect(
      serverText('validate.check:pages.title', [
        { path: '/', message: 'must be string' },
        { path: '/', message: 'is reserved by the house style' },
      ]),
    ).toContain('is reserved by the house style')
  })
})
