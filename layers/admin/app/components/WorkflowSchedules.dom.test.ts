import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { ScheduleView } from '../utils/workflow-transitions'
import WorkflowSchedules from './WorkflowSchedules.vue'

const pending: ScheduleView = { id: 's1', transition: 'publish', at: 2_000_000_000_000, by: { id: 'u1', name: 'Alex' }, createdAt: 1, state: 'pending', blocked: null }
const missed: ScheduleView = { id: 's2', transition: 'unpublish', at: 1_900_000_000_000, by: { id: 'u1', name: 'Alex' }, createdAt: 1, state: 'missed', blocked: { code: 'state' } }

async function mount(schedules: ScheduleView[], extra: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(WorkflowSchedules, {
    props: { schedules, actionOf: (name: string) => (name === 'publish' ? 'Publish' : 'Unpublish'), canCancel: () => true, busy: false, ...extra },
  })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

describe('WorkflowSchedules', () => {
  it('renders nothing when nothing is scheduled', async () => {
    const wrapper = await mount([])
    expect(wrapper.find('ul').exists()).toBe(false)
  })

  it('names the step, the time and who planned it, and lets the plan be cancelled', async () => {
    const wrapper = await mount([pending])
    expect(wrapper.text()).toContain('Scheduled: Publish')
    expect(wrapper.text()).toContain('planned by Alex')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('cancel')).toEqual([['publish']])
  })

  it('shows a schedule that was not carried out as a warning with its reason and a way to remove it', async () => {
    const wrapper = await mount([missed])
    expect(wrapper.get('[role="alert"]').text()).toContain('Not carried out: “Unpublish”')
    expect(wrapper.text()).toContain(en['workflow.blocked.state'])
    expect(wrapper.get('button').text()).toBe(en['workflow.missedRemove'])
  })

  it('hides the cancel button from a person who may not cancel the step', async () => {
    const wrapper = await mount([pending], { canCancel: () => false })
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('warns when the status of the workflow could not be read', async () => {
    const wrapper = await mount([], { failed: true })
    expect(wrapper.text()).toContain(en['workflow.statusFailed'])
  })
})
