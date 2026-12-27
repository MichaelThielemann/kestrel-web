import { formatDimensions } from './dimensions'
import { originalSrc } from './media-src'
import { centredCrop, cropForRatio, type PixelCrop } from '@michaelthielemann/kestrel-images-default/framing'
import { refitFraming, type FramingRefit } from '@michaelthielemann/kestrel-images-default/refit'
import type { ComputedRef, InjectionKey } from 'vue'
import type { MediaItem, MediaRect, ReferenceTo } from '../types/api'
import type { Localized } from '../types/kestrel'
import { resolveLocalized } from './localized'

/** The focus and manual crops an editor works on, the body of `PUT /media/:id/framing`. */
export interface FramingDraft {
  focus: MediaRect | null
  crops: Record<string, MediaRect>
}

/** The fields of an image size the crop editor reads. */
export interface CropSize {
  name: string
  width: number
  height?: number
  fit: 'inside' | 'cover'
}

export const BROWSER_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/avif',
  'image/apng',
  'image/bmp',
  'image/svg+xml',
  'image/x-icon',
  'image/vnd.microsoft.icon',
])

const ASPECT_TOLERANCE = 0.01

function editableFraming(item: MediaItem): boolean {
  const framing: Partial<MediaItem['framing']> | undefined = item.framing
  return framing !== undefined && Array.isArray(framing.ratios) && framing.crops !== undefined && 'focus' in framing
}

function wholeVariant(item: MediaItem): string | null {
  if (!editableFraming(item)) return null
  const { width, height } = item.framing
  if (!width || !height) return null
  const cut = new Set(item.framing.ratios.flatMap((ratio) => ratio.sizes))
  const aspect = width / height
  const whole = item.variants.filter(
    (v) =>
      v.state === 'done' &&
      v.crop === null &&
      v.width > 0 &&
      v.height > 0 &&
      !cut.has(v.size) &&
      Math.abs(v.width / v.height / aspect - 1) <= ASPECT_TOLERANCE,
  )
  return (
    whole.reduce<(typeof whole)[number] | null>((best, v) => (best === null || v.width > best.width ? v : best), null)
      ?.path ?? null
  )
}

/**
 * The URL the crop editor shows the whole image from: the original when browsers display its type with its
 * orientation applied, else the largest finished variant that shows the whole image (no `crop`), is not cut to a ratio and has the aspect
 * of the oriented original, so every rectangle and crop applies to it alike. A WebP original, whose orientation tag
 * browsers ignore, is never shown itself, so it has `null`, like any other original, while there is no such variant.
 */
export function cropSource(item: MediaItem): string | null {
  if (BROWSER_IMAGE_TYPES.has(item.contentType)) return originalSrc(item)
  return wholeVariant(item)
}

/**
 * Whether the browser has to measure the original to learn its oriented dimensions: the server reports none for
 * an image whose variants were rendered before it recorded them, and a browser applies the orientation to an
 * original it displays, so its `naturalWidth`/`naturalHeight` stand in for them.
 */
export function measuresOriginal(item: MediaItem): boolean {
  if (!editableFraming(item)) return false
  return (
    (item.framing.width === null || item.framing.height === null) &&
    BROWSER_IMAGE_TYPES.has(item.contentType) &&
    item.variants.some((v) => v.state === 'done')
  )
}

/** The dimensions a media list or viewer shows as `width × height`: the oriented ones of the original (`framing`) when recorded, else the stored ones; `null` where neither is known. */
export function dimensionsLabel(item: MediaItem): string | null {
  const framing: Partial<MediaItem['framing']> | undefined = item.framing
  const width = framing?.width ?? item.width
  const height = framing?.height ?? item.height
  return width != null && height != null ? formatDimensions(width, height) : null
}

/** Whether the item is an image whose oriented dimensions the server reported, or the browser can measure, and that the editor can show, so its focus and crops can be edited; never for an answer whose framing the caller's field grant cut to fewer members than the editor reads. */
export function canFrame(item: MediaItem | null): boolean {
  if (!item || !editableFraming(item) || !item.contentType.startsWith('image/')) return false
  if (measuresOriginal(item)) return true
  return item.framing.width !== null && item.framing.height !== null && cropSource(item) !== null
}

/** The pixel crop the ratio renders with under the draft: its manual crop, else around the focus, else the centre. */
export function displayCrop(draft: FramingDraft, key: string, width: number, height: number): PixelCrop | null {
  return cropForRatio(draft, key, width, height) ?? centredCrop(key, width, height)
}

