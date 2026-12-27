import { ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'
import FieldTimeZone from './TimeZone.vue'

const SITE_ZONE = 'Europe/Berlin'

function mountZone(
  props: { modelValue?: string | null; required?: boolean; error?: string | null } = {},
  provide: Record<symbol, unknown> = {},
) {
  const field = boundaryCast<FieldDef>({ type: 'timeZone', label: 'Zone', required: props.required ?? false }, 'json')
  return mountSuspended(FieldTimeZone, {
    attachTo: document.body,
    props: { field, name: 'Zone', locale: 'en', modelValue: props.modelValue ?? null, error: props.error ?? null },
    global: { provide },
  })
}

describe('field/TimeZone', () => {
  afterEach(() => {
    useRuntimeConfig().public.kestrelTimeZone = SITE_ZONE
    vi.restoreAllMocks()
  })

  it('shows the site time zone by its name, marked as the default, for null', async () => {
    useRuntimeConfig().public.kestrelTimeZone = SITE_ZONE
    const wrapper = await mountZone()
    expect(wrapper.get('[role="combobox"]').text()).toMatch(/^Europe\/Berlin\s*Default$/)
    wrapper.unmount()
  })

  it('says that a site without a time zone uses its default', async () => {
    useRuntimeConfig().public.kestrelTimeZone = ''
    const wrapper = await mountZone()
    expect(wrapper.get('[role="combobox"]').text()).toBe('Site default')
    wrapper.unmount()
  })

  it('names the site time zone and its default to a reader who may not change the record', async () => {
    useRuntimeConfig().public.kestrelTimeZone = SITE_ZONE
    const wrapper = await mountZone({}, { [viewOnlyKey as symbol]: ref(true) })
    expect(wrapper.get('input').element.value).toBe('Europe/Berlin · Default')
    wrapper.unmount()
  })

  it('shows a chosen zone with spaces for underscores and its offset', async () => {
    const wrapper = await mountZone({ modelValue: 'America/New_York' })
    const trigger = wrapper.get('[role="combobox"]')
    expect(trigger.text()).toContain('America/New York')
    expect(trigger.text()).toMatch(/UTC[-+]0\d:00/)
    wrapper.unmount()
  })

  it('offers no default entry and a prompt when the field is required and empty', async () => {
    const wrapper = await mountZone({ required: true })
    expect(wrapper.get('[role="combobox"]').text()).toBe('Choose…')
    wrapper.unmount()
  })

  it('names a stored zone this browser does not know and warns about it', async () => {
    const wrapper = await mountZone({ modelValue: 'Mars/Olympus_Mons' })
    expect(wrapper.get('[role="combobox"]').text()).toContain('Mars/Olympus Mons')
    expect(wrapper.get('.ui-field__warning').text()).toContain('Mars/Olympus_Mons')
    wrapper.unmount()
  })

  it('shows a read-only text for a reader who may not change the record', async () => {
    const wrapper = await mountZone({ modelValue: 'Asia/Tokyo' }, { [viewOnlyKey as symbol]: ref(true) })
    expect(wrapper.find('[role="combobox"]').exists()).toBe(false)
    expect(wrapper.get('input').element.value).toBe('Asia/Tokyo')
    expect(wrapper.get('input').attributes('readonly')).toBeDefined()
    wrapper.unmount()
  })
})
