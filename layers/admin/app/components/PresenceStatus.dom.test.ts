import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import PresenceStatus from './PresenceStatus.vue'
import PresenceNote from './PresenceNote.vue'

describe('PresenceStatus', () => {
  it('shows nothing while nobody else has the record open', async () => {
    const wrapper = await mountSuspended(PresenceStatus, { props: { names: [], collection: 'pages' } })
    expect(wrapper.find('.presence-status').exists()).toBe(false)
    expect(wrapper.text()).toBe('')
  })

  it('names one other person editing a page', async () => {
    const wrapper = await mountSuspended(PresenceStatus, { props: { names: ['Ada'], collection: 'pages' } })
    expect(wrapper.get('.presence-status').text()).toBe('Ada is editing this page')
    expect(wrapper.get('[role="status"]').text()).toBe('Ada is editing this page')
  })

  it('lists several people editing an entry of another collection', async () => {
    const wrapper = await mountSuspended(PresenceStatus, { props: { names: ['Ada', 'Ben', 'Cleo'], collection: 'news' } })
    expect(wrapper.get('.presence-status').text()).toBe('Ada, Ben, and Cleo are editing this entry')
  })
})

describe('PresenceNote', () => {
  it('names the people present as a warning sentence, and is absent without any', async () => {
    const named = await mountSuspended(PresenceNote, { props: { names: ['Ada', 'Ben'], collection: 'pages' } })
    expect(named.get('.presence-note').text()).toBe('Ada and Ben are editing this page.')
    const empty = await mountSuspended(PresenceNote, { props: { names: [], collection: 'pages' } })
    expect(empty.find('.presence-note').exists()).toBe(false)
  })
})
