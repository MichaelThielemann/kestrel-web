import { formatDimensions } from './dimensions'
import type { FailureParts } from './display-text'
import type { Translate } from '#kestrel-admin/actions/types'

export interface ImageDimensions {
  width: number
  height: number
}

const MEGAPIXEL = 1_000_000
const EDGE_STEP = 100
const HEADER_BYTES = 262_144
const SMALL_LIMIT_MP = 10

const u16be = (d: Uint8Array, i: number) => ((d[i] ?? 0) << 8) | (d[i + 1] ?? 0)
const u16le = (d: Uint8Array, i: number) => (d[i] ?? 0) | ((d[i + 1] ?? 0) << 8)
const u24le = (d: Uint8Array, i: number) => (d[i] ?? 0) | ((d[i + 1] ?? 0) << 8) | ((d[i + 2] ?? 0) << 16)
const u32be = (d: Uint8Array, i: number) =>
  (d[i] ?? 0) * 2 ** 24 + ((d[i + 1] ?? 0) << 16) + ((d[i + 2] ?? 0) << 8) + (d[i + 3] ?? 0)
const ascii = (d: Uint8Array, i: number, n: number) => String.fromCharCode(...d.subarray(i, i + n))

function webpSize(d: Uint8Array): ImageDimensions | null {
  const chunk = ascii(d, 12, 4)
  if (chunk === 'VP8X') return { width: u24le(d, 24) + 1, height: u24le(d, 27) + 1 }
  if (chunk === 'VP8L') {
    const [b0 = 0, b1 = 0, b2 = 0, b3 = 0] = [d[21], d[22], d[23], d[24]]
    return { width: (b0 | ((b1 & 0x3f) << 8)) + 1, height: ((b1 >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10)) + 1 }
  }
  if (chunk === 'VP8 ') return { width: u16le(d, 26) & 0x3fff, height: u16le(d, 28) & 0x3fff }
  return null
}

function jpegSize(d: Uint8Array): ImageDimensions | null {
  let i = 2
  while (i + 9 < d.length) {
    if (d[i] !== 0xff) return null
    const marker = d[i + 1] ?? 0
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01 || marker === 0xff) {
      i += marker === 0xff ? 1 : 2
      continue
    }
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc)
      return { height: u16be(d, i + 5), width: u16be(d, i + 7) }
    if (marker === 0xd9 || marker === 0xda) return null
    i += 2 + u16be(d, i + 2)
  }
  return null
}

/** The pixel size an image header states, for PNG, GIF, WebP and JPEG; `null` for any other format or a header that is cut off. */
export function imageSizeOf(d: Uint8Array): ImageDimensions | null {
  if (d.length >= 24 && ascii(d, 1, 3) === 'PNG') return { width: u32be(d, 16), height: u32be(d, 20) }
  if (d.length >= 10 && ascii(d, 0, 3) === 'GIF') return { width: u16le(d, 6), height: u16le(d, 8) }
  if (d.length >= 30 && ascii(d, 0, 4) === 'RIFF' && ascii(d, 8, 4) === 'WEBP') return webpSize(d)
  if (d.length >= 4 && d[0] === 0xff && d[1] === 0xd8) return jpegSize(d)
  return null
}

const known = new WeakMap<File, Promise<ImageDimensions | null>>()

/** The pixel size of an image file read from its first bytes, without decoding it; `null` when the file is no image or its header does not say. */
export function imageDimensions(file: File): Promise<ImageDimensions | null> {
  let size = known.get(file)
  if (size === undefined) {
    size = file.type.startsWith('image/')
      ? file
          .slice(0, HEADER_BYTES)
          .arrayBuffer()
          .then(
            (bytes) => imageSizeOf(new Uint8Array(bytes)),
            () => null,
          )
      : Promise.resolve(null)
    known.set(file, size)
  }
  return size
}

export function exceedsPixelLimit(size: ImageDimensions | null, maxPixels: number | null): size is ImageDimensions {
  return size !== null && maxPixels !== null && size.width * size.height > maxPixels
}

function megapixels(pixels: number, lang: string | undefined, round: (n: number) => number): string {
  const value = pixels / MEGAPIXEL
  const step = value < SMALL_LIMIT_MP ? 10 : 1
  const rounded = round(value * step) / step
  try {
    return new Intl.NumberFormat(lang, { maximumFractionDigits: step === 10 ? 1 : 0 }).format(rounded)
  } catch {
    return String(rounded)
  }
}

function count(value: number, lang: string | undefined): string {
  try {
    return new Intl.NumberFormat(lang).format(value)
  } catch {
    return String(value)
  }
}

export interface PixelRefusal {
  /** The full sentence: the size, the limit and a smaller size to scale down to. */
  message: FailureParts
  /** A line short enough for a tile: the megapixels of the image and the limit. */
  short: string
}

/** What an editor reads when an image has more pixels than `maxPixels`, in the number format of `lang`. */
export function pixelRefusal(
  t: Translate,
  lang: string | undefined,
  { width, height }: ImageDimensions,
  maxPixels: number,
): PixelRefusal {
  const scale = Math.sqrt(maxPixels / (width * height))
  const edge = Math.max(EDGE_STEP, Math.floor((Math.max(width, height) * scale) / EDGE_STEP) * EDGE_STEP)
  const pixels = megapixels(width * height, lang, Math.ceil)
  const limit = megapixels(maxPixels, lang, Math.floor)
  return {
    message: {
      message: t('media.upload.tooManyPixels', {
        size: formatDimensions(count(width, lang), count(height, lang)),
        pixels,
        limit,
      }),
      fix: t('media.upload.tooManyPixels.fix', { edge: count(edge, lang) }),
    },
    short: t('media.upload.tooManyPixelsShort', { pixels, limit }),
  }
}
