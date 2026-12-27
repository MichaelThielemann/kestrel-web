import type { Translate } from '../actions/types'
import { formatDimensions } from './dimensions'
import { displayCrop, smallerSizes, type CropSize, type FramingDraft } from './media-crop'
import { causeAndFix } from './validation-text'

/**
 * What the crop window says when the crop of `key` has fewer pixels than a size of its ratio shows, `undefined`
 * while it has enough. `use` is what the window calls those sizes.
 */
export function cropSizeText(
  t: Translate,
  draft: FramingDraft,
  key: string,
  width: number,
  height: number,
  names: readonly string[],
  sizes: readonly CropSize[],
  use: string,
): string | undefined {
  const crop = displayCrop(draft, key, width, height)
  if (!crop) return undefined
  const short = smallerSizes(crop, names, sizes)
  if (!short.length) return undefined
  const meant = sizes.filter((size) => size.fit === 'cover' && short.includes(size.name))
  const need = {
    width: Math.max(...meant.map((size) => size.width)),
    height: Math.max(...meant.map((size) => size.height ?? 0)),
  }
  const largest = displayCrop({ focus: draft.focus, crops: {} }, key, width, height)
  const zoom = largest !== null && largest.width >= need.width && largest.height >= need.height
  const needSize = formatDimensions(need.width, need.height)
  const params = { size: formatDimensions(Math.round(crop.width), Math.round(crop.height)), needSize, use }
  return causeAndFix(
    t,
    t('mediaCrop.smaller.cause', params),
    zoom ? t('mediaCrop.smaller.fixZoom') : t('mediaCrop.smaller.fixPicture', { needSize }),
  )
}