function percent(value: number): string {
  return `${Math.round(value * 10000) / 100}%`
}

/** The position of the original, `width` pixels wide after its orientation, inside a tile of the crop's ratio, so the tile shows exactly the crop. */
export function previewStyle(crop: PixelCrop, width: number): { width: string; left: string; top: string } {
  return {
    width: percent(width / crop.width),
    left: percent(-crop.left / crop.width),
    top: percent(-crop.top / crop.height),
  }
}

/** A block as far as the uses of the image sizes go: its name, its label and the sizes it declares. */
export interface SizeUser {
  name: string
  label?: Localized
  imageSizes?: readonly { name: string }[]
}

/**
 * What the sizes are used for, in the admin language: for each size, the label of every block that declares it, then
 * the label `app/image-sizes.ts` gives it, else, when neither names it, the size's own name. Each use is named once.
 */
export function sizeUsages(
  sizes: readonly string[],
  blocks: readonly SizeUser[],
  labels: Readonly<Record<string, Localized>>,
  lang: string,
): string[] {
  const uses = new Set<string>()
  for (const size of sizes) {
    const named = blocks
      .filter((block) => block.imageSizes?.some((declared) => declared.name === size))
      .map((block) => resolveLocalized(block.label, lang) ?? block.name)
    const label = resolveLocalized(labels[size], lang)
    if (label !== undefined) named.push(label)
    for (const use of named.length ? named : [size]) uses.add(use)
  }
  return [...uses]
}

/** The `cover` sizes among the declared ones. */
export function coverSizesOf<T extends CropSize>(sizes: readonly T[]): T[] {
  return sizes.filter((size) => size.fit === 'cover')
}

/** The names of the sizes in `names` that are wider or taller than the crop, so their variant is delivered smaller than declared. */
export function smallerSizes(crop: PixelCrop, names: readonly string[], sizes: readonly CropSize[]): string[] {
  return names.filter((name) => {
    const size = sizes.find((s) => s.name === name && s.fit === 'cover')
    return size !== undefined && (size.width > crop.width || (size.height ?? 0) > crop.height)
  })
}

function sameRect(a: MediaRect | null | undefined, b: MediaRect | null | undefined): boolean {
  if (!a || !b) return !a && !b
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
}

/** Whether two framings hold the same focus and the same crops. */
export function sameFraming(a: FramingDraft, b: FramingDraft): boolean {
  const keys = Object.keys(a.crops)
  if (keys.length !== Object.keys(b.crops).length) return false
  return sameRect(a.focus, b.focus) && keys.every((key) => sameRect(a.crops[key], b.crops[key]))
}

/** `fresh` with the changes `draft` made to `base` laid over it: the focus and each crop the draft changed, set or removed. */
export function rebaseDraft(draft: FramingDraft, base: FramingDraft, fresh: FramingDraft): FramingDraft {
  const focus = sameRect(draft.focus, base.focus) ? fresh.focus : draft.focus
  const changed = new Set(
    [...Object.keys(draft.crops), ...Object.keys(base.crops)].filter(
      (key) => !sameRect(draft.crops[key], base.crops[key]),
    ),
  )
  const kept = Object.entries(fresh.crops).filter(([key]) => !changed.has(key))
  const mine = Object.entries(draft.crops).filter(([key]) => changed.has(key))
  return { focus, crops: Object.fromEntries([...kept, ...mine]) }
}

/** The unit of a framing that is the focus; every other unit is a ratio key. */
export const FOCUS_UNIT = 'focus'

const rectOf = (draft: FramingDraft, unit: string): MediaRect | null =>
  unit === FOCUS_UNIT ? draft.focus : (draft.crops[unit] ?? null)

/**
 * How `draft`, made from `base`, meets the framing stored by now: the focus and each ratio count on their own.
 * `merged` is `stored` with the draft's changes over it, `conflicts` names the changed units both sides set
 * differently. With `pictureChanged`, the picture has other dimensions than the draft was made on, so every changed
 * unit is a conflict.
 */
export function planFraming(
  base: FramingDraft,
  draft: FramingDraft,
  stored: FramingDraft,
  pictureChanged: boolean,
): { conflicts: string[]; merged: FramingDraft } {
  const units = [
    FOCUS_UNIT,
    ...new Set([...Object.keys(base.crops), ...Object.keys(draft.crops), ...Object.keys(stored.crops)]),
  ]
  const conflicts = units.filter((unit) => {
    const mine = rectOf(draft, unit)
    const theirs = rectOf(stored, unit)
    const before = rectOf(base, unit)
    return !sameRect(mine, before) && !sameRect(mine, theirs) && (pictureChanged || !sameRect(theirs, before))
  })
  return { conflicts, merged: rebaseDraft(draft, base, stored) }
}

