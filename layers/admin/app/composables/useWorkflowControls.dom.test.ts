import { defineComponent, ref } from 'vue'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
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
})
