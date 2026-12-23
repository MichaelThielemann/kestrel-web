import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import ReplicationNoteBody from './ReplicationNoteBody.vue'

describe('the facts of a replication note', () => {
  it('are a kit fact list whose labels keep their contrast on the tinted notice', async () => {
    const body = { lead: 'Behind.', more: [], effects: [], consequences: [], brief: false, facts: [{ label: 'Snapshot', value: 'db.snap', copy: true }, { label: 'Since', value: 'today', copy: false }] }
    const wrapper = await mountSuspended(ReplicationNoteBody, { props: { body } })
    const list = wrapper.get('dl')

    expect(list.classes()).toContain('ui-fact-list')
    expect(list.attributes('data-labels')).toBe('secondary')
    expect(list.findAll('dt').map((term) => term.text())).toEqual(['Snapshot', 'Since'])
    expect(list.findAll('dd').map((value) => value.text().startsWith('db.snap') || value.text() === 'today')).toEqual([true, true])
  })
})
