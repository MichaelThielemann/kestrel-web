import { omitHiddenBlocks } from '@michaelthielemann/kestrel-contracts/helpers/blocks'
import type { AnonymousOf, PageDocument, PublicPageDocument, PublicSiteResponse, SiteResponse } from '#kestrel-core/app/types/api'

type AnonymousMediaItem = AnonymousOf<'getMedia'>

type AnonymousMediaVariant = AnonymousMediaItem['variants'][number]

/** The fields of an image variant a visitor may see; `crop` is missing when a project's own anonymous media grant leaves `variants[].crop` out. */
export type PublicMediaVariant = Omit<AnonymousMediaVariant, 'crop'> & { crop?: AnonymousMediaVariant['crop'] }

/** The fields of a media item a visitor may see, as the API answers a caller without a session; what the public layer keeps in a page's data. `framing` holds only the original's oriented `width` and `height`, and is missing when a project's own anonymous media grant leaves them out. */
export type PublicMediaItem = Omit<AnonymousMediaItem, 'variants' | 'framing'> & { variants: PublicMediaVariant[]; framing?: AnonymousMediaItem['framing'] }

/** A media item `KestrelImage` and `pickImageSources` take: the public fields, with the focus optional. */
export type ImageMedia = Omit<PublicMediaItem, 'focus'> & { focus?: PublicMediaItem['focus'] }

/** A media answer for any caller: the anonymous fields, and the focus and variants only when the images feature adds them. */
export type MediaAnswer = Omit<PublicMediaItem, 'variants' | 'focus'> & { variants?: readonly PublicMediaVariant[]; focus?: PublicMediaItem['focus'] }

function narrowed<T>(value: T, keep: (value: NonNullable<T>) => T): T {
  return value === null || value === undefined ? value : keep(value)
}

function kindOf(origin: AnonymousMediaItem['textOrigin']['alt']): AnonymousMediaItem['textOrigin']['alt'] {
  return narrowed(origin, ({ kind }) => ({ kind }))
}

/** Reduces a media item to its public fields: no library folder, no timestamps, no variant counts, no variant state, of its origin only who made the file, of each text's origin only the part an AI had in it, of the framing only the oriented `width` and `height`; an item without variants gets an empty list, one without a focus a `null` focus, and a variant keeps its `crop` and the item its `framing` when the answer carries them. A variant without known dimensions (`width` and `height` 0), which no page can choose by size, is left out, as in a data file. */
export function toPublicMedia(item: MediaAnswer): PublicMediaItem {
  return {
    id: item.id,
    path: item.path,
    filename: item.filename,
    contentType: item.contentType,
    size: item.size,
    width: item.width,
    height: item.height,
    alt: item.alt,
    title: item.title,
    description: item.description,
    provenance: narrowed(item.provenance, ({ origin }) => ({ origin })),
    textOrigin: narrowed(item.textOrigin, ({ alt, title, description }) => ({ alt: kindOf(alt), title: kindOf(title), description: kindOf(description) })),
    focus: item.focus ?? null,
    ...(item.framing === undefined ? {} : { framing: { width: item.framing.width, height: item.framing.height } }),
    variants: (item.variants ?? []).filter((variant) => variant.width > 0 && variant.height > 0).map((variant) => ({
      size: variant.size,
      width: variant.width,
      height: variant.height,
      format: variant.format,
      path: variant.path,
      ...(variant.crop === undefined ? {} : { crop: variant.crop }),
    })),
  }
}

/** A block tree as visitors see it: without each node an editor marked `hidden: true`, together with the blocks inside it. A slot whose children are all hidden stays an empty array; the input is never changed. */
export function withoutHiddenBlocks<T>(nodes: readonly T[]): T[] {
  return omitHiddenBlocks(nodes)
}

/** Reduces a page to what a caller without a session receives: everything but its timestamps, and its body without the blocks an editor hid. */
export function toPublicPage(page: PageDocument | PublicPageDocument): PublicPageDocument {
  const { createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = page
  return Array.isArray(rest.body) ? { ...rest, body: withoutHiddenBlocks(rest.body) } : rest
}

function isPageAnswer(response: SiteResponse | PublicSiteResponse): response is PageDocument | PublicPageDocument {
  return 'id' in response
}

/** `toPublicPage` for a page answer of `/site/*`; a redirect hit passes through. */
export function toPublicSiteResponse(response: SiteResponse | PublicSiteResponse): PublicSiteResponse {
  return isPageAnswer(response) ? toPublicPage(response) : response
}
