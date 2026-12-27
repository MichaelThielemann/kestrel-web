import { imageSizes } from '#kestrel/image-sizes'
import type { ImageMedia, PublicMediaVariant } from './public-shapes'

/** The fields of a declared image size `pickImageSources` reads to tell a `cover` size, cut by the server, from an `inside` one. */
export interface DeclaredImageSize {
  name: string
  width: number
  height?: number
  fit: 'inside' | 'cover'
}

export interface ImageSources {
  src: string
  srcset: string | null
  width: number | null
  height: number | null
  /** Whether `src` links a named variant rather than the original: the box must be forced to this size, since the placeholder (the original) may have a different aspect than the render will. */
  variant: boolean
  /** Whether `src` links a variant of a declared `cover` size: the server cut it around the focus or a manual crop, so the focus no longer sits where it does on the original. */
  cut: boolean
}

const RATIO_TOLERANCE = 0.01
const EDGE_TOLERANCE = 1

function ratioOf(v: { width: number; height: number }): number {
  return v.width / v.height
}

function sameRatio(a: number, b: number): boolean {
  return Math.abs(a - b) <= b * RATIO_TOLERANCE
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}

function coverKeys(sizes: readonly DeclaredImageSize[]): Map<string, string> {
  const keys = new Map<string, string>()
  for (const size of sizes) {
    if (size.fit !== 'cover' || !size.height || size.width < 1) continue
    const d = gcd(size.width, size.height)
    keys.set(size.name, `${size.width / d}:${size.height / d}`)
  }
  return keys
}

type Crop = NonNullable<PublicMediaVariant['crop']>
type Box = { width: number; height: number }

function overlapsRatio(a: Box, b: Box): boolean {
  return (
    (a.width - 0.5) / (a.height + 0.5) <= (b.width + 0.5) / (b.height - 0.5) &&
    (b.width - 0.5) / (b.height + 0.5) <= (a.width + 0.5) / (a.height - 0.5)
  )
}

function listedCrop(v: PublicMediaVariant): Crop | null | undefined {
  const crop = v.crop
  if (crop === undefined || crop === null) return crop
  return [crop.left, crop.top, crop.width, crop.height].every(Number.isFinite) ? crop : undefined
}

function sameCrop(a: Crop | null, b: Crop | null): boolean {
  if (a === null || b === null) return a === b
  return (
    Math.abs(a.left - b.left) <= EDGE_TOLERANCE &&
    Math.abs(a.top - b.top) <= EDGE_TOLERANCE &&
    Math.abs(a.left + a.width - b.left - b.width) <= EDGE_TOLERANCE &&
    Math.abs(a.top + a.height - b.top - b.height) <= EDGE_TOLERANCE
  )
}

function shownBox(variants: readonly PublicMediaVariant[], stored: Box, turned: Box): Box | null {
  const upright = variants.some((v) => overlapsRatio(v, stored) && !overlapsRatio(v, turned))
  const sideways = variants.some((v) => overlapsRatio(v, turned) && !overlapsRatio(v, stored))
  if (upright === sideways) return null
  return upright ? stored : turned
}

function framedBox(item: ImageMedia): Box | null {
  const width = item.framing?.width
  const height = item.framing?.height
  return width && height ? { width, height } : null
}

function orientedBox(item: ImageMedia, stored: Box, sizes: readonly DeclaredImageSize[]): Box | null {
  const turned = { width: stored.height, height: stored.width }
  if (overlapsRatio(stored, turned)) return stored
  const inside = new Set(sizes.filter((size) => size.fit === 'inside').map((size) => size.name))
  return shownBox(
    item.variants.filter((v) => inside.has(v.size) && v.crop === null && v.width > 0 && v.height > 0),
    stored,
    turned,
  )
}

function sameCutAs(
  named: PublicMediaVariant | undefined,
  reference: Box | null,
  carriesCrop: boolean,
  coverOut: boolean,
  keys: ReadonlyMap<string, string>,
): (v: PublicMediaVariant) => boolean {
  if (reference === null) return () => false
  if (carriesCrop) {
    const crop = named ? (listedCrop(named) ?? null) : null
    return (v) => {
      const listed = listedCrop(v)
      return (
        listed !== undefined && overlapsRatio(v, reference) && sameCrop(listed, crop) && !(coverOut && keys.has(v.size))
      )
    }
  }
  const key = named ? keys.get(named.size) : undefined
  return (v) =>
    listedCrop(v) === undefined &&
    sameRatio(ratioOf(v), ratioOf(reference)) &&
    (key === undefined ? !keys.has(v.size) : keys.get(v.size) === key)
}

/**
 * The `src`, `srcset` and box of an image for a size name. The `srcset` lists the variants that show the same
 * picture as the named variant: the same aspect ratio, where the ranges their whole-pixel dimensions round from
 * overlap, and an equal `crop`, both `null` or every edge within a pixel of the other's. Without a variant of that
 * name the original is the reference, with `crop` `null`. Its box (and the answered `width`/`height`) is
 * `framing.width`/`height`, the dimensions after its orientation. Without them it is the stored one, turned when the
 * uncut variants of declared `inside` sizes show only the swapped aspect; when they do not tell the orientation of an
 * original that is not nearly square, the variants of declared `cover` sizes stay out. When the variants carry no `crop` (a `crop`
 * without all four edges counts as none), ratios match within 1 %, a declared `cover` size lists the variants of the
 * `cover` sizes with its exact ratio key, and any other size the variants of its ratio that no declared `cover` size
 * renders. `sizes` are the declared image sizes, by default those of the build (`#kestrel/image-sizes`).
 */
