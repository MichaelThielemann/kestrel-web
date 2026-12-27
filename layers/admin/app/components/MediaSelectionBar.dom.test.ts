import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import MediaSelectionBar from './MediaSelectionBar.vue'

describe('MediaSelectionBar', () => {
  it('puts the details and moving first, so that a narrow bar folds choosing the page before them', async () => {
    const wrapper = await mountSuspended(MediaSelectionBar, {
      props: { label: '1 file', pageCount: 3, allSelected: false, canMove: true, canDelete: true, canDetails: true },
    })
    expect(wrapper.findAll('[data-bulk-key]').map((button) => button.attributes('data-bulk-key'))).toEqual([
      'details',
      'move',
      'select-page',
      'delete',
    ])
    wrapper.unmount()
  })

  it('gives choosing the page the icon that choosing every file has', async () => {
    const wrapper = await mountSuspended(MediaSelectionBar, {
      props: { label: '1 file', pageCount: 3, allSelected: false, canDelete: false },
    })
    expect(wrapper.get('[data-bulk-key="select-page"] .ui-icon').attributes('data-icon')).toBe('check')
    wrapper.unmount()
  })
})
