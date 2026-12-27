import { noConflict } from '../__fixtures__/conflict-port'
import { describe, expect, it } from 'vitest'
import type { ActionContext } from '#kestrel-core/app/utils/actions'
import type { EventRelayStatus } from '#kestrel-admin/types/api'
import type { EditFormPort, SaveOutcome, WithDeps } from '../types'
import { fakeDeps } from '../__fixtures__/fake-deps'
import { deliveryRefresh, deliveryToast, followWrite, retrySuffix } from './delivery'

type Input = WithDeps & { form: EditFormPort }

function fakeForm(hasDelivery: boolean): EditFormPort {
  return {
    collection: 'pages',
    id: 'p1',
    mode: 'multi',
    deliveryEnabled: true,
    hasDelivery,
    workflow: () => undefined,
    status: () => '',
    saving: () => false,
    blocksField: () => '',
    fieldKeys: () => [],
    dirtyKeys: () => [],
    bodyFor: () => ({}),
    blocks: () => [],
    formError: () => '',
    formErrorTone: () => 'error',
    setField: () => {},
    clearErrors: () => {},
    setFieldError: () => {},
    setRowErrors: () => {},
    setBlockErrors: () => {},
    setFormError: () => {},
    setSessionExpired: () => {},
    sessionExpired: () => false,
    setSaving: () => {},
    validateAll: () => true,
    validateBlocks: () => 0,
    marksInput: () => false,
    applySaved: () => {},
    loadDelivery: () => Promise.resolve(),
    snapshotDelivery: () => Promise.resolve(),
    trackDelivery: () => {},
    noteDeliveryToast: () => {},
    wasOnline: () => false,
    revealError: () => {},
    ...noConflict(),
  }
}

function ownDeliveryEvents(status: EventRelayStatus['pipelines'][number]['status']): EventRelayStatus {
  return {
    status,
    pipelines: [{ event: 'page.published', pipeline: 'publishPage', status, attempts: 1, dead: false, error: null }],
  }
}

async function runDeliveryToast(events: EventRelayStatus | null, hasDelivery = true) {
  const { deps, toast, t } = fakeDeps()
  const ctx: ActionContext<Input, SaveOutcome> = {
    input: { deps, form: fakeForm(hasDelivery) },
    result: { record: null, events, failure: null, failed: false },
    fail: () => {
      throw new Error('unexpected fail')
    },
    done: () => {
      throw new Error('unexpected done')
    },
  }
  await deliveryToast<Input>().run(ctx)
  return { toast, t }
}

describe('retrySuffix', () => {
  it('names the Events tab when the delivery answer says the row is queued', () => {
    const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
    expect(retrySuffix(t, true)).toBe('editorStatus.delivery.retryQueue:{"tab":"system.tabs.events"}')
  })

  it('names the Delivery tab when the delivery answer says the row is not queued', () => {
    const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
    expect(retrySuffix(t, false)).toBe('editorStatus.delivery.retryDelivery:{"tab":"system.tabs.delivery"}')
  })
})

