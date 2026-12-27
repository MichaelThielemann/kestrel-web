import { de } from '../../i18n/de'
import { en } from '../../i18n/en'
import { describe, expect, it, vi } from 'vitest'
import { defineAction, runAction } from '#kestrel-core/app/utils/actions'
import type { BusyPort, EachReport, WithDeps } from '../types'
import { fakeDeps as sharedFakeDeps, serverFailure } from '../__fixtures__/fake-deps'
import { dialogConfirm } from './guard'
import { catalogTranslate } from '../../i18n/__fixtures__/catalog-translate'
import { messageOf } from '../../utils/display-text'
import {
  FAILURE_TOAST_MS,
  itemReason,
  itemReasonDisplay,
  opsBusy,
  toastDone,
  toastError,
  toastFailure,
  toastSuccess,
  toastSummary,
} from './notify'

function fakeDeps(responses: Array<unknown | Error> = []) {
  const { deps, toast, t } = sharedFakeDeps(responses)
  return { deps, toast, t }
}

const apart = (message: string, id: string) => ({
  message,
  technical: [{ text: `error.idSegment:${JSON.stringify({ id })}`, errorId: id }],
})

describe('notify steps', () => {
  it('toast.success skips a null pick', async () => {
    const { deps, toast } = fakeDeps()
    const action = defineAction<WithDeps>({ name: 'n', steps: [toastSuccess<WithDeps>(() => null)] })

    await runAction(action, { deps })

    expect(toast.success).not.toHaveBeenCalled()
  })

  it('toast.success says what was corrected in the same toast, and alone where there is nothing else to say', async () => {
    const corrected = {
      message: 'Adjusted while saving:',
      lines: ['Title: Spaces removed.'],
      places: [{ label: 'Title', pointer: '/title' }],
    }
    const run = async (key: string | null) => {
      const { deps, toast } = fakeDeps()
      await runAction(
        defineAction<WithDeps>({
          name: 'n',
          steps: [
            toastSuccess<WithDeps>(
              () => (key === null ? null : { key }),
              () => corrected,
            ),
          ],
        }),
        { deps },
      )
      return [toast.success.mock.calls, toast.info.mock.calls]
    }

    expect(await run('restored')).toEqual([
      [[{ message: 'restored. corrections.alongLead', lines: ['Title: Spaces removed.'] }, FAILURE_TOAST_MS]],
      [],
    ])
    expect(await run(null)).toEqual([
      [],
      [[{ message: 'Adjusted while saving:', lines: ['Title: Spaces removed.'] }, FAILURE_TOAST_MS]],
    ])
  })

  it('toastDone keeps the tone of what was done, and says nothing where there is nothing', () => {
    const { deps, toast } = fakeDeps()
    toastDone(deps, null, null)
    expect(toast.info).not.toHaveBeenCalled()
    toastDone(deps, 'copied without', { message: 'Adjusted:', lines: ['Title: Spaces removed.'] }, 'info')
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.info.mock.calls).toEqual([
      [{ message: 'copied without. corrections.alongLead', lines: ['Title: Spaces removed.'] }, FAILURE_TOAST_MS],
    ])
  })

  it('toast.success names what is listed line by line, before what was corrected, and stays', async () => {
    const run = async (corrected: { message: string; lines: string[] } | null) => {
      const { deps, toast } = fakeDeps()
      await runAction(
        defineAction<WithDeps>({
          name: 'n',
          steps: [
            toastSuccess<WithDeps>(
              () => ({ key: 'copied', listed: { lead: 'Left out:', lines: ['Card: Size', 'Banner'] } }),
              () => corrected,
            ),
          ],
        }),
        { deps },
      )
      return toast.success.mock.calls
    }

    expect(await run(null)).toEqual([
      [{ message: 'copied. Left out:', lines: ['Card: Size', 'Banner'] }, FAILURE_TOAST_MS],
    ])
    expect(await run({ message: 'Adjusted:', lines: ['Title: Spaces removed.'] })).toEqual([
      [
        {
          message: 'copied. Left out:',
          lines: ['Card: Size', 'Banner', 'corrections.alongLead', 'Title: Spaces removed.'],
        },
        FAILURE_TOAST_MS,
      ],
    ])
  })

  it('toast.error prefers a raw message over a key', async () => {
    const { deps, toast } = fakeDeps()
    const action = defineAction<WithDeps>({
      name: 'n',
      steps: [toastError<WithDeps>(() => ({ message: 'raw', key: 'delivery.failed' }))],
    })

    await runAction(action, { deps })

    expect(toast.error).toHaveBeenCalledWith('raw')
  })

  it('toast.error falls back to the key when the message is empty', async () => {
    const { deps, toast } = fakeDeps()
    const action = defineAction<WithDeps>({
      name: 'n',
      steps: [toastError<WithDeps>(() => ({ message: '', key: 'delivery.failed' }))],
    })

    await runAction(action, { deps })

    expect(toast.error).toHaveBeenCalledWith('delivery.failed')
  })

  it('toast.error names the HTTP status and the error id, and keeps such a toast until it is dismissed', async () => {
    const { deps, toast } = fakeDeps()
    const action = defineAction<WithDeps>({
      name: 'n',
      steps: [toastError<WithDeps>(() => ({ message: 'boom', status: 502, requestId: 'a1b2c3d4e5f6' }))],
    })

    await runAction(action, { deps })

    expect(toast.error).toHaveBeenCalledWith(serverFailure('boom', 'a1b2c3d4e5f6'), 0)
    expect(FAILURE_TOAST_MS).toBe(0)
  })

  it('toast.error shows an answered 409 as its message alone with the usual toast duration', async () => {
    const { deps, toast } = fakeDeps()
    const action = defineAction<WithDeps>({
      name: 'n',
      steps: [toastError<WithDeps>(() => ({ message: 'boom', status: 409, requestId: 'a1b2c3d4e5f6' }))],
    })

    await runAction(action, { deps })

    expect(toast.error).toHaveBeenCalledWith('boom')
  })

  it('toast.error falls back to the run id when the request id is unknown', async () => {
    const { deps, toast } = fakeDeps()
    const action = defineAction<WithDeps>({
      name: 'n',
      steps: [toastError<WithDeps>(() => ({ message: 'boom', status: 500, runId: 'run-3' }))],
    })

    await runAction(action, { deps })

    expect(toast.error).toHaveBeenCalledWith(serverFailure('boom', 'run-3'), FAILURE_TOAST_MS)
  })

  it('toast.error says that a request without an answer did not reach the server', async () => {
    const { deps, toast } = fakeDeps()
    const action = defineAction<WithDeps>({
      name: 'n',
      steps: [
        toastError<WithDeps>(() => ({
          message: 'Request failed',
          status: 0,
          requestId: '0a0b0c0d0e0f',
          reached: false,
        })),
      ],
    })

    await runAction(action, { deps })

    expect(toast.error).toHaveBeenCalledWith(
      { ...apart('error.unreached', '0a0b0c0d0e0f'), fix: 'error.unreached.fix' },
      FAILURE_TOAST_MS,
    )
  })

  it('toast.error prefers the retry hint for a retryable failure', async () => {
    const { deps, toast } = fakeDeps()
    const action = defineAction<WithDeps>({
      name: 'n',
      steps: [
        toastError<WithDeps>(() => ({
          key: 'editor.deleteFailed',
          message: 'database is busy',
          status: 503,
          requestId: 'b1b2b3b4b5b6',
          retryable: true,
          details: { retryAfterSeconds: 3 },
        })),
      ],
    })

    await runAction(action, { deps })

    expect(toast.error).toHaveBeenCalledWith(
      {
        ...apart('error.detail:{"lead":"editor.deleteFailed","detail":"editor.retryable"}', 'b1b2b3b4b5b6'),
        fix: 'editor.retryableIn:{"seconds":3}',
      },
      FAILURE_TOAST_MS,
    )
  })

  it('toastFailure keeps the default lifetime for a failure without an id', () => {
    const { deps, toast } = fakeDeps()

    toastFailure(deps, 'boom', {})

    expect(toast.error).toHaveBeenCalledWith('boom')
  })

  it('toast.summary only toasts a clean run', async () => {
    const clean: EachReport<unknown> = { results: [], succeeded: 2, failed: 0, lastMessage: null, firstFailure: null }
    const dirty: EachReport<unknown> = { ...clean, failed: 1, lastMessage: 'boom' }

    for (const [report, expected] of [
      [clean, 1],
      [dirty, 0],
    ] as const) {
      const { deps, toast } = fakeDeps()
      const action = defineAction<WithDeps>({
        name: 'n',
        steps: [toastSummary<WithDeps>(() => ({ report, successKey: 'list.publishDone' }))],
      })
      await runAction(action, { deps })
      expect(toast.success).toHaveBeenCalledTimes(expected)
    }
  })

  it('ops.busy clears the error only when switching on', async () => {
    let busy = false
    const ops: BusyPort = {
      setBusy: vi.fn((on: boolean) => {
        busy = on
      }),
      busy: () => busy,
      setError: vi.fn(),
    }
    const action = defineAction<{ ops: BusyPort }>({
      name: 'n',
      steps: [opsBusy<{ ops: BusyPort }>(true), opsBusy<{ ops: BusyPort }>(false)],
    })

    await runAction(action, { ops })

    expect(ops.setBusy).toHaveBeenCalledTimes(2)
    expect(ops.setError).toHaveBeenCalledTimes(1)
    expect(ops.setError).toHaveBeenCalledWith(null)
  })

  it("a rejected guard does not clear a concurrent run's busy flag", async () => {
    let busyKey: string | null = null
    const portFor = (key: string): BusyPort => ({
      setBusy: (on) => {
        busyKey = on ? key : null
      },
      busy: () => busyKey === key,
      setError: () => {},
    })

    interface Input {
      ops: BusyPort
      confirmed: boolean
    }
    const action = defineAction<Input>({
      name: 'n',
      steps: [dialogConfirm<Input>((ctx) => ctx.input.confirmed)],
      always: [opsBusy<Input>(false)],
    })

    const runningOps = portFor('a')
    runningOps.setBusy(true)

    const result = await runAction(action, { ops: portFor('b'), confirmed: false })

    expect(result).toEqual({ ok: false, error: 'dialog.confirm' })
    expect(busyKey).toBe('a')
  })
})

