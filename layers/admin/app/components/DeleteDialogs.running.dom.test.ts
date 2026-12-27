import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { TrashDialogState } from '../utils/trash-dialog'
import { removalState } from '../utils/media-removal'
import CollectionDeleteDialog from './CollectionDeleteDialog.vue'
import CollectionTrashDialog from './CollectionTrashDialog.vue'
import MediaDeleteDialog from './MediaDeleteDialog.vue'

const title = () => document.body.querySelector('.ui-dialog__title')?.textContent
const primary = () =>
  Array.from(document.body.querySelectorAll('.ui-dialog__footer button')).at(-1)?.textContent?.trim()

async function asksThenRuns(wrapper: VueWrapper, running: () => Promise<void>): Promise<void> {
  onTestFinished(() => wrapper.unmount())
  const asked = await vi.waitFor(() => {
    const shown = title()
    if (!shown) throw new Error('no dialog title yet')
    return shown
  })
  await running()
  await vi.waitFor(() => expect(primary()).toBe(en['list.deleteRunning']))
  expect(title()).toBe(asked)
}

describe('a delete dialog while it deletes', () => {
  it('keeps the entry in the title', async () => {
    const report = {
      count: 1,
      blocked: [],
      broken: [],
      unknown: [],
      undecided: false,
      checked: true,
      verifiable: true,
      order: [],
    }
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, name: 'Summer party', report },
      attachTo: document.body,
    })

    await asksThenRuns(wrapper, () => wrapper.setProps({ busy: true }))
  })

  it('keeps the entry in the title when it deletes from the trash', async () => {
    const state: TrashDialogState = {
      mode: 'purge',
      rows: [{ id: 'a', name: 'Summer party', locales: [] }],
      total: 1,
      attempted: 0,
      restored: 0,
      offline: null,
      progress: null,
      stoppable: false,
      outcome: null,
      problems: [],
      gaps: null,
      unoffered: null,
      undeclared: null,
      replaced: null,
      emptyNote: false,
      startFailure: null,
      finished: false,
      checking: false,
      unverified: false,
      used: [],
      offered: false,
      more: null,
    }
    const wrapper = await mountSuspended(CollectionTrashDialog, {
      props: { state, busy: false },
      attachTo: document.body,
    })

    await asksThenRuns(wrapper, () => wrapper.setProps({ busy: true }))
  })

  it('keeps the files in the title', async () => {
    const wrapper = await mountSuspended(MediaDeleteDialog, { props: { state: null }, attachTo: document.body })
    await wrapper.setProps({ state: removalState('trash', { files: 2 }) })

    await asksThenRuns(wrapper, () => wrapper.setProps({ busy: true }))
  })
})
