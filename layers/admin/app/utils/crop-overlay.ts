import type { PixelCrop } from '@michaelthielemann/kestrel-images-default/framing'
import type { MediaRect } from '../types/api'

/** Where a focus lies over a crop, in percent of the crop; it reaches past the crop where the crop cuts it. */
export interface FocusBox {
  left: number
  top: number
  width: number
  height: number
  point: boolean
}

function percent(value: number): number {
  return Math.round(value * 100000) / 1000
}

/** The focus, normalised to an image `width` x `height` pixels, in percent of `crop`, the box a crop preview or frame draws its outline in. */
export function focusBox(focus: MediaRect, crop: PixelCrop, width: number, height: number): FocusBox {
  return {
    left: percent((focus.x * width - crop.left) / crop.width),
    top: percent((focus.y * height - crop.top) / crop.height),
    width: percent((focus.w * width) / crop.width),
    height: percent((focus.h * height) / crop.height),
    point: focus.w === 0 && focus.h === 0,
  }
}

/** The `clip-path: inset(...)` that cuts a layer the size of `crop` down to the image `width` x `height` pixels it sits on; sides are percent of the layer, negative where the image reaches past the crop. */
export function imageInset(crop: PixelCrop, width: number, height: number): string {
  const side = (reach: number, extent: number) => `${percent(-reach / extent)}%`
  const top = side(crop.top, crop.height)
  const right = side(width - crop.left - crop.width, crop.width)
  const bottom = side(height - crop.top - crop.height, crop.height)
  const left = side(crop.left, crop.width)
  return `inset(${top} ${right} ${bottom} ${left})`
}
