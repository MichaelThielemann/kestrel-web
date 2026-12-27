import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { ViewportMode } from '../utils/preview-viewport'
import BlockPreviewBar from './BlockPreviewBar.vue'

const base = {
  mode: 'desktop' as ViewportMode,
  fit: false,
  width: 1440 as number | 'auto',
  height: 'auto' as number | 'auto',
  shownWidth: 1440 as number | 'auto',
  scalePct: 54,
  canOpenTab: true,
}

const mountBar = (props: Partial<typeof base> = {}) => mountSuspended(BlockPreviewBar, { props: { ...base, ...props } })

describe('BlockPreviewBar', () => {
  it('names the four sizes in text, marks the chosen one and reports a choice', async () => {
    const wrapper = await mountBar({ mode: 'tablet' })
    const items = wrapper.findAll('.ui-btngroup__item')
    expect(items.map((item) => item.text())).toEqual([
      en['preview.device.desktop'],
      en['preview.device.tablet'],
      en['preview.device.mobile'],
      en['preview.device.free'],
    ])
    expect(items.map((item) => item.attributes('aria-pressed'))).toEqual(['false', 'true', 'false', 'false'])

    await items[3]!.trigger('click')
    expect(wrapper.emitted('select-mode')).toEqual([['free']])
  })

  it('draws an icon beside every size', async () => {
    const wrapper = await mountBar()
    expect(wrapper.findAll('.ui-btngroup__item').map((item) => item.find('svg').exists())).toEqual([
      true,
      true,
      true,
      true,
    ])
  })

  it('does not report a click on the size that is already chosen', async () => {
    const wrapper = await mountBar({ mode: 'mobile' })
    await wrapper.findAll('.ui-btngroup__item')[2]!.trigger('click')
    expect(wrapper.emitted('select-mode')).toBeUndefined()
  })

  it('writes the width as a button and the scale as text next to the switch', async () => {
    const wrapper = await mountBar()
    const width = () => wrapper.get('.block-preview-bar__size button')
    const scale = () => wrapper.get('.block-preview-bar__scale').text()
    expect(width().text()).toBe('1440 px')
    expect(width().attributes('aria-label')).toBe(en['preview.setWidthNamed'].replace('{size}', '1440 px'))
    expect(width().classes()).toContain('ui-button--quiet')
    expect(scale()).toBe('·54 %')
    await wrapper.setProps({ shownWidth: 'auto', scalePct: 100 })
    expect(width().text()).toBe(en['preview.auto'])
    expect(scale()).toBe('·100 %')
  })

  it('draws a pencil after the width, as the sign that it can be set', async () => {
    const wrapper = await mountBar()
    const label = wrapper.get('.block-preview-bar__size button .ui-button__label').element
    expect(label.textContent?.trim()).toBe('1440 px')
    expect(label.lastElementChild?.getAttribute('aria-hidden')).toBe('true')
    expect(label.lastElementChild?.tagName.toLowerCase()).toBe('svg')
  })

  it('puts the size fields before the scale, where the width stood', async () => {
    const wrapper = await mountBar({ mode: 'free' })
    const parts = [...wrapper.get('.block-preview-bar__row').element.children].map((part) =>
      part.className.split(' ').pop(),
    )
    expect(parts.slice(1)).toEqual(['block-preview-bar__dims', 'block-preview-bar__size', 'block-preview-bar__tools'])
  })

  it('asks for the free size from the width and puts the focus into the width field with its content selected', async () => {
    const chosen: string[] = []
    const wrapper = await mountSuspended(BlockPreviewBar, {
      attachTo: document.body,
      props: {
        ...base,
        mode: null,
        fit: true,
        onSelectMode: (mode: ViewportMode) => {
          chosen.push(mode)
          void wrapper.setProps({ mode, fit: false, width: 1280 })
        },
      },
    })
    const select = vi.spyOn(HTMLInputElement.prototype, 'select')

    await wrapper.get('.block-preview-bar__size button').trigger('click')
    await flushPromises()

    const field = wrapper.get(`input[aria-label="${en['preview.width']}"]`).element
    expect(chosen).toEqual(['free'])
    expect(document.activeElement).toBe(field)
    expect(field).toHaveProperty('value', '1280')
    expect(select.mock.contexts).toEqual([field])
    select.mockRestore()
    wrapper.unmount()
  })

  it('leaves the focus where it is when the free size is chosen in the switch', async () => {
    const wrapper = await mountSuspended(BlockPreviewBar, {
      attachTo: document.body,
      props: { ...base, onSelectMode: (mode: ViewportMode) => void wrapper.setProps({ mode, width: 1000 }) },
    })
    const free = wrapper.findAll('.ui-btngroup__item')[3]!
    if (!(free.element instanceof HTMLElement)) throw new Error('expected an element')
    free.element.focus()

    await free.trigger('click')
    await flushPromises()

    expect(document.activeElement).toBe(free.element)
    wrapper.unmount()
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
    expect(wrapper.get('.block-preview-bar__size').text()).toBe('·54 %')
    expect(wrapper.find('.block-preview-bar__size button').exists()).toBe(false)
  })
})

describe('BlockPreviewBar and a typed size it cannot take as it is', () => {
  const type = async (input: HTMLInputElement, text: string) => {
    input.value = text
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
    input.dispatchEvent(new FocusEvent('blur'))
    await flushPromises()
  }

  it('says what a size beyond the limits was limited to', async () => {
    const wrapper = await mountBar({ mode: 'free' })
    const [width] = wrapper.findAll<HTMLInputElement>('.block-preview-bar__dim')
    await type(width!.element, '99999')
    expect(wrapper.text()).toMatch(/Width: Limited to \d+, possible are \d+ to \d+\./)
  })

  it('announces a limit through a status that is there beforehand', async () => {
    const wrapper = await mountBar({ mode: 'free' })
    const status = wrapper.get('[role="status"].ui-live-status')
    const [width] = wrapper.findAll<HTMLInputElement>('.block-preview-bar__dim')
    await type(width!.element, '99999')
    expect(status.text()).toContain('Width: Limited to')
    expect(wrapper.get('.block-preview-bar__message').attributes('role')).toBeUndefined()
  })

  it('names both sides while neither can be read', async () => {
    const wrapper = await mountBar({ mode: 'free' })
    const [width, height] = wrapper.findAll<HTMLInputElement>('.block-preview-bar__dim')
    await type(width!.element, 'abc')
    await type(height!.element, 'def')
    const said = wrapper
      .findAll('.block-preview-bar__message')
      .map((line) => line.text())
      .join(' ')
    expect(said).toContain(`${en['preview.width']}: `)
    expect(said).toContain(`${en['preview.height']}: `)
    expect(height!.element.getAttribute('aria-describedby')).toBeTruthy()
  })
})
