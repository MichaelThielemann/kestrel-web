import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { ActionContext } from '#kestrel-core/app/utils/actions'
import { technicalOf, type DisplayText } from '../../utils/display-text'
import { holdSystemManager } from '../../utils/reason-text'
import { fakeDeps } from '../__fixtures__/fake-deps'
import type { ActionDeps, EditFormPort, SaveFailure, SaveOutcome } from '../types'
import { formMapErrors } from './form'

type Input = { deps: ActionDeps, form: EditFormPort }

function serverText(step: string, problems: { path: string, message: string }[]): string {
  let shown: DisplayText = ''
  const form = boundaryCast<EditFormPort>({
    collection: 'pages',
    fieldKeys: () => ['title', 'body'],
    blocksField: () => 'body',
    blocks: () => [{ id: 'b1', type: 'event', props: {} }],
    repeaterField: () => null,
    setBlockErrors: () => {},
    setFieldError: () => {},
    setFormError: (text: DisplayText) => { shown = text },
    setSessionExpired: () => {},
    workflow: () => undefined,
  }, 'json')
  const failure: SaveFailure = { status: 400, code: 'VALIDATION', retryable: false, step, message: 'refused', details: { problems } }
  const ctx: ActionContext<Input, SaveOutcome> = {
    input: { deps: fakeDeps().deps, form },
    result: { record: null, events: null, failure, failed: true },
    fail: () => { throw new Error('unexpected fail') },
    done: () => { throw new Error('unexpected done') },
  }
  void formMapErrors<Input>().run(ctx)
  return technicalOf(shown).filter((part) => part.server).map((part) => part.text).join(' | ')
}

describe('the server text of problems the form marks nowhere', () => {
  afterEach(() => {
    holdSystemManager(false)
    vi.restoreAllMocks()
  })

  it('keeps a block problem that matches no block while another one does', () => {
    holdSystemManager(true)

    expect(serverText('validate.check:pages.body', [{ path: '/0/props/period', message: 'must be string' }, { path: '/7/props/title', message: 'is reserved by the house style' }]))
      .toContain('/7/props/title: is reserved by the house style')
  })

  it('keeps the problems of one field after the first, which alone is marked', () => {
    holdSystemManager(true)

    expect(serverText('validate.check:pages.title', [{ path: '/', message: 'must be string' }, { path: '/', message: 'is reserved by the house style' }]))
      .toContain('is reserved by the house style')
  })
})
