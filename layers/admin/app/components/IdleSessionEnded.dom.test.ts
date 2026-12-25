import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import { useIdleSessionEnded } from '../composables/useIdleSession'
import IdleSessionEnded from './IdleSessionEnded.vue'

describe('IdleSessionEnded', () => {
  afterEach(() => {
    useIdleSessionEnded().value = false
  })

  it('shows nothing while the session lives', async () => {
    const wrapper = await mountSuspended(IdleSessionEnded)
    expect(wrapper.find('.idle-session-ended').exists()).toBe(false)
  })

  it('keeps the ended session in view with the sign-in link once the notice is closed', async () => {
    useIdleSessionEnded().value = true
    const wrapper = await mountSuspended(IdleSessionEnded)
    expect(wrapper.find('[role="alert"]').text()).toContain(en['session.idle.endedNotice'])
    expect(wrapper.find('.fix-line').text()).toContain(en['session.idle.endedFix'])
    expect(wrapper.find('.ui-alert--band').exists()).toBe(true)
    const link = wrapper.find('a')
    expect(link.attributes('href')).toBe('/admin/login')
    expect(link.attributes('target')).toBe('_blank')
  })
})
