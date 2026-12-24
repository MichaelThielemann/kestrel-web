import { defineComponent, ref } from 'vue'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, getQuery } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import type { EditorExpose } from '../utils/editor-expose'
import { useToast } from './useToast'
import { useWorkflowControls } from './useWorkflowControls'

const collection = boundaryCast<AdminCollection>({
  name: 'blog',
  translatable: false,
  workflow: { field: 'status', live: 'published', draft: 'draft' },
  workflowStatus: { method: 'GET', path: '/admin/blog/:id/workflow' },
  transitions: [{
    name: 'publish',
    from: ['draft'],
    to: 'published',
    comment: 'none',
    run: { method: 'POST', path: '/admin/blog/:id/transitions/publish' },
    schedule: { method: 'PUT', path: '/admin/blog/:id/transitions/publish/schedule' },
    unschedule: { method: 'DELETE', path: '/admin/blog/:id/transitions/publish/schedule' },
  }],
}, 'json')

afterEach(() => useToast().clear())

describe('useWorkflowControls', () => {
  it('takes down the failure toast of a step once the same step succeeds on a retry', async () => {
    let answers = 0
    registerEndpoint('/api/admin/blog/b1/workflow', {
      method: 'GET',
      handler: () => ({ collection: 'blog', documentId: 'b1', locale: 'de', state: 'draft', options: [], schedules: [] }),
    })
    registerEndpoint('/api/admin/blog/b1/transitions/publish/schedule', {
      method: 'DELETE',
      handler: () => {
        answers += 1
        if (answers === 1) throw createError({ statusCode: 500, statusMessage: 'down' })
        return { removed: true }
      },
    })
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({ collection: ref(collection), id: 'b1', locale: () => 'de', editor: () => null })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)
    const toasts = useToast()

    await controls?.cancelSchedule('publish')
    await vi.waitFor(() => expect(toasts.items.map((toast) => toast.type)).toEqual(['error']))

    await controls?.cancelSchedule('publish')
    await vi.waitFor(() => expect(toasts.items.map((toast) => [toast.type, toast.message])).toEqual([['success', en['workflow.unscheduled']]]))
    wrapper.unmount()
  })

  it.each([
    ['saves the form first, follows the delivery of the step and reads the entry again', true, false, ['save', 'hold', 'snapshot', 'run', 'sync', 'follow'], false],
    ['asks again with the reason when a step out of the live state cannot save the input', false, true, ['save'], true],
  ])('%s', async (_title, stored, leaves, expected, refused) => {
    registerEndpoint('/api/admin/blog/b2/workflow', {
      method: 'GET',
      handler: () => ({ collection: 'blog', documentId: 'b2', locale: 'de', state: 'draft', options: [], schedules: [] }),
    })
    const versions: unknown[] = []
    registerEndpoint('/api/admin/blog/b2/transitions/publish', {
      method: 'POST',
      handler: (event) => {
        versions.push(getQuery(event).expectedUpdatedAt)
        calls.push('run')
        return { id: 'b2', updatedAt: 60 }
      },
    })
    const calls: string[] = []
    const followed: unknown[] = []
    const editor = boundaryCast<EditorExpose>({
      dirty: true,
      savedStatus: 'draft',
      pageUpdatedAt: 7,
      expectedUpdatedAt: 9,
      workingCopy: { pending: true },
      leavesLive: () => leaves,
      takeRefusal: () => 'Title is missing.',
      currentVersion: () => Promise.resolve(50),
      save: () => { calls.push('save'); return Promise.resolve(stored) },
      snapshotDelivery: () => { calls.push('snapshot'); return Promise.resolve() },
      followDelivery: (record: unknown) => { followed.push(record); calls.push('follow'); return Promise.resolve() },
      reload: () => { calls.push('reload'); return Promise.resolve() },
      sync: () => { calls.push('sync'); return Promise.resolve() },
      holdSaves: async (work: () => Promise<unknown>) => {
        calls.push('hold')
        return work()
      },
    }, 'json')
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({ collection: ref(collection), id: 'b2', locale: () => 'de', editor: () => editor })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)

    controls?.run('publish')
    if (leaves) await controls?.confirmRun('')
    await vi.waitFor(() => expect(calls).toEqual(expected))

    if (refused) {
      expect(controls?.request.value?.refused).toBe('Title is missing.')
      expect(versions).toEqual([])
      await controls?.confirmRun('', true)
      expect(calls).toEqual(['save', 'hold', 'snapshot', 'run', 'reload', 'sync', 'follow'])
    }
    expect(versions).toEqual([refused ? '50' : '7'])
    expect(followed).toEqual([{ id: 'b2', updatedAt: 60 }])
    expect(controls?.request.value).toBeNull()
    wrapper.unmount()
  })

  it('asks for a time with the empty required fields of the stored entry named', async () => {
    registerEndpoint('/api/admin/blog/b3/workflow', {
      method: 'GET',
      handler: () => ({ collection: 'blog', documentId: 'b3', locale: 'de', state: 'draft', schedules: [], options: [{ transition: 'publish', to: 'published', blocked: { code: 'incomplete', details: { locale: 'de', gaps: [{ locale: 'de', paths: ['/title'], total: 1 }], total: 1 } } }] }),
    })
    registerEndpoint('/api/admin/blog/b3', { method: 'GET', handler: () => ({ id: 'b3', updatedAt: 1 }) })
    const withRead = boundaryCast<AdminCollection>({ ...collection, capabilities: { readAny: { method: 'GET', path: '/admin/blog/:id' } }, fields: { title: { type: 'text', label: 'Title', required: true, unique: false } } }, 'json')
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({ collection: ref(withRead), id: 'b3', locale: () => 'de', editor: () => null })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)
    await controls?.reload()

    controls?.schedule('publish')

    await vi.waitFor(() => expect(controls?.request.value?.blocked).toEqual({
      cause: en['workflow.scheduleGaps.locale'].replace('{locale}', 'DE').replace('{places}', 'Title'),
      fix: en['workflow.scheduleGaps.fix'],
    }))
    wrapper.unmount()
  })
})

