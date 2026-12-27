import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import CollectionListBulkBar from './CollectionListBulkBar.vue'

describe('CollectionListBulkBar', () => {
  it('offers publish and unpublish as the live flag, not as status literals', async () => {
    const wrapper = await mountSuspended(CollectionListBulkBar, {
      props: { count: 2, hasWorkflow: true, canUpdate: true, canDelete: true, busy: false },
    })

    const buttons = wrapper.findAll('button')
    const publish = buttons.find((b) => b.text() === en['list.bulkPublish'])
    const unpublish = buttons.find((b) => b.text() === en['list.bulkUnpublish'])

    await publish?.trigger('click')
    await unpublish?.trigger('click')

    expect(wrapper.emitted('setStatus')).toEqual([[true], [false]])
    wrapper.unmount()
  })

  it('gives every bulk action its icon next to the label', async () => {
    const wrapper = await mountSuspended(CollectionListBulkBar, {
      props: { count: 2, hasWorkflow: true, canUpdate: true, canDelete: true, busy: false },
    })

    const iconOf = (label: string) =>
      wrapper
        .findAll('button')
        .find((b) => b.text() === label)
        ?.get('.ui-icon')
        .attributes('data-icon')
    expect(iconOf(en['list.bulkPublish'])).toBe('upload')
    expect(iconOf(en['list.bulkUnpublish'])).toBe('globe-off')
    expect(iconOf(en['list.bulkDelete'])).toBe('trash')
    wrapper.unmount()
  })

  it('offers no status actions for a collection without a workflow', async () => {
    const wrapper = await mountSuspended(CollectionListBulkBar, {
      props: { count: 2, hasWorkflow: false, canUpdate: true, canDelete: true, busy: false },
    })

    const labels = wrapper.findAll('button').map((b) => b.text())
    expect(labels).not.toContain(en['list.bulkPublish'])
    expect(labels).not.toContain(en['list.bulkUnpublish'])
    expect(labels).toContain(en['list.bulkDelete'])
    wrapper.unmount()
  })

  it('offers no publish or unpublish without the update capability, even with a workflow', async () => {
    const wrapper = await mountSuspended(CollectionListBulkBar, {
      props: { count: 2, hasWorkflow: true, canUpdate: false, canDelete: true, busy: false },
    })

    const labels = wrapper.findAll('button').map((b) => b.text())
    expect(labels).not.toContain(en['list.bulkPublish'])
    expect(labels).not.toContain(en['list.bulkUnpublish'])
    wrapper.unmount()
  })

  it('locks every change of the entries and says why once, but not the choice of them', async () => {
    const locked = { message: 'The version is hidden.', fix: 'Grant the field.' }
    const wrapper = await mountSuspended(CollectionListBulkBar, {
      props: { count: 2, hasWorkflow: true, canUpdate: true, canDelete: true, busy: false, locked },
    })
    const off = (label: string) =>
      wrapper
        .findAll('button')
        .find((b) => b.text() === label)
        ?.attributes('disabled') !== undefined
    expect([en['list.bulkPublish'], en['list.bulkUnpublish'], en['list.bulkDelete']].map(off)).toEqual([
      true,
      true,
      true,
    ])
    expect(wrapper.findAll('.ui-message-lines__message').map((line) => line.text())).toEqual([locked.message])
    expect(wrapper.text()).toContain(locked.fix)
    expect(
      wrapper
        .get(`[aria-label="${en['list.clearSelection']}"], [title="${en['list.clearSelection']}"]`)
        .attributes('disabled'),
    ).toBeUndefined()
    wrapper.unmount()
  })

  it('offers no delete without the delete capability', async () => {
    const wrapper = await mountSuspended(CollectionListBulkBar, {
      props: { count: 2, hasWorkflow: true, canUpdate: true, canDelete: false, busy: false },
    })

    const labels = wrapper.findAll('button').map((b) => b.text())
    expect(labels).not.toContain(en['list.bulkDelete'])
    wrapper.unmount()
  })

  it('shows every step of a workflow defined by the project that the caller may run, whatever the update permission', async () => {
    const run = { method: 'POST' as const, path: '/x' }
    const steps = [
      {
        transition: { name: 'publish', from: ['draft'], to: 'published', comment: 'none' as const, run },
        label: 'Publish',
        toLive: true,
      },
      {
        transition: { name: 'unpublish', from: ['published'], to: 'draft', comment: 'required' as const, run },
        label: 'Take back',
        toLive: false,
        offLive: true,
      },
      {
        transition: { name: 'review', from: ['draft'], to: 'review', comment: 'none' as const, run },
        label: 'Mark as done',
        toLive: false,
        offLive: false,
      },
    ]
    const wrapper = await mountSuspended(CollectionListBulkBar, {
      props: { count: 2, hasWorkflow: true, canUpdate: false, canDelete: false, busy: false, steps },
    })

    const labels = wrapper
      .findAll('button')
      .map((b) => b.text())
      .filter((text) => text !== '')
    expect(labels).toEqual(['Publish', 'Take back', 'Mark as done'])
    expect(
      wrapper
        .findAll('.ui-icon')
        .map((icon) => icon.attributes('data-icon'))
        .slice(0, 3),
    ).toEqual(['upload', 'globe-off', 'check'])
    await wrapper.findAll('button')[1]?.trigger('click')
    expect(wrapper.emitted('step')).toEqual([['unpublish']])
    wrapper.unmount()
  })
})
