import { describe, expect, it } from 'vitest'
import type { MediaItem } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import type { MediaAccept } from '#kestrel-core/app/utils/media-accept'
import { endingSize, meantSizes, neededFor, pictureFieldCount, shownSize } from './picture-size'

const sizes = [
  { name: 'hero', width: 1920, height: 600, fit: 'cover' as const },
  { name: 'card', width: 800, height: 840, fit: 'cover' as const },
  { name: 'column', width: 1200, fit: 'inside' as const },
]

const item = (
  over: Partial<MediaItem> = {},
  framing: { width: number | null; height: number | null } = { width: 800, height: 600 },
): MediaItem => ({
  id: 'f1',
  filename: 'a.jpg',
  folder: '',
  contentType: 'image/jpeg',
  size: 1,
  path: '/media/f1/a.jpg',
  available: true,
  createdAt: 1,
  updatedAt: 1,
  provenance: { origin: 'human' },
  textOrigin: { alt: null, description: null, title: null },
  width: null,
  height: null,
  alt: null,
  title: null,
  description: null,
  variants: [],
  variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
  focus: null,
  framing: { updatedAt: null, focus: null, crops: {}, ratios: [], ...framing },
  ...over,
})

const wide = (width: number) => [{ width, fit: 'inside' as const }]

const need = (names: readonly string[], picture = { width: 1, height: 1 }) => {
  const meant = meantSizes(names, sizes)
  return meant && neededFor(picture, meant)
}

describe('the size a picture needs', () => {
  it('is that of the one size named', () => {
    expect(need(['hero'])).toEqual({ width: 1920, height: 600 })
    expect(need(['column'])).toEqual({ width: 1200 })
  })

  it('is the largest width and the largest declared height over several, cover and inside alike', () => {
    expect(need(['card', 'column'])).toEqual({ width: 1200, height: 840 })
    expect(need(['hero', 'card', 'column'])).toEqual({ width: 1920, height: 840 })
  })

  it('is unknown without a name or for names nothing declares', () => {
    expect(need([])).toBeNull()
    expect(need(['nope'])).toBeNull()
  })

  it('leaves a box that only scales the picture down out of the size a cover asks for', () => {
    const both = [
      { width: 800, height: 800, fit: 'inside' as const },
      { width: 1200, height: 100, fit: 'cover' as const },
    ]
    expect(neededFor({ width: 1000, height: 2000 }, both)).toEqual({ width: 1200, height: 100 })
    expect(neededFor({ width: 300, height: 600 }, both)).toEqual({ width: 1200, height: 800 })
  })
})

describe('the size the fix names', () => {
  const shapes = [
    { width: 400, height: 400, fit: 'cover' as const },
    { width: 1600, height: 1200, fit: 'inside' as const },
    { width: 800, height: 2000, fit: 'inside' as const },
    { width: 1200, fit: 'inside' as const },
  ]
  const fields = shapes.flatMap((first, at) => [[first], ...shapes.slice(at + 1).map((second) => [first, second])])
  const sides = [100, 390, 400, 799, 1200, 1700, 2400]

  it('ends the hint of a picture that has it, whatever sizes the field names', () => {
    const still = fields.flatMap((field) =>
      sides.flatMap((width) =>
        sides.flatMap((height) => {
          const need = neededFor({ width, height }, field)
          if (!need) return []
          const ending = endingSize({ width, height }, field, need)
          const chosen = { width: ending.width, height: ending.height ?? Math.round((height * ending.width) / width) }
          return neededFor(chosen, field) ? [{ field, width, height, ending }] : []
        }),
      ),
    )
    expect(still).toEqual([])
  })
})

describe('a picture that is too small', () => {
  it('falls short in either side of a cover, and only in width where no height is declared', () => {
    const cover = [{ width: 1920, height: 840, fit: 'cover' as const }]
    expect(neededFor({ width: 1919, height: 900 }, cover)).not.toBeNull()
    expect(neededFor({ width: 2000, height: 839 }, cover)).not.toBeNull()
    expect(neededFor({ width: 1920, height: 840 }, cover)).toBeNull()
    expect(neededFor({ width: 1200, height: 20 }, [{ width: 1200, fit: 'inside' }])).toBeNull()
  })

  it('is judged by the size it is shown in, not the one a portrait phone photo is stored in', () => {
    const photo = item({ width: 4000, height: 3000 }, { width: 3000, height: 4000 })
    expect(shownSize(photo, wide(3200))).toEqual({ state: 'known', width: 3000, height: 4000 })
  })

  it('leaves the size to the browser while the server has none and the stored one does not settle it', () => {
    const photo = item({ width: 4000, height: 3000 }, { width: null, height: null })
    expect(shownSize(photo, wide(3200))).toEqual({ state: 'measure', src: '/media/f1/a.jpg?v=1' })
    expect(shownSize(photo, wide(2000))).toEqual({ state: 'none' })
  })

  it('has no size to judge for an SVG, a file that is no picture, a type the browser cannot turn upright, or without the images feature', () => {
    const none = { state: 'none' }
    expect(shownSize(item({ contentType: 'image/svg+xml' }), wide(100))).toEqual(none)
    expect(shownSize(item({ contentType: 'video/mp4' }), wide(100))).toEqual(none)
    expect(shownSize(item({ contentType: 'image/webp' }, { width: null, height: null }), wide(100))).toEqual(none)
    expect(shownSize(item({ framing: undefined }), wide(100))).toEqual(none)
  })
})

describe('the picture fields of a block', () => {
  const media = (accept: MediaAccept): FieldDef => ({
    type: 'media',
    label: 'x',
    required: false,
    unique: false,
    options: { accept },
  })

  it('counts the media fields that take pictures, those in repeater rows too', () => {
    expect(
      pictureFieldCount({ image: media('image'), file: media(['application/pdf']), clip: media(['video/*']) }),
    ).toBe(1)
    expect(
      pictureFieldCount({
        image: media('image'),
        rows: {
          type: 'repeater',
          label: 'r',
          required: false,
          unique: false,
          options: { fields: { logo: media('any') } },
        },
      }),
    ).toBe(2)
  })
})
