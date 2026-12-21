import { ref } from 'vue'
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'
import DateZone from './DateZone.vue'

function mountZone(props: { modelValue: string | null; required?: boolean; keeps?: boolean }, viewOnly = false) {
  return mountSuspended(DateZone, {
    attachTo: document.body,
    props: { label: 'Zone (for Starts)', hint: 'A hint.', siteZone: 'Europe/Berlin', ...props },
    global: { provide: { [viewOnlyKey as symbol]: ref(viewOnly) } },
  })
}

describe('field/DateZone', () => {
  it('is a labelled combobox with its hint', async () => {
    const wrapper = await mountZone({ modelValue: 'Asia/Tokyo' })
    expect(wrapper.get('label').text()).toContain('Zone (for Starts)')
    expect(wrapper.get('[role="combobox"]').text()).toContain('Asia/Tokyo')
    expect(wrapper.text()).toContain('A hint.')
    wrapper.unmount()
  })

  it('shows the zone as read-only text, not a disabled control, for an account that may only read', async () => {
    const wrapper = await mountZone({ modelValue: 'Asia/Tokyo' }, true)
    expect(wrapper.find('[role="combobox"]').exists()).toBe(false)
    const input = wrapper.get('input')
    expect((input.element as HTMLInputElement).value).toBe('Asia/Tokyo · UTC+09:00')
    expect(input.attributes('readonly')).toBeDefined()
    wrapper.unmount()
  })

  it('shows the site zone with its offset for null in the read-only text', async () => {
    const wrapper = await mountZone({ modelValue: null }, true)
    expect((wrapper.get('input').element as HTMLInputElement).value).toMatch(/^Europe\/Berlin · UTC\+0[12]:00$/)
    wrapper.unmount()
  })

  it('warns once that a stored time is kept until the required zone is chosen', async () => {
    const wrapper = await mountZone({ modelValue: null, required: true, keeps: true })
    expect(wrapper.get('.ui-field__warning').text()).toBe('The stored point in time is kept; choose the time zone first.')
    await wrapper.setProps({ keeps: false })
    expect(wrapper.get('.ui-field__warning').text()).toBe('Choose the time zone first.')
    wrapper.unmount()
  })

  it('does not offer the site zone and asks for a choice when the zone is required and empty', async () => {
    const wrapper = await mountZone({ modelValue: null, required: true })
    expect(wrapper.get('[role="combobox"]').text()).toContain('Choose a time zone')
    wrapper.unmount()
  })
})
