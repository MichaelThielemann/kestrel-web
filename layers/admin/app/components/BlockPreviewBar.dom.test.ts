import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { ViewportMode } from '../utils/preview-viewport'
import BlockPreviewBar from './BlockPreviewBar.vue'

const base = { mode: 'desktop' as ViewportMode, fit: false, width: 1440 as number | 'auto', height: 'auto' as number | 'auto', shownWidth: 1440 as number | 'auto', scalePct: 54, canOpenTab: true }

const mountBar = (props: Partial<typeof base> = {}) => mountSuspended(BlockPreviewBar, { props: { ...base, ...props } })

describe('BlockPreviewBar', () => {
  it('names the four sizes in text, marks the chosen one and reports a choice', async () => {
    const wrapper = await mountBar({ mode: 'tablet' })
    const items = wrapper.findAll('.ui-btngroup__item')
    expect(items.map((item) => item.text())).toEqual([en['preview.device.desktop'], en['preview.device.tablet'], en['preview.device.mobile'], en['preview.device.free']])
    expect(items.map((item) => item.attributes('aria-pressed'))).toEqual(['false', 'true', 'false', 'false'])

    await items[3]!.trigger('click')
    expect(wrapper.emitted('select-mode')).toEqual([['free']])
  })

  it('draws an icon beside every size', async () => {
    const wrapper = await mountBar()
    expect(wrapper.findAll('.ui-btngroup__item').map((item) => item.find('svg').exists())).toEqual([true, true, true, true])
  })

  it('does not report a click on the size that is already chosen', async () => {
    const wrapper = await mountBar({ mode: 'mobile' })
    await wrapper.findAll('.ui-btngroup__item')[2]!.trigger('click')
    expect(wrapper.emitted('select-mode')).toBeUndefined()
  })

  it('writes the width and the scale next to the switch', async () => {
    const wrapper = await mountBar()
    expect(wrapper.get('.block-preview-bar__size').text()).toBe('1440 px · 54 %')
    await wrapper.setProps({ shownWidth: 'auto', scalePct: 100 })
    expect(wrapper.get('.block-preview-bar__size').text()).toBe(`${en['preview.auto']} · 100 %`)
  })

  it('offers the width and height fields only for the free size and reports an entry', async () => {
    const wrapper = await mountBar()
    expect(wrapper.find('.block-preview-bar__dims').exists()).toBe(false)

    await wrapper.setProps({ mode: 'free', width: 1000 })
    const fields = wrapper.findAll('.block-preview-bar__dims input')
    expect(fields).toHaveLength(2)
    expect(wrapper.get(`input[aria-label="${en['preview.width']}"]`).element).toHaveProperty('value', '1000')
    await fields[1]!.setValue('800')
    await fields[1]!.trigger('change')
    expect(wrapper.emitted('commit-dim')?.[0]?.[0]).toBe('h')
  })

  it('keeps fitting, reloading and opening in a tab, and shows the fit as pressed', async () => {
    const wrapper = await mountBar({ fit: true })
    const fit = wrapper.get(`button[aria-label="${en['preview.fit']}"]`)
    expect(fit.attributes('aria-pressed')).toBe('true')
    await fit.trigger('click')
    await wrapper.get(`button[aria-label="${en['preview.refresh']}"]`).trigger('click')
    await wrapper.get(`button[aria-label="${en['editor.previewUnsaved']}"]`).trigger('click')
    expect(wrapper.emitted('fit')).toHaveLength(1)
    expect(wrapper.emitted('refresh')).toHaveLength(1)
    expect(wrapper.emitted('open-tab')).toHaveLength(1)

    await wrapper.setProps({ canOpenTab: false })
    expect(wrapper.find(`button[aria-label="${en['editor.previewUnsaved']}"]`).exists()).toBe(false)
  })

  it('writes only the scale beside the size fields of the free mode, which already show the size', async () => {
    const wrapper = await mountSuspended(BlockPreviewBar, { props: { ...base, mode: 'free' } })
    expect(wrapper.get('.block-preview-bar__size').text()).toBe('54 %')
  })
})
