import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import { removalState } from '../utils/media-removal'
import MediaDeleteDialog from './MediaDeleteDialog.vue'

describe('MediaDeleteDialog with one error id for several failed files', () => {
  it('names the id as a line of its own with its copy button, without brackets after the sentence', async () => {
    const failures = ['a', 'b'].map((id) => ({ id, name: `${id}.jpg`, reason: 'no' }))
    const state = removalState('trash', { files: 2, failures, sharedRequestId: 'abc123', finished: true, outcome: { done: 0, total: 2 } })
    const wrapper = await mountSuspended(MediaDeleteDialog, { props: { state: null } })
    onTestFinished(() => wrapper.unmount())
    await wrapper.setProps({ state })

    const line = await vi.waitFor(() => {
      const found = document.body.querySelector('.media-remove__error-id')
      if (!found) throw new Error('no error id line')
      return found
    })
    expect(line.textContent?.trim()).toBe(en['error.idSegment'].replace('{id}', 'abc123'))
    expect(line.querySelector('button')).not.toBeNull()
    expect(document.body.querySelector('.ui-alert')?.textContent).not.toContain('(')
  })
})
