import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { TransferJob } from '../types/api'
import { RESET } from '../utils/__fixtures__/account-state-list'
import {
  heldAccount,
  heldAccountName,
  holdAccount,
  isAccountChanged,
  isAccountSuspected,
  markAccountChanged,
  suspectAccount,
} from '../utils/account-state'
import { sharedRecordList } from '../utils/record-lists'
import { runningSystemRequests } from './systemAttentionState'
import { useAccountReset } from './useAccountReset'
import { useBulkJobs } from './useBulkJobs'
import { useReauth } from './useReauth'
import { useSchema } from './useSchema'
import { useSharedVariantWatch } from './useSharedVariantWatch'
import { useToast } from './useToast'
import { useTransferTracker } from './useTransferTracker'

interface State {
  fill: () => void | Promise<void>
  read: () => unknown
  counter?: boolean
}

function stored(key: string, filled: unknown, pick: (value: unknown) => unknown = (value) => value): State {
  const state = () => useState<unknown>(key)
  return {
    fill: () => {
      state().value = filled
    },
    read: () => JSON.stringify(pick(state().value) ?? null),
  }
}

const counter = (key: string): State => ({
  fill: () => {
    useState<number>(key).value += 1
  },
  read: () => useState<number>(key).value,
  counter: true,
})

const loads = vi.fn(() => Promise.resolve([]))
const listLoaded = (): number => {
  const before = loads.mock.calls.length
  void sharedRecordList('pages', loads).records
  return loads.mock.calls.length - before
}

let watch: ReturnType<typeof useSharedVariantWatch>
let jobs: ReturnType<typeof useBulkJobs>

const states: Record<string, State> = {
  'kestrel-schema': stored(
    'kestrel-schema',
    { schema: { collections: [] }, error: null, generation: 0 },
    (value) => boundaryCast<{ schema: unknown }>(value, 'host').schema,
  ),
  'kestrel-insights': stored('kestrel-insights', {
    manifest: { a: 1 },
    stats: null,
    availability: 'available',
    error: null,
    statsError: null,
  }),
  'kestrel-admin-inbox-unread': stored('kestrel-admin-inbox-unread', 4),
  'kestrel-admin-inbox-items': stored('kestrel-admin-inbox-items', [{ id: 'm1' }]),
  'kestrel-admin-inbox-status': stored('kestrel-admin-inbox-status', 'ready'),
  'kestrel-admin-inbox-total': stored('kestrel-admin-inbox-total', 4),
  'kestrel-admin-inbox-loading-more': stored('kestrel-admin-inbox-loading-more', true),
  'kestrel-admin-inbox-failure': stored('kestrel-admin-inbox-failure', 'failed'),
  'kestrel-admin-inbox-action-failure': stored('kestrel-admin-inbox-action-failure', 'failed'),
  'kestrel-admin-inbox-seq': counter('kestrel-admin-inbox-seq'),
  'kestrel-admin-inbox-applied': counter('kestrel-admin-inbox-applied'),
  'kestrel-admin-inbox-account': counter('kestrel-admin-inbox-account'),
  'kestrel-admin-inbox-in-background': stored('kestrel-admin-inbox-in-background', true),
  'kestrel-admin-system-answers': stored('kestrel-admin-system-answers', {
    images: { failed: { variants: 3, recent: [] } },
  }),
  'kestrel-admin-system-order': stored(
    'kestrel-admin-system-order',
    { images: { latest: 1, applied: 1, askedAt: 5, failures: 0 } },
    (value) => boundaryCast<{ images?: { askedAt: number | null } } | undefined>(value, 'host')?.images?.askedAt,
  ),
  'composables/systemAttentionState.ts:running': {
    fill: () => {
      runningSystemRequests(useNuxtApp()).set('images', Promise.resolve({ ok: true }))
    },
    read: () => runningSystemRequests(useNuxtApp()).size,
  },
  'kestrel-admin-search-open': stored('kestrel-admin-search-open', true),
  'kestrel-account-change': stored('kestrel-account-change', { name: 'b', previous: 'a', items: [], open: true }),
  'composables/useBulkJobs.ts:held': {
    fill: () => {
      jobs.note({
        id: 'j1',
        action: 'publish',
        collection: 'pages',
        body: {},
        query: {},
        total: 25,
        done: 0,
        failed: 0,
        open: 25,
        retryable: 0,
        state: 'running',
      })
    },
    read: () => jobs.jobs.value.length,
  },
  'composables/useToast.ts:store': {
    fill: () => {
      useToast().success('saved', 0)
    },
    read: () => useToast().items.length,
  },
  'composables/useReauth.ts:queue': {
    fill: () => {
      void useReauth().request()
    },
    read: () => useReauth().open.value,
  },
  'composables/useSharedVariantWatch.ts:pollers': {
    fill: async () => {
      watch.subscribe('m1', {})
      await vi.waitFor(() => expect(watch.entryFor('m1')).toBeDefined())
    },
    read: () => watch.entryFor('m1') === undefined,
  },
  'composables/useTransferTracker.ts:tracked': {
    fill: () => {
      holdAccount('u1')
      useTransferTracker().track('job-1')
    },
    read: () => useTransferTracker().id.value,
  },
  'composables/useTransferTracker.ts:uploadedFile': {
    fill: () => {
      holdAccount('u1')
      useTransferTracker().track('job-1', { name: 'site.zip', sha256: 'a'.repeat(64) })
    },
    read: () => useTransferTracker().file.value,
  },
  'composables/useTransferTracker.ts:latest': {
    fill: () => {
      useTransferTracker().job.value = boundaryCast<TransferJob>({ id: 'job-1', phase: 'staged' }, 'host')
    },
    read: () => useTransferTracker().job.value,
  },
  'composables/useTransferTracker.ts:known': {
    fill: () => {
      useTransferTracker().job.value = boundaryCast<TransferJob>({ id: 'job-1', phase: 'staged' }, 'host')
    },
    read: () => useTransferTracker().phase.value,
  },
  'composables/useTransferTracker.ts:loadedFor': {
    fill: () => {
      holdAccount('u1')
    },
    read: () => {
      localStorage.clear()
      useTransferTracker().track('x')
      const kept = localStorage.getItem('kestrel-transfer-import:u1')
      localStorage.clear()
      return kept
    },
  },
  'utils/account-state.ts:held': {
    fill: () => {
      holdAccount('u1')
    },
    read: () => heldAccount.value,
  },
  'utils/account-state.ts:heldUsername': {
    fill: () => {
      holdAccount('u1', 'ada')
    },
    read: () => heldAccountName.value,
  },
  'utils/account-state.ts:changed': {
    fill: () => {
      markAccountChanged(true)
    },
    read: () => isAccountChanged(),
  },
  'utils/account-state.ts:suspected': {
    fill: () => {
      suspectAccount()
    },
    read: () => isAccountSuspected(),
  },
  'utils/record-lists.ts:lists': {
    fill: () => {
      listLoaded()
    },
    read: () => listLoaded() === 1,
  },
  'utils/record-lists.ts:generation': {
    fill: () => {
      listLoaded()
    },
    read: () => listLoaded() === 1,
  },
}

