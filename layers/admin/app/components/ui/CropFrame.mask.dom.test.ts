import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import type { MediaRect } from '../../types/api'
import CropFrame from './CropFrame.vue'

async function mountFrame(
  ratio: string,
  crop: MediaRect | null = null,
  extra: { disabled?: boolean; width?: number; height?: number } = {},
) {
  const emitted: MediaRect[] = []
  const wrapper = await mountSuspended(CropFrame, {
    attachTo: document.body,
    props: {
      src: '/media/one/original.jpg',
      alt: 'A harbour at dusk',
      label: `Crop for ${ratio}`,
      ratio,
      width: extra.width ?? 1600,
      height: extra.height ?? 1200,
      disabled: extra.disabled ?? false,
      modelValue: crop,
      'onUpdate:modelValue': (value: MediaRect | null) => {
        if (value) emitted.push(value)
        void wrapper.setProps({ modelValue: value })
      },
    },
  })
  return Object.assign(wrapper, { emitted })
}

function pointer(type: string, clientX: number, clientY: number): MouseEvent {
  const event = new MouseEvent(type, { clientX, clientY, bubbles: true, cancelable: true })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  return event
}

async function dragOnStage(
  wrapper: Awaited<ReturnType<typeof mountFrame>>,
  origin: Element,
  dx: number,
): Promise<void> {
  wrapper.get('.ui-crop-frame__frame').element.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    right: 600,
    bottom: 600,
    width: 600,
    height: 600,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  })
  origin.dispatchEvent(pointer('pointerdown', 300, 300))
  origin.dispatchEvent(pointer('pointermove', 300 + dx, 300))
  await nextTick()
  origin.dispatchEvent(pointer('pointerup', 300 + dx, 300))
  await nextTick()
}

describe('KestrelUiCropFrame mask', () => {
  it.each(['16:9', '1:1', '3:4'])(
    'lays a decorative mask over the whole image inside the %s frame, below the guides',
    async (ratio) => {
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
    },
  )

  it('keeps showing the image beyond the window instead of clipping it', async () => {
    const wrapper = await mountFrame('1:1', { x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
    const image = wrapper.get('img').element
    expect(Number.parseFloat(/width: ([\d.]+)%/.exec(image.getAttribute('style') ?? '')?.[1] ?? '0')).toBeGreaterThan(
      100,
    )
    wrapper.unmount()
  })

  it('cuts the dimmed area down to the image so the empty stage stays unshaded', async () => {
    const whole = await mountFrame('16:9')
    expect(whole.get('[data-test="crop-mask"]').attributes('style')).toContain(
      'clip-path: inset(-16.667% 0% -16.667% 0%)',
    )
    whole.unmount()

    const zoomed = await mountFrame('1:1', { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }, { width: 1200, height: 1200 })
    expect(zoomed.get('[data-test="crop-mask"]').attributes('style')).toContain('clip-path: inset(-50% -50% -50% -50%)')
    zoomed.unmount()
  })

  it('starts a pan from a pointer that goes down on the stage beside the frame', async () => {
    const wrapper = await mountFrame(
      '1:1',
      { x: 500 / 1200, y: 262 / 700, w: 175 / 1200, h: 175 / 700 },
      { width: 1200, height: 700 },
    )
    await dragOnStage(wrapper, wrapper.get('.ui-crop-frame__stage').element, 100)

    const moved = wrapper.emitted.at(-1)
    expect(moved).toBeDefined()
    expect(Math.abs((moved?.x ?? 0) * 1200 - (500 - (100 / 600) * 175))).toBeLessThanOrEqual(1)
    wrapper.unmount()
  })

  it('does not pan from the stage while the frame is locked', async () => {
    const wrapper = await mountFrame(
      '1:1',
      { x: 500 / 1200, y: 262 / 700, w: 175 / 1200, h: 175 / 700 },
      { width: 1200, height: 700, disabled: true },
    )
    await dragOnStage(wrapper, wrapper.get('.ui-crop-frame__stage').element, 100)

    expect(wrapper.emitted).toEqual([])
    wrapper.unmount()
  })

  it('hands keyboard focus to the frame when the stage beside it is pressed', async () => {
    const wrapper = await mountFrame('1:1')
    const frame = wrapper.get('.ui-crop-frame__frame').element
    const outside = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    wrapper.get('.ui-crop-frame__stage').element.dispatchEvent(outside)
    expect(outside.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(frame)

    const inside = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    frame.dispatchEvent(inside)
    expect(inside.defaultPrevented).toBe(false)
    wrapper.unmount()
  })

  it('puts a decorative focus ring layer after the mask so it is painted above it', async () => {
    const wrapper = await mountFrame('1:1')
    const frame = wrapper.get('.ui-crop-frame__frame').element
    const children = Array.from(frame.children)
    const ring = frame.querySelector('.ui-crop-frame__ring')
    const mask = frame.querySelector('[data-test="crop-mask"]')
    expect(ring?.getAttribute('aria-hidden')).toBe('true')
    expect(ring && mask && children.indexOf(ring) > children.indexOf(mask)).toBe(true)
    wrapper.unmount()
  })
})
