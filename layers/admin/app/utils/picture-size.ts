import type { InjectionKey } from 'vue'
import { mediaAcceptPatterns, type MediaAccept } from '#kestrel-core/app/utils/media-accept'
import type { MediaItem } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { BROWSER_IMAGE_TYPES, type CropSize } from './media-crop'
import { formatDimensions } from './dimensions'
import { originalSrc } from './media-src'
import { causeAndFix } from './validation-text'
import type { Translate } from '../actions/types'

/** A size of a field as far as it decides how large a picture has to be. */
export type ShowingSize = Pick<CropSize, 'width' | 'height' | 'fit'>

/** The pixels a picture needs so that no size of its field shows it stretched; no `height` where no size asks for one. */
export interface NeededSize {
  width: number
  height?: number
}

export interface PictureSize {
  width: number
  height: number
}

/** The sizes among `sizes` that `names` asks for, `null` where it asks for none that is declared. */
export function meantSizes(
  names: readonly string[],
  sizes: readonly (ShowingSize & { name: string })[],
): ShowingSize[] | null {
  const meant = sizes.filter((size) => names.includes(size.name))
  return meant.length ? meant : null
}

function shownIn(picture: PictureSize, box: ShowingSize): NeededSize {
  if (box.height === undefined) return { width: box.width }
  if (box.fit === 'cover') return { width: box.width, height: box.height }
  const scale = Math.min(box.width / picture.width, box.height / picture.height)
  return { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) }
}

const reaches = (picture: PictureSize, need: NeededSize): boolean =>
  picture.width >= need.width && (need.height === undefined || picture.height >= need.height)

/**
 * How large the sizes that judge a picture show it, `null` while none shows it stretched. A box the picture is fitted
 * into counts only when it does; the other sizes always count.
 */
export function neededFor(picture: PictureSize, sizes: readonly ShowingSize[]): NeededSize | null {
  const shown = sizes.map((box) => ({
    need: shownIn(picture, box),
    fitted: box.height !== undefined && box.fit !== 'cover',
  }))
  if (shown.every(({ need }) => reaches(picture, need))) return null
  const needs = shown.filter(({ need, fitted }) => !fitted || !reaches(picture, need)).map(({ need }) => need)
  const width = Math.max(...needs.map((need) => need.width))
  const heights = needs.flatMap((need) => (need.height === undefined ? [] : [need.height]))
  return heights.length ? { width, height: Math.max(...heights) } : { width }
}

/**
 * The pixels of a picture that ends the hint. A picture of the needed size can have another ratio than this one and
 * fall short of a box it is fitted into, so such a box counts too.
 */
export function endingSize(picture: PictureSize, sizes: readonly ShowingSize[], need: NeededSize): NeededSize {
  const named = { width: need.width, height: need.height ?? Math.round((picture.height * need.width) / picture.width) }
  const missed = sizes.map((box) => shownIn(named, box)).filter((shown) => !reaches(named, shown))
  if (!missed.length) return need
  return {
    width: Math.max(need.width, ...missed.map((shown) => shown.width)),
    height: Math.max(
      need.height ?? 0,
      ...missed.flatMap((shown) => (shown.height === undefined ? [] : [shown.height])),
    ),
  }
}

/** The size an item is displayed in: known, to be measured in the browser, or none to judge. */
export type ShownSize = ({ state: 'known' } & PictureSize) | { state: 'measure'; src: string } | { state: 'none' }

/**
 * The displayed size is the one of `framing`. The stored `width` and `height` are taken before the orientation, so
 * while `framing` has none they only settle that a picture large enough either way round needs no look.
 */
export function shownSize(item: MediaItem, sizes: readonly ShowingSize[]): ShownSize {
  const framing: Partial<MediaItem['framing']> | undefined = item.framing
  if (!framing || !item.contentType.startsWith('image/') || item.contentType === 'image/svg+xml')
    return { state: 'none' }
  const { width, height } = framing
  if (width && height) return { state: 'known', width, height }
  const stored = item.width && item.height ? { width: item.width, height: item.height } : null
  if (stored && !neededFor(stored, sizes) && !neededFor({ width: stored.height, height: stored.width }, sizes))
    return { state: 'none' }
  return BROWSER_IMAGE_TYPES.has(item.contentType) ? { state: 'measure', src: originalSrc(item) } : { state: 'none' }
}

/** What a picture's hint says: that it is too small, why, and the size that ends the hint. */
export function pictureSizeText(
  t: Translate,
  size: PictureSize,
  need: NeededSize,
  ending: NeededSize,
  inBlock: boolean,
): string {
  const params = (to: NeededSize) => ({
    width: size.width,
    needWidth: to.width,
    size: formatDimensions(size.width, size.height),
    needSize: to.height === undefined ? '' : formatDimensions(to.width, to.height),
  })
  const shape = (to: NeededSize) => (to.height === undefined ? 'Width' : 'Both')
  const place = inBlock ? 'Block' : 'Site'
  return causeAndFix(
    t,
    t(`mediaSize.cause${place}${shape(need)}`, params(need)),
    t(`mediaSize.fix${shape(ending)}`, params(ending)),
  )
}

const takesPictures = (accept: MediaAccept | undefined): boolean =>
  mediaAcceptPatterns(accept)?.some(
    (pattern) => pattern.startsWith('image/') || /^\.(?:jpe?g|png|gif|webp|avif|tiff?|heic)$/.test(pattern),
  ) ?? true

/** How many of the fields take pictures, those in the rows of repeaters included. */
export function pictureFieldCount(fields: Readonly<Record<string, FieldDef>>): number {
  return Object.values(fields).reduce((count, field) => {
    if (fieldIs(field, 'media')) return count + (takesPictures(field.options?.accept) ? 1 : 0)
    if (fieldIs(field, 'repeater')) return count + pictureFieldCount(field.options?.fields ?? {})
    return count
  }, 0)
}

/** The sizes of the block around a media field, `null` where the block has more than one field that takes pictures. */
export const singlePictureSizesKey: InjectionKey<{ readonly value: readonly string[] | null }> =
  Symbol('kestrel-single-picture-sizes')

/** Answers for the pictures of one media field and of the library opened from it. */
export interface PictureJudge {
  /** Measures what the server has no displayed size for; call for every item `note` is asked about. */
  see: (items: readonly (MediaItem | null)[]) => void
  note: (item: MediaItem | null) => string | undefined
}

export const pictureJudgeKey: InjectionKey<PictureJudge> = Symbol('kestrel-picture-judge')
