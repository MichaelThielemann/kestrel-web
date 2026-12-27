import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { ScheduleView } from '../utils/workflow-transitions'
import WorkflowSchedules from './WorkflowSchedules.vue'

const pending: ScheduleView = {
  id: 's1',
  transition: 'publish',
  at: 2_000_000_000_000,
  by: { id: 'u1', name: 'Alex' },
  createdAt: 1,
  state: 'pending',
  blocked: null,
}
const missed: ScheduleView = {
  id: 's2',
  transition: 'unpublish',
  at: 1_900_000_000_000,
  by: { id: 'u1', name: 'Alex' },
  createdAt: 1,
  state: 'missed',
  blocked: { code: 'state' },
}

async function mount(schedules: ScheduleView[], extra: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(WorkflowSchedules, {
    props: {
      schedules,
      actionOf: (name: string) => (name === 'publish' ? 'Publish' : 'Unpublish'),
      canCancel: () => true,
      busy: false,
      ...extra,
    },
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
    expect(wrapper.text()).toContain('scheduled by Alex')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('cancel')).toEqual([['publish']])
  })

  it('shows a schedule that was not carried out as a warning with its reason, what to do about it and a way to remove it', async () => {
    const wrapper = await mount([missed])
    expect(wrapper.get('[role="alert"]').text()).toMatch(/Not run: “Unpublish” was scheduled for /)
    expect(wrapper.get('.ui-failure-lines__cause').text()).toBe('The status of the entry did not allow this step.')
    expect(wrapper.get('.fix-line').text()).toBe('Fix: Schedule again if needed.')
    expect(wrapper.get('button').text()).toBe(en['workflow.missedRemove'])
  })

  it('names the language of an entry that has translations where its version is gone', async () => {
    const wrapper = await mount([{ ...missed, blocked: { code: 'gone' } }], { locale: 'fr' })
    expect(wrapper.get('.ui-failure-lines').text()).toBe('The entry or its FR version no longer existed.')
  })

  it('hides the cancel button from a person who may not cancel the step', async () => {
    const wrapper = await mount([pending], { canCancel: () => false })
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('warns when the status of the workflow could not be read, with what was said about it', async () => {
    const wrapper = await mount([], {
      failure: { message: en['workflow.statusFailed'], fix: en['workflow.statusFailed.fix'] },
    })
    expect(wrapper.text()).toContain(en['workflow.statusFailed'])
    expect(wrapper.get('.fix-line').text()).toBe(`${en['fix.label']}: ${en['workflow.statusFailed.fix']}`)
  })
})
