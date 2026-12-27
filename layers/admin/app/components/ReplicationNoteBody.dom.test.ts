import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import ReplicationNoteBody from './ReplicationNoteBody.vue'

describe('the facts of a replication note', () => {
  it('are a kit fact list whose labels keep their contrast on the tinted notice', async () => {
    const body = {
      lead: 'Behind.',
      more: [],
      effects: [],
      consequences: [],
      brief: false,
      facts: [
        { label: 'Snapshot', value: 'db.snap', copy: true },
        { label: 'Since', value: 'today', copy: false },
      ],
    }
    const wrapper = await mountSuspended(ReplicationNoteBody, { props: { body } })
    const list = wrapper.get('dl')

    expect(list.classes()).toContain('ui-fact-list')
    expect(list.attributes('data-labels')).toBe('secondary')
    expect(list.findAll('dt').map((term) => term.text())).toEqual(['Snapshot', 'Since'])
    expect(list.findAll('dd').map((value) => value.text().startsWith('db.snap') || value.text() === 'today')).toEqual([
      true,
      true,
    ])
  })
})

describe('a replication note with a guide and what following it loses', () => {
  const body = {
    lead: 'Two servers.',
    more: ['One is newer.'],
    effects: [],
    facts: [],
    brief: false,
    consequences: ['Restoring replaces the database.'],
    procedure: { title: 'Restore', name: 'Command', lists: [{ steps: [{ text: 'Stop the server.' }] }] },
  }

  it('says it in the guide, before the first step, and not at rest', async () => {
    const wrapper = await mountSuspended(ReplicationNoteBody, { props: { body } })
    const guide = wrapper.get('.replication-body__steps-box').text()

    expect(guide.indexOf('Restoring replaces the database.')).toBeGreaterThanOrEqual(0)
    expect(guide.indexOf('Restoring replaces the database.')).toBeLessThan(guide.indexOf('Stop the server.'))
    expect(wrapper.text().split('Restoring replaces the database.')).toHaveLength(2)
  })

  it('says it with the note where there is no guide', async () => {
    const wrapper = await mountSuspended(ReplicationNoteBody, { props: { body: { ...body, procedure: undefined } } })

    expect(wrapper.text()).toContain('Restoring replaces the database.')
  })

  it('sets the first sentence apart where it stands among other notes, and only there', async () => {
    const among = await mountSuspended(ReplicationNoteBody, { props: { body, among: true } })
    const alone = await mountSuspended(ReplicationNoteBody, { props: { body } })

    expect(
      among
        .findAll('.replication-body__title')
        .filter((part) => part.element.closest('.replication-note__summary'))
        .map((part) => part.text()),
    ).toEqual(['Two servers.'])
    expect(alone.find('.replication-note__summary .replication-body__title').exists()).toBe(false)
  })
})
