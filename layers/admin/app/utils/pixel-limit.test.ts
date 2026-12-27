import { describe, expect, it } from 'vitest'
import type { Translate } from '#kestrel-admin/actions/types'
import { exceedsPixelLimit, imageDimensions, imageSizeOf, pixelRefusal } from './pixel-limit'

const t: Translate = (key, params) => `${key}:${JSON.stringify(params ?? {})}`

function png(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return bytes
}

describe('imageSizeOf', () => {
  it('reads the size from a PNG header', () => {
    expect(imageSizeOf(png(8000, 7000))).toEqual({ width: 8000, height: 7000 })
  })

  it('reads the size from a GIF header', () => {
    const bytes = new Uint8Array(13)
    bytes.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x40, 0x01, 0xf0, 0x00])
    expect(imageSizeOf(bytes)).toEqual({ width: 320, height: 240 })
  })

  it('reads the size from a JPEG after a segment in front of the frame header', () => {
    const bytes = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x07, 0xd0, 0x0b, 0xb8, 0x03, 0x00,
      0x00,
    ])
    expect(imageSizeOf(bytes)).toEqual({ width: 3000, height: 2000 })
  })

  it('answers null for a format it does not read and for a cut-off header', () => {
    expect(imageSizeOf(new Uint8Array([1, 2, 3, 4]))).toBeNull()
    expect(imageSizeOf(png(1, 1).subarray(0, 12))).toBeNull()
  })
})

describe('imageDimensions', () => {
  it('reads an image file and leaves other files to the server', async () => {
    expect(await imageDimensions(new File([png(640, 480).slice().buffer], 'a.png', { type: 'image/png' }))).toEqual({
      width: 640,
      height: 480,
    })
    expect(
      await imageDimensions(new File([png(640, 480).slice().buffer], 'a.pdf', { type: 'application/pdf' })),
    ).toBeNull()
    expect(await imageDimensions(new File(['not an image'], 'b.png', { type: 'image/png' }))).toBeNull()
  })
})

describe('exceedsPixelLimit', () => {
  it('compares width times height with the limit, and does nothing without a size or a limit', () => {
    expect(exceedsPixelLimit({ width: 8000, height: 7000 }, 52_000_000)).toBe(true)
    expect(exceedsPixelLimit({ width: 8000, height: 6500 }, 52_000_000)).toBe(false)
    expect(exceedsPixelLimit(null, 52_000_000)).toBe(false)
    expect(exceedsPixelLimit({ width: 8000, height: 7000 }, null)).toBe(false)
  })
})

describe('pixelRefusal', () => {
  it('formats the numbers in the language and names a smaller size', () => {
    const refusal = pixelRefusal(t, 'de', { width: 15360, height: 8640 }, 52_000_000)
    expect(refusal.message).toEqual({
      message: 'media.upload.tooManyPixels:{"size":"15.360\u00a0×\u00a08.640","pixels":"133","limit":"52"}',
      fix: 'media.upload.tooManyPixels.fix:{"edge":"9.600"}',
    })
    expect(refusal.short).toBe('media.upload.tooManyPixelsShort:{"pixels":"133","limit":"52"}')
  })

  it('keeps one decimal for a limit under ten megapixels and does not round it down to zero', () => {
    const refusal = pixelRefusal(t, 'en', { width: 4000, height: 3000 }, 2_500_000)
    expect(refusal.short).toBe('media.upload.tooManyPixelsShort:{"pixels":"12","limit":"2.5"}')
    expect(pixelRefusal(t, 'de', { width: 2000, height: 1000 }, 900_000).short).toContain('"limit":"0,9"')
  })
})
