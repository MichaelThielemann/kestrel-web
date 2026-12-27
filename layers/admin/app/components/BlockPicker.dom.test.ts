import { mountSuspended } from '@nuxt/test-utils/runtime'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import BlockPicker from './BlockPicker.vue'
import BlockPickerDetails from './BlockPickerDetails.vue'

const heroBlock: SerializedBlock = { name: 'hero', label: 'Hero', fields: {} }

class ResizeObserverStub implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

describe('BlockPicker', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('opens the block info popover outside its scroll container and toggles the trigger attributes', async () => {
    const wrapper = await mountSuspended(BlockPicker, { props: { open: true, types: [heroBlock], lang: 'en' } })

    const scrollContainer = document.body.querySelector('.block-picker__body')
    const trigger = document.body.querySelector('.block-picker-item__info')
    expect(scrollContainer).toBeTruthy()
    expect(trigger).toBeTruthy()
    expect(trigger?.getAttribute('aria-expanded')).toBe('false')
    expect(trigger?.getAttribute('aria-controls')).toBeNull()

    trigger?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    await nextTick()

    expect(trigger?.getAttribute('aria-expanded')).toBe('true')
    const controlsId = trigger?.getAttribute('aria-controls')
    expect(controlsId).toBeTruthy()

    const popover = controlsId ? document.getElementById(controlsId) : null
    expect(popover).toBeTruthy()
    expect(popover?.getAttribute('role')).toBe('dialog')
    expect(scrollContainer?.contains(popover)).toBe(false)

    wrapper.unmount()
  })

  it('writes the width and height of an image size in the details so that they do not break apart', async () => {
    const sized: SerializedBlock = {
      ...heroBlock,
      imageSizes: [{ name: 'banner', width: 800, height: 200, fit: 'cover', format: 'webp', quality: 80 }],
    }
    const wrapper = await mountSuspended(BlockPickerDetails, { props: { type: sized, lang: 'en' } })
    expect(wrapper.text()).toContain('800\u00a0×\u00a0200')
    wrapper.unmount()
  })

  it('renders a single favorite as its own tile in the large view', async () => {
    localStorage.setItem('kestrel.blockPicker.view', 'large')
    localStorage.setItem('kestrel.blockPicker.favorites', JSON.stringify(['hero']))

    const wrapper = await mountSuspended(BlockPicker, { props: { open: true, types: [heroBlock], lang: 'en' } })

    const favoritesGrid = document.body.querySelector('.block-picker__grid--large')
    expect(favoritesGrid).toBeTruthy()
    expect(favoritesGrid?.querySelectorAll('.block-picker-item')).toHaveLength(1)

    wrapper.unmount()
    localStorage.removeItem('kestrel.blockPicker.view')
    localStorage.removeItem('kestrel.blockPicker.favorites')
  })

  describe('with a type that is not on offer', () => {
    const quote: SerializedBlock = { name: 'quote', label: 'Pull quote', tags: ['text'], fields: {}, offered: false }
    const text = () => document.body.querySelector('[role="dialog"]')?.textContent ?? ''
    const names = () =>
      [...document.body.querySelectorAll('.block-picker-item__label')].map((label) => label.textContent?.trim())

    it('offers the other types only, also among the favorites and the recently used', async () => {
      localStorage.setItem('kestrel.blockPicker.favorites', JSON.stringify(['quote', 'hero']))
      localStorage.setItem('kestrel.blockPicker.recent', JSON.stringify(['quote']))
      onTestFinished(() => {
        localStorage.removeItem('kestrel.blockPicker.favorites')
        localStorage.removeItem('kestrel.blockPicker.recent')
      })
      const wrapper = await mountSuspended(BlockPicker, {
        props: { open: true, types: [heroBlock, quote], lang: 'en' },
      })
      onTestFinished(() => wrapper.unmount())

      expect(names()).toEqual(['Hero', 'Hero'])
      expect(document.body.querySelector('.block-picker__count')?.textContent).toBe(
        en['blocks.pickerResult'].replace('{n}', '1'),
      )
      expect(text()).not.toContain('Pull quote')
      expect(document.body.querySelector('.block-picker__tags')).toBeNull()
    })

    it('does not find it in the search, but still finds and names a block of it on the page', async () => {
      const aliasedBlocks = [{ id: 'b1', alias: 'Pull from spring', type: 'quote' }]
      const wrapper = await mountSuspended(BlockPicker, {
        props: { open: true, types: [heroBlock, quote], lang: 'en', aliasedBlocks },
      })
      onTestFinished(() => wrapper.unmount())

      const search = document.body.querySelector<HTMLInputElement>('.block-picker__search input')
      if (search === null) throw new Error('the picker has no search field')
      search.value = 'pull'
      search.dispatchEvent(new Event('input', { bubbles: true }))
      await nextTick()

      expect(names()).toEqual([])
      expect(document.body.querySelector('.block-picker__matches-list')?.textContent).toContain('Pull from spring')
      expect(document.body.querySelector('.block-picker__matches-list')?.textContent).toContain(
        en['blocks.pickerMatchType'].replace('{type}', 'Pull quote'),
      )
    })
  })
})
