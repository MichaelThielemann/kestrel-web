import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { plainText } from '../utils/display-text'
import { useWorkflowStatus } from './useWorkflowStatus'

describe('useWorkflowStatus', () => {
  it('says of a status it could not read what failed, what to do and the error id', async () => {
    const unregister = registerEndpoint('/api/admin/pages/p1/workflow', {
      method: 'GET',
      handler: (event) => {
        setResponseStatus(event, 500)
        return { error: 'broken', code: 'INTERNAL' }
      },
    })
    const collection = ref(
      boundaryCast<AdminCollection>(
        { name: 'pages', transitions: [], workflowStatus: { method: 'GET', path: '/admin/pages/:id/workflow' } },
        'json',
      ),
    )
    let read: ReturnType<typeof useWorkflowStatus> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          read = useWorkflowStatus(collection, 'p1', () => 'en')
          return () => h('div')
        },
      }),
    )

    await read?.reload()

    await vi.waitFor(() => expect(read?.failure.value).not.toBeNull())
    const said = plainText(read?.failure.value ?? '')
    expect(said).toContain(en['workflow.statusFailed'])
    expect(said).toContain(`${en['reason.serverError']} ${en['reason.details.editor']}`)
    expect(said).toContain(en['error.idSegment'].split('{')[0])
    wrapper.unmount()
    unregister()
  })
})
