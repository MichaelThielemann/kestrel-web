import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { LimitPlace } from '../composables/useEditFormValidation'
import EditorLimitNotice from './EditorLimitNotice.vue'

const place: LimitPlace = { key: 'title', where: 'Title', message: 'Too long', kind: 'limit', blocking: false }

describe('EditorLimitNotice', () => {
  it('says that the last limit is cleared as soon as it is, for six seconds', async () => {
    vi.useFakeTimers()
    onTestFinished(() => { vi.useRealTimers() })
    const wrapper = await mountSuspended(EditorLimitNotice, { props: { places: [place], blocked: false } })
    expect(wrapper.text()).not.toContain(en['editor.limit.cleared'])
    await wrapper.setProps({ places: [] })
    expect(wrapper.text()).toContain(en['editor.limit.cleared'])
    await vi.advanceTimersByTimeAsync(5999)
    expect(wrapper.text()).toContain(en['editor.limit.cleared'])
    await vi.advanceTimersByTimeAsync(1)
    expect(wrapper.text()).not.toContain(en['editor.limit.cleared'])
    wrapper.unmount()
  })
})
