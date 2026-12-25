import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import MediaSelectionBar from './MediaSelectionBar.vue'

describe('MediaSelectionBar', () => {
  it('puts the details first, so a narrow bar keeps them in view and folds select all instead', async () => {
    const wrapper = await mountSuspended(MediaSelectionBar, { props: { label: '1 file', pageCount: 3, allSelected: false, canDelete: true, canDetails: true } })
    expect(wrapper.findAll('[data-bulk-key]').map((button) => button.attributes('data-bulk-key'))).toEqual(['details', 'select-page', 'delete'])
    wrapper.unmount()
  })
})