describe('deliveryToast', () => {
  it("shows no toast once the page's own delivery is done", async () => {
    const { toast } = await runDeliveryToast(ownDeliveryEvents('done'))
    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('shows no toast when the page has no delivery pipeline of its own', async () => {
    const { toast } = await runDeliveryToast(null)
    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('shows no toast for a collection with no delivery pipelines wired', async () => {
    const { toast } = await runDeliveryToast(ownDeliveryEvents('error'), false)
    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('points a failed delivery at the Delivery tab', async () => {
    const { toast } = await runDeliveryToast(ownDeliveryEvents('error'))
    expect(toast.error).toHaveBeenCalledWith(
      'editorStatus.delivery.failed' + 'editorStatus.delivery.retryDelivery:{"tab":"system.tabs.delivery"}',
      10_000,
    )
  })

  it('says a queued delivery goes live shortly, without naming a place to retry', async () => {
    const { toast } = await runDeliveryToast(ownDeliveryEvents('queued'))
    expect(toast.info).toHaveBeenCalledWith('editorStatus.delivery.pending', 6000)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('says the same for a delivery still waiting on its relay', async () => {
    const { toast } = await runDeliveryToast(ownDeliveryEvents('pending'))
    expect(toast.info).toHaveBeenCalledWith('editorStatus.delivery.pending', 6000)
  })

  it('hands the id of the info toast to the form, so the result can take it down', async () => {
    const { deps, toast } = fakeDeps()
    toast.info.mockReturnValue(41)
    const noted: unknown[] = []
    const form: EditFormPort = {
      ...fakeForm(true),
      noteDeliveryToast: (id) => {
        noted.push(id)
      },
    }
    const ctx: ActionContext<Input, SaveOutcome> = {
      input: { deps, form },
      result: { record: null, events: ownDeliveryEvents('pending'), failure: null, failed: false },
      fail: () => {
        throw new Error('unexpected fail')
      },
      done: () => {
        throw new Error('unexpected done')
      },
    }
    await deliveryToast<Input>().run(ctx)
    expect(noted).toEqual([41])
  })
})

describe('deliveryRefresh', () => {
  async function tracked(record: SaveOutcome['record']): Promise<Array<[number | null, boolean]>> {
    const { deps } = fakeDeps()
    const calls: Array<[number | null, boolean]> = []
    const form: EditFormPort = {
      ...fakeForm(true),
      trackDelivery: (savedAt, queued) => {
        calls.push([savedAt, queued])
      },
    }
    const ctx: ActionContext<Input, SaveOutcome> = {
      input: { deps, form },
      result: { record, events: ownDeliveryEvents('queued'), failure: null, failed: false },
      fail: () => {
        throw new Error('unexpected fail')
      },
      done: () => {
        throw new Error('unexpected done')
      },
    }
    await deliveryRefresh<Input>().run(ctx)
    return calls
  }

  it('says of a save that left the language unpublished that it withdraws', async () => {
    const { deps } = fakeDeps()
    const calls: Array<[number | null, boolean, boolean | undefined]> = []
    const form: EditFormPort = {
      ...fakeForm(true),
      workflow: () => ({ field: 'status', live: 'published', draft: 'draft' }),
      trackDelivery: (savedAt, queued, withdrawing) => {
        calls.push([savedAt, queued, withdrawing])
      },
    }
    const ctx: ActionContext<Input, SaveOutcome> = {
      input: { deps, form },
      result: {
        record: { id: 'p1', createdAt: 1, updatedAt: 42, status: 'draft' },
        events: ownDeliveryEvents('queued'),
        failure: null,
        failed: false,
      },
      fail: () => {
        throw new Error('unexpected fail')
      },
      done: () => {
        throw new Error('unexpected done')
      },
    }

    await deliveryRefresh<Input>().run(ctx)

    expect(calls).toEqual([[42, true, true]])
  })

  it('follows the delivery from the updatedAt of the save', async () => {
    expect(await tracked({ id: 'p1', createdAt: 1, updatedAt: 42 })).toEqual([[42, true]])
  })

  it('follows it without a time to settle by when the save answered no updatedAt', async () => {
    expect(await tracked(null)).toEqual([[null, true]])
  })
})

describe('followWrite', () => {
  it('follows a queued delivery of a workflow step by the state the written record has, and says which delivery ran already', async () => {
    const calls: Array<[number | null, boolean, boolean | undefined, boolean | undefined]> = []
    const form: EditFormPort = {
      ...fakeForm(true),
      workflow: () => ({ field: 'status', live: 'published', draft: 'draft' }),
      trackDelivery: (savedAt, queued, withdrawing, ran) => {
        calls.push([savedAt, queued, withdrawing, ran])
      },
    }

    await followWrite(form, { id: 'p1', createdAt: 1, updatedAt: 42, status: 'draft' }, ownDeliveryEvents('queued'))
    await followWrite(form, { id: 'p1', createdAt: 1, updatedAt: 43, status: 'published' }, ownDeliveryEvents('done'))

    expect(calls).toEqual([
      [42, true, true, false],
      [43, false, false, true],
    ])
  })
})

describe('a withdrawal whose delivery the save answer reports as failed', () => {
  async function toastOfWithdrawal(canRerender: boolean, online = true) {
    const { deps, toast } = fakeDeps()
    deps.capabilities = { ...deps.capabilities, has: () => canRerender }
    const ctx: ActionContext<Input, SaveOutcome> = {
      input: {
        deps,
        form: {
          ...fakeForm(true),
          wasOnline: () => online,
          workflow: () => ({ field: 'status', live: 'published', draft: 'draft' }),
        },
      },
      result: {
        record: { id: 'p1', createdAt: 1, updatedAt: 42, status: 'draft' },
        events: ownDeliveryEvents('error'),
        failure: null,
        failed: false,
      },
      fail: () => {
        throw new Error('unexpected fail')
      },
      done: () => {
        throw new Error('unexpected done')
      },
    }
    await deliveryToast<Input>().run(ctx)
    return toast
  }

  it('says the page is still online and where to re-render it', async () => {
    const toast = await toastOfWithdrawal(true)
    expect(toast.error).toHaveBeenCalledWith(
      'editorStatus.delivery.withdrawFailed' + 'editorStatus.delivery.retryDelivery:{"tab":"system.tabs.delivery"}',
      10_000,
    )
  })

  it('names an administrator instead of the tab to someone who cannot re-render', async () => {
    const toast = await toastOfWithdrawal(false)
    expect(toast.error).toHaveBeenCalledWith(
      'editorStatus.delivery.withdrawFailed editorStatus.delivery.askAdmin',
      10_000,
    )
  })

  it('says only what failed when no public page existed before the save', async () => {
    const toast = await toastOfWithdrawal(true, false)
    expect(toast.error).toHaveBeenCalledWith(
      'editorStatus.delivery.failed' + 'editorStatus.delivery.retryDelivery:{"tab":"system.tabs.delivery"}',
      10_000,
    )
  })
})