describe('the reason of a list item whose request did not reach the server', () => {
  const offline = {
    id: 'a',
    ok: false as const,
    code: 'INTERNAL',
    status: 0,
    message: 'Request failed',
    retryable: false,
    reached: false,
    requestId: 'a1b2c3d4e5f6',
  }

  it.each(['en', 'de'] as const)('closes with a full stop in %s, as text and with the error id apart', (lang) => {
    const t = catalogTranslate(lang)

    expect(messageOf(itemReason(t, offline))).toBe((lang === 'de' ? de : en)['error.unreached'])
    expect(messageOf(itemReasonDisplay(t, offline))).toBe(messageOf(itemReason(t, offline)))
  })
})

describe('a refusal without words', () => {
  const t = catalogTranslate('en')
  const trace = { status: 400, code: 'VALIDATION', requestId: 'run-7' }

  it('toasts as a failure that stays, not as a warning', () => {
    const toast = { error: vi.fn(), warning: vi.fn() }
    toastFailure({ t, toast }, { message: 'Save failed.', unworded: 'all' }, trace)
    expect(toast.warning).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith(
      expect.objectContaining({ technical: [expect.objectContaining({ errorId: 'run-7' })] }),
      FAILURE_TOAST_MS,
    )
  })

  it('keeps a partly worded one a warning, which stays while it names an error id', () => {
    const toast = { error: vi.fn(), warning: vi.fn() }
    toastFailure({ t, toast }, { message: 'Save failed: Title is required.', unworded: 'part' }, trace)
    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.warning).toHaveBeenCalledWith(
      expect.objectContaining({ technical: [expect.objectContaining({ errorId: 'run-7' })] }),
      FAILURE_TOAST_MS,
    )
  })
})

function warnedDeps() {
  const { deps, toast } = fakeDeps()
  const warning = vi.fn()
  Object.assign(toast, { warning })
  return { deps, toast, warning }
}

describe('a refusal that passes by itself', () => {
  const refused = (details: Record<string, unknown>) => ({ status: 503, retryable: true, details })

  it.each(['paths-building', 'paths-stopping', 'rebuild-outdated', 'site-paths-building'])(
    'toasts as a warning for %s',
    (reason) => {
      const { deps, toast, warning } = warnedDeps()
      toastFailure(deps, 'refused', refused({ reason }))
      expect(warning).toHaveBeenCalledWith('refused')
      expect(toast.error).not.toHaveBeenCalled()
    },
  )

  it.each([{ reason: 'paths-failed' }, { reason: 'site-paths-building', failed: true }, { reason: 'unheard-of' }])(
    'stays a failure for %o',
    (details) => {
      const { deps, toast, warning } = warnedDeps()
      toastFailure(deps, 'refused', refused(details))
      expect(toast.error).toHaveBeenCalledWith('refused')
      expect(warning).not.toHaveBeenCalled()
    },
  )
})
