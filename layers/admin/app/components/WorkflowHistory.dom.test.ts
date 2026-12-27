import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError } from 'h3'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import WorkflowHistory from './WorkflowHistory.vue'

const collection = boundaryCast<AdminCollection>(
  {
    name: 'pages',
    workflow: { field: 'status', live: 'published', draft: 'draft' },
    workflowHistory: { method: 'GET', path: '/admin/pages/:id/workflow/history' },
  },
  'json',
)

function items(rows: unknown[]) {
  registerEndpoint('/api/admin/pages/p1/workflow/history', {
    method: 'GET',
    handler: () => ({ items: rows, total: rows.length }),
  })
}

async function mount() {
  const wrapper = await mountSuspended(WorkflowHistory, { props: { collection, id: 'p1', locale: 'en', open: true } })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

describe('WorkflowHistory', () => {
  it('shows that nothing happened yet', async () => {
    items([])
    const wrapper = await mount()
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['workflow.historyEmpty']))
  })

  it('lists who took a step and the comment, and names the schedule as the actor of a scheduled run', async () => {
    items([
      {
        id: 'h2',
        transition: 'publish',
        from: 'draft',
        to: 'published',
        actor: { id: null, name: 'schedule' },
        scheduledBy: { id: 'u1', name: 'Alex' },
        comment: null,
        at: 2_000_000_000_000,
      },
      {
        id: 'h1',
        transition: 'unpublish',
        from: 'published',
        to: 'draft',
        actor: { id: 'u2', name: 'Sam' },
        scheduledBy: null,
        comment: 'Outdated figures',
        at: 1_900_000_000_000,
      },
    ])
    const wrapper = await mount()
    await vi.waitFor(() => expect(wrapper.findAll('li')).toHaveLength(2))

    const [first, second] = wrapper.findAll('li')
    expect(first?.text()).toContain('Publish')
    expect(first?.text()).toContain('Schedule (by Alex)')
    expect(second?.text()).toContain('Sam')
    expect(second?.text()).toContain('Outdated figures')
    expect(wrapper.text()).not.toContain('Deleted user')
  })

  it('says the history could not be loaded and offers to try again', async () => {
    let answers = 0
    registerEndpoint('/api/admin/pages/p1/workflow/history', {
      method: 'GET',
      handler: () => {
        answers += 1
        if (answers === 1) throw createError({ statusCode: 500, statusMessage: 'down' })
        return {
          items: [
            {
              id: 'h1',
              transition: 'publish',
              from: 'draft',
              to: 'published',
              actor: { id: 'u2', name: 'Sam' },
              scheduledBy: null,
              comment: null,
              at: 1_900_000_000_000,
            },
          ],
          total: 1,
        }
      },
    })
    const wrapper = await mount()
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['workflow.historyFailed']))
    const retry = wrapper.findAll('button').find((button) => button.text() === en['workflow.historyRetry'])
    expect(retry).toBeDefined()
    await retry?.trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('li')).toHaveLength(1))
    expect(wrapper.text()).not.toContain(en['workflow.historyFailed'])
  })
})