describe('a reset for a change of account', () => {
  it('has a check for every state it is meant to empty', () => {
    expect(Object.keys(states).sort()).toEqual([...RESET].sort())
  })

  it('brings every filled state back to where it started', async () => {
    const routes = { listMedia: { method: 'GET', path: '/media' } }
    const unregister = [
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({
          locales: { all: ['en'], primary: 'en', prefixPrimary: false },
          collections: [],
          features: ['images'],
          capabilities: routes,
        }),
      }),
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: () => ({
          items: [{ id: 'm1', available: [], variantCounts: { pending: 1, ready: 0, error: 0, failed: 0 } }],
        }),
      }),
    ]
    let reset!: () => void
    const host = await mountSuspended(
      defineComponent({
        setup: () => {
          reset = useAccountReset()
          watch = useSharedVariantWatch()
          jobs = useBulkJobs()
          return () => h('div')
        },
      }),
    )
    const problems: string[] = []

    for (const [name, state] of Object.entries(states)) {
      reset()
      if (name.endsWith(':pollers')) await useSchema().load()
      const start = state.read()
      await state.fill()
      const filled = state.read()
      reset()
      const after = state.read()
      if (
        !state.counter &&
        JSON.stringify(filled) === JSON.stringify(start) &&
        name !== 'composables/useTransferTracker.ts:loadedFor' &&
        !name.startsWith('utils/record-lists')
      )
        problems.push(`${name}: not filled`)
      if (state.counter ? !(Number(after) > Number(start)) : JSON.stringify(after) !== JSON.stringify(start))
        problems.push(`${name}: ${JSON.stringify(start)} before, ${JSON.stringify(after)} after the reset`)
    }

    expect(problems).toEqual([])
    host.unmount()
    unregister.forEach((stop) => stop())
  })
})
