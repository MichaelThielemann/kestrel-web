import { shallowReactive } from 'vue'

/** The texts of a media item an editor may be offered a suggestion for. */
export type SuggestedField = 'alt' | 'title' | 'description'

/** Every text field of a media item a provider can answer for, in the order the viewer shows them. */
export const SUGGESTED_FIELDS: readonly SuggestedField[] = ['alt', 'title', 'description']

/** The file a suggestion is requested for. `url` is the file's public path on the admin's own origin. */
export interface SuggestionFile {
  id: string
  filename: string
  contentType: string
  url: string
}

/** How far a download or computation has come; `total` is absent while it is unknown, and the bar then shows no percentage. */
export interface SuggestionProgress {
  loaded: number
  total?: number
  /**
   * What the provider is doing: `download` while it fetches what it needs, `suggest` while it writes the texts. Without
   * it a request the editor confirmed a download for counts as downloading, any other as writing.
   */
  stage?: 'download' | 'suggest'
}

/** What the admin hands a provider when an editor asks for a suggestion. */
export interface SuggestionRequest {
  file: SuggestionFile
  /** The content language the texts are written in. */
  locale: string
  /** The fields the editor is offered a suggestion for; the provider answers for some or all of them. */
  fields: readonly SuggestedField[]
  /** Aborted when the editor cancels, leaves the file or closes the viewer; the provider stops and rejects. */
  signal: AbortSignal
  /** Reports the loading progress of the provider, shown to the editor. */
  onProgress: (progress: SuggestionProgress) => void
}

/** Why a provider cannot produce a suggestion; the admin turns each into a sentence for the editor. */
export type TextSuggestionFailure = 'unsupported' | 'storage' | 'memory' | 'unavailable'

/** Thrown by a provider that cannot answer for a reason the editor can be told. Anything else reads as `unavailable`. */
export class TextSuggestionError extends Error {
  readonly failure: TextSuggestionFailure

  constructor(failure: TextSuggestionFailure, message = failure) {
    super(message)
    this.name = 'TextSuggestionError'
    this.failure = failure
  }
}

/**
 * Something that proposes texts for a media file. The admin never calls one on its own: an editor asks for a
 * suggestion per file and language, and the answer is only ever offered as a suggestion.
 */
export interface TextSuggestionProvider {
  /** Stable identifier; registering the same one again replaces the provider. */
  id: string
  /** The tool recorded as the origin of every text taken from this provider. */
  tool: string
  /** The model behind the tool, recorded with it. */
  model: string
  /** Content languages the provider writes in; the admin offers it for no other. */
  locales: readonly string[]
  /** Content types it accepts: an exact type such as `image/png` or a family such as `image/*`. */
  contentTypes: readonly string[]
  /** The fields it fills; `alt` and `description` when omitted. */
  fields?: readonly SuggestedField[]
  /**
   * Bytes the provider still has to download before its first answer, `0` when it is ready. Asked before each
   * request: when it answers more than `0` the editor sees the size and confirms first.
   */
  pendingDownload?: () => number | Promise<number>
  /** Answers with a text for some or all of the requested fields; a field it has nothing usable for is left out. */
  suggest: (request: SuggestionRequest) => Promise<Partial<Record<SuggestedField, string>>>
}

const providers = shallowReactive<Record<string, TextSuggestionProvider>>({})

const DEFAULT_FIELDS: readonly SuggestedField[] = ['alt', 'description']

function acceptsContentType(provider: TextSuggestionProvider, contentType: string): boolean {
  return provider.contentTypes.some(
    (accepted) =>
      accepted === contentType || (accepted.endsWith('/*') && contentType.startsWith(accepted.slice(0, -1))),
  )
}

/** Adds a provider to the media viewer. Without one the viewer offers no suggestion; call it from a Nuxt plugin. The server checks `tool` and `model` when a text taken from the provider is saved. */
export function registerTextSuggestionProvider(provider: TextSuggestionProvider): void {
  providers[provider.id] = provider
}

/**
 * The first registered provider that writes in `locale` and accepts `contentType`, an exact type or a family such as
 * `image/*`; `undefined` when none does, and then the viewer offers no suggestion.
 */
export function resolveTextSuggestionProvider(contentType: string, locale: string): TextSuggestionProvider | undefined {
  return Object.values(providers).find(
    (provider) => provider.locales.includes(locale) && acceptsContentType(provider, contentType),
  )
}

/** The fields `provider` fills: its own `fields`, else `alt` and `description`. */
export function suggestedFieldsOf(provider: TextSuggestionProvider): readonly SuggestedField[] {
  return provider.fields ?? DEFAULT_FIELDS
}

/**
 * Forgets every registered provider, so a test of a project's own provider starts from none.
 * @public
 */
export function clearTextSuggestionProviders(): void {
  for (const id of Object.keys(providers)) Reflect.deleteProperty(providers, id)
}
