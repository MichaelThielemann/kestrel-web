import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import type { MediaRect } from '../../types/api'
import CropFrame from './CropFrame.vue'

async function mountFrame(ratio: string, crop: MediaRect | null = null) {
  return mountSuspended(CropFrame, {
    attachTo: document.body,
    props: { src: '/media/one/original.jpg', alt: 'A harbour at dusk', label: `Crop for ${ratio}`, ratio, width: 1600, height: 1200, modelValue: crop },
  })
}

describe('KestrelUiCropFrame mask', () => {
  it.each(['16:9', '1:1', '3:4'])('lays a decorative mask over the whole image inside the %s frame, below the guides', async (ratio) => {
    const wrapper = await mountFrame(ratio)
    const frame = wrapper.get('[role="group"]').element
    const mask = frame.querySelector('[data-test="crop-mask"]')

    expect(mask).not.toBeNull()
    expect(mask?.getAttribute('aria-hidden')).toBe('true')
    expect(mask?.parentElement).toBe(frame)
    const children = Array.from(frame.children)
    const image = frame.querySelector('img')
    expect(image).not.toBeNull()
    expect(mask && image && children.indexOf(mask) > children.indexOf(image)).toBe(true)
    expect(frame.querySelectorAll('[data-test="crop-mask"]')).toHaveLength(1)
    wrapper.unmount()
  })

  it('keeps showing the image beyond the window instead of clipping it', async () => {
    const wrapper = await mountFrame('1:1', { x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
    const image = wrapper.get('img').element
    expect(Number.parseFloat(/width: ([\d.]+)%/.exec(image.getAttribute('style') ?? '')?.[1] ?? '0')).toBeGreaterThan(100)
    wrapper.unmount()
  })
})