/** Whether `b` shows another original than `a`: other oriented dimensions or another file size. */
export function pictureChanged(a: MediaItem, b: MediaItem): boolean {
  return a.framing.width !== b.framing.width || a.framing.height !== b.framing.height || a.size !== b.size
}

/** The crops `draft` changed against `base` fitted to a picture of `width` x `height`; the others stay as they are. */
export function fitOwnCrops(
  draft: FramingDraft,
  base: FramingDraft,
  width: number,
  height: number,
): { draft: FramingDraft; refit: FramingRefit } {
  const own = Object.entries(draft.crops).filter(([key, rect]) => !sameRect(rect, base.crops[key]))
  const { framing, refit } = refitFraming({ focus: null, crops: Object.fromEntries(own) }, width, height)
  const kept = Object.entries(draft.crops).filter(([key, rect]) => sameRect(rect, base.crops[key]))
  return { draft: { focus: draft.focus, crops: { ...Object.fromEntries(kept), ...framing.crops } }, refit }
}

/** `merged` with the stored version of each of `units` put back. */
export function takeStored(merged: FramingDraft, stored: FramingDraft, units: readonly string[]): FramingDraft {
  const crops = Object.fromEntries(Object.entries(merged.crops).filter(([key]) => !units.includes(key)))
  for (const unit of units) {
    const rect = stored.crops[unit]
    if (rect) crops[unit] = rect
  }
  return { focus: units.includes(FOCUS_UNIT) ? stored.focus : merged.focus, crops }
}

/** The focus and crops of an item as the editor works on them, copied. */
export function framingDraftOf(item: MediaItem | null): FramingDraft {
  const framing = item?.framing
  return {
    focus: framing?.focus ? { ...framing.focus } : null,
    crops: Object.fromEntries(Object.entries(framing?.crops ?? {}).map(([key, rect]) => [key, { ...rect }])),
  }
}

/** The number of records that refer to a medium, counting a record once whatever fields refer. */
export function uniqueReferrers(refs: readonly ReferenceTo[]): number {
  return new Set(refs.map((ref) => `${ref.type}/${ref.id}`)).size
}

/** The media query below which the crop editor stacks its columns; the same width as `$narrow` in `assets/scss/_crop-stage.scss`. */
export const CROP_NARROW_QUERY = '(max-width: 48rem)'

/** The tile of the crop editor that edits the focus for every ratio; every other tile is named by its ratio key. */
export const FOCUS_TILE = 'focus'

/** The names of the image sizes of the block whose fields are edited, so a crop editor opened from one of its media fields starts on their ratio. */
export const blockImageSizesKey: InjectionKey<ComputedRef<readonly string[]>> = Symbol('kestrel-block-image-sizes')

/** The tile a crop editor opens on: the ratio of the first of `sizes`, in their order, that one of `ratios` carries, else the focus tile. */
export function initialTile(
  ratios: readonly { key: string; sizes: readonly string[] }[],
  sizes: readonly string[],
): string {
  for (const size of sizes) {
    const ratio = ratios.find((candidate) => candidate.sizes.includes(size))
    if (ratio) return ratio.key
  }
  return FOCUS_TILE
}

/** The ratios with those that carry one of `sizes` in front, each group in its own order. */
export function ratiosFirst<T extends { sizes: readonly string[] }>(
  ratios: readonly T[],
  sizes: readonly string[],
): T[] {
  const wanted = (ratio: T) => ratio.sizes.some((size) => sizes.includes(size))
  return [...ratios.filter(wanted), ...ratios.filter((ratio) => !wanted(ratio))]
}

/** The id of a tile, safe in an element id: `focus`, or `ratio-16x7` for the ratio `16:7`. */
export function tileId(tile: string): string {
  return tile === FOCUS_TILE ? FOCUS_TILE : `ratio-${tile.replace(':', 'x')}`
}

/** Whether `draft` sets a crop that `base` does not have like this. */
export function hasOwnCrops(draft: FramingDraft, base: FramingDraft): boolean {
  return Object.entries(draft.crops).some(([key, rect]) => !sameRect(rect, base.crops[key]))
}
