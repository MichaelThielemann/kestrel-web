import { describe, expect, it } from 'vitest'
import { focusBox, imageInset } from './crop-overlay'

describe('focusBox', () => {
  it('places the focus in percent of the whole image when the crop is the whole image', () => {
    expect(
      focusBox({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, { left: 0, top: 0, width: 1200, height: 800 }, 1200, 800),
    ).toEqual({ left: 10, top: 20, width: 30, height: 40, point: false })
  })

  it('places the focus in percent of a crop and lets it reach past the crop', () => {
    const crop = { left: 400, top: 0, width: 800, height: 800 }
    expect(focusBox({ x: 0.25, y: 0.5, w: 0.25, h: 0.25 }, crop, 1200, 800)).toEqual({
      left: -12.5,
      top: 50,
      width: 37.5,
      height: 25,
      point: false,
    })
  })

  it('marks a point focus as a point', () => {
    expect(focusBox({ x: 0.5, y: 0.5, w: 0, h: 0 }, { left: 200, top: 0, width: 800, height: 800 }, 1200, 800)).toEqual(
      { left: 50, top: 50, width: 0, height: 0, point: true },
    )
  })
})

describe('imageInset', () => {
  it('does not cut a layer the size of the whole image', () => {
    expect(imageInset({ left: 0, top: 0, width: 1200, height: 800 }, 1200, 800)).toBe('inset(0% 0% 0% 0%)')
  })

  it('reaches out to the image on the sides the crop leaves free, in percent of the crop', () => {
    expect(imageInset({ left: 400, top: 0, width: 400, height: 400 }, 1200, 800)).toBe('inset(0% -100% -100% -100%)')
  })

  it('reaches past the layer on the top and bottom when the crop is a band across the image', () => {
    expect(imageInset({ left: 0, top: 150, width: 1600, height: 900 }, 1600, 1200)).toBe(
      'inset(-16.667% 0% -16.667% 0%)',
    )
  })
})