export function pickImageSources(
  item: ImageMedia | null,
  size: string,
  only?: readonly string[],
  sizes: readonly DeclaredImageSize[] = imageSizes,
): ImageSources | null {
  if (item === null) return null

  const keys = coverKeys(sizes)
  const named = item.variants.find((v) => v.size === size && v.width > 0 && v.height > 0)
  const carriesCrop = named ? listedCrop(named) !== undefined : item.variants.some((v) => listedCrop(v) !== undefined)
  const stored = item.width && item.height ? { width: item.width, height: item.height } : null
  const oriented =
    !named && carriesCrop ? (framedBox(item) ?? (stored ? orientedBox(item, stored, sizes) : null)) : null
  const reference: Box | null = named ?? oriented ?? stored
  const src = named ? named.path : item.path
  const width = reference ? reference.width : item.width
  const height = reference ? reference.height : item.height

  const sameCut = sameCutAs(named, reference, carriesCrop, !named && !oriented, keys)
  const ordered = named ? [named, ...item.variants.filter((v) => v !== named)] : item.variants
  const candidates = restrict(ordered.filter(sameCut), only)
  const srcset = candidates.length === 0 ? null : candidates.map((v) => `${v.path} ${v.width}w`).join(', ')

  return { src, srcset, width, height, variant: named !== undefined, cut: named !== undefined && keys.has(named.size) }
}

/** One entry of an art direction list: the picture to show while `media` matches, from the variants of the declared size `size`. */
export interface ImageArtEntry {
  /** A media query, as in `<source media>`. */
  media: string
  /** The name of the declared size this entry shows. */
  size: string
  /** The `sizes` attribute of this entry's `<source>`; the component's own `sizes` when left out. */
  sizes?: string
}

/** A `<source>` of an art directed image. */
export interface ArtSource {
  media: string
  srcset: string
  sizes: string | undefined
  width: number | null
  height: number | null
}

/**
 * The `<source>` elements of an art directed image, one per entry in the order given. Each one takes `src`, `srcset`
 * and box from `pickImageSources` for its own size, so its `srcset` holds one aspect ratio and one cut. A size without
 * a variant follows the reference rule of `pickImageSources`: the original, and the uncut variants of the item that
 * show its aspect ratio. When no variant is left after that (the item has none, or `only` leaves none that show the
 * picture of the entry) the `src` of `pickImageSources`, the named variant's path or else the original, is the single
 * candidate. `sizes` is set only where the `srcset` has width descriptors.
 */
export function pickArtSources(
  item: ImageMedia | null,
  art: readonly ImageArtEntry[],
  only?: readonly string[],
  sizes: readonly DeclaredImageSize[] = imageSizes,
  fallbackSizes?: string,
): ArtSource[] {
  const sources: ArtSource[] = []
  for (const entry of art) {
    const picked = pickImageSources(item, entry.size, only, sizes)
    if (picked === null) continue
    sources.push({
      media: entry.media,
      srcset: picked.srcset ?? picked.src,
      sizes: picked.srcset ? (entry.sizes ?? fallbackSizes) : undefined,
      width: picked.width,
      height: picked.height,
    })
  }
  return sources
}

/**
 * The CSS that forces the box of an art directed `<img>` to the aspect ratio of the source the browser selects. The
 * base rule also makes the image a block, so that the `<picture>` around it takes no line box of its own. A
 * `width`/`height` attribute only gives `aspect-ratio: auto w / h`, which the natural ratio of the loaded bytes
 * replaces, and a variant that has not been cut yet serves the original. The rule for `fallback` is the base; each
 * source adds a `@media` rule, in reverse list order so that the first matching entry wins as it does in `<picture>`.
 * Sources with an unknown box, or a media query that could close the rule, are left out. `declarations` replaces
 * the block display of the base rule.
 */
export function artBoxCss(
  selector: string,
  fallback: { width: number | null; height: number | null } | null,
  sources: readonly Pick<ArtSource, 'media' | 'width' | 'height'>[],
  declarations: readonly string[] = ['display:block'],
): string {
  const ratio = (box: { width: number | null; height: number | null }): string | null =>
    box.width && box.height ? `aspect-ratio:${box.width} / ${box.height}` : null
  const base = [...declarations, fallback ? ratio(fallback) : null].filter((declaration) => declaration !== null)
  const rules: string[] = [`${selector}{${base.join(';')}}`]
  for (const source of [...sources].reverse()) {
    const declaration = ratio(source)
    if (declaration && !/[{}]|<\/style/i.test(source.media))
      rules.push(`@media ${source.media}{${selector}{${declaration}}}`)
  }
  return rules.join('')
}

function restrict(variants: readonly PublicMediaVariant[], only?: readonly string[]): PublicMediaVariant[] {
  const filtered = variants.filter((v) => v.width > 0 && v.height > 0 && (!only || only.includes(v.size)))
  const byWidth = new Map<number, PublicMediaVariant>()
  for (const v of filtered) if (!byWidth.has(v.width)) byWidth.set(v.width, v)
  return [...byWidth.values()].sort((a, b) => a.width - b.width)
}

function percent(fraction: number): string {
  return `${Math.round(fraction * 10000) / 100}%`
}

/** The CSS `object-position` that keeps an image's focus in view: the centre of the focus rectangle as percentages of the image, `undefined` without a focus. */
export function focusObjectPosition(focus: ImageMedia['focus']): string | undefined {
  if (focus === null || focus === undefined) return undefined
  return `${percent(focus.x + focus.w / 2)} ${percent(focus.y + focus.h / 2)}`
}
