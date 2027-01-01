import { computed, nextTick, onUnmounted, reactive, ref, watch, type Ref } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import type { MediaMetaLoaded } from '../utils/media-meta'
import { errorIdOf } from '../utils/api-failure'
import {
  originKind,
  originsForSave,
  type MediaTextOrigin,
  type MediaTextOrigins,
  type TakenSuggestion,
  type TextOriginKind,
} from '../utils/text-origin'
import {
  resolveTextSuggestionProvider,
  SUGGESTED_FIELDS,
  suggestedFieldsOf,
  TextSuggestionError,
  type SuggestedField,
  type SuggestionProgress,
  type TextSuggestionFailure,
} from '../utils/text-suggestions'

export type SuggestionPhase = 'idle' | 'checking' | 'confirm' | 'loading' | 'empty' | 'same' | 'failed'

export type SuggestionStage = 'download' | 'suggest'

/** What the polite live region says; the viewer turns each into a sentence. */
export type SuggestionAnnouncement = 'download' | 'suggest' | 'filled' | 'filledAndOffered' | 'offered' | 'accepted'

/** The control the editor's focus should land on after an action. */
export type SuggestionFocus = 'request' | 'confirm' | 'cancel' | { field: SuggestedField }

export interface SuggestionFailure {
  kind: TextSuggestionFailure
  /** The id of the request a server-backed provider failed on, for a support report; absent when the failure did not come from a request. */
  errorId?: string
}

/**
 * What a replaced file made of the suggestions: a text taken for the previous file is still in its field, its request
 * was stopped, or only its offers were removed.
 */
export type SuggestionOutdated = 'taken' | 'stopped' | 'offers'

const REFUSALS: readonly TextSuggestionFailure[] = ['unsupported', 'storage', 'memory']

export interface TextSuggestionOptions {
  file: () => MediaItem | null
  /** The content language of the texts on screen. */
  locale: () => string
  /** The viewer is open and its texts are editable and loaded. */
  active: () => boolean
  /** The server accepts a text origin, so a suggestion can be recorded as one. */
  recordable: () => boolean
  /** What the server holds for the texts of `locale`. */
  loaded: () => MediaMetaLoaded
  /** The origin the server holds for each of those texts. */
  stored: () => Partial<Record<SuggestedField, MediaTextOrigin | null>>
  texts: Record<SuggestedField, Ref<string>>
  /** Moves the editor's focus; `byEditor` is false for a change that came from the provider's answer, which must not pull focus out of what the editor is doing. */
  focus: (target: SuggestionFocus, byEditor: boolean) => void
}

/**
 * The editor's side of a text suggestion: asks the provider registered for the file and language, fills an empty field
 * as an ordinary unsaved edit and offers a text for a filled one. Nothing is requested on its own; every state ends in a
 * field the editor can still change, and `originsFor` says which origin each changed text is saved with.
 */
export function useTextSuggestions(options: TextSuggestionOptions) {
  const provider = computed(() => {
    const file = options.file()
    return file === null ? undefined : resolveTextSuggestionProvider(file.contentType, options.locale())
  })
  const available = computed(() => provider.value !== undefined && options.active() && options.recordable())

  const phase = ref<SuggestionPhase>('idle')
  const failure = ref<SuggestionFailure>({ kind: 'unavailable' })
  const progress = ref<SuggestionProgress | null>(null)
  const downloading = ref(false)
  const pendingBytes = ref(0)
  const announcement = ref<SuggestionAnnouncement | null>(null)
  const unsupported = ref<readonly string[]>([])
  const taken = reactive<Partial<Record<SuggestedField, TakenSuggestion>>>({})
  const offers = reactive<Partial<Record<SuggestedField, TakenSuggestion>>>({})
  const hasSuggestions = computed(() => Object.keys(taken).length + Object.keys(offers).length > 0)
  const withdrawn = ref<Exclude<SuggestionOutdated, 'taken'> | null>(null)
  const stale = ref<readonly SuggestedField[]>([])
  const outdated = computed<SuggestionOutdated | null>(() => (stale.value.length > 0 ? 'taken' : withdrawn.value))
  const stage = computed<SuggestionStage>(() => progress.value?.stage ?? (downloading.value ? 'download' : 'suggest'))
  const refused = computed(() => provider.value !== undefined && unsupported.value.includes(provider.value.id))

  let controller: AbortController | null = null
  let run = 0
  let replacedSize: number | undefined

  function stop() {
    run++
    controller?.abort()
    controller = null
  }

  function reset() {
    stop()
    phase.value = 'idle'
    progress.value = null
    announcement.value = null
    withdrawn.value = null
    stale.value = []
    replacedSize = undefined
    for (const field of Object.keys(taken)) Reflect.deleteProperty(taken, field)
    for (const field of Object.keys(offers)) Reflect.deleteProperty(offers, field)
  }

  function outdate(size?: number) {
    replacedSize = size
    const running = phase.value === 'checking' || phase.value === 'loading'
    if (running) {
      stop()
      progress.value = null
    }
    if (running || phase.value === 'empty' || phase.value === 'same' || phase.value === 'failed') phase.value = 'idle'
    const offered = Object.keys(offers)
    for (const field of offered) Reflect.deleteProperty(offers, field)
    const left = SUGGESTED_FIELDS.filter((field) => taken[field])
    if (left.length === 0 && !running && offered.length === 0) return
    announcement.value = null
    stale.value = left
    withdrawn.value = left.length > 0 ? null : running ? 'stopped' : 'offers'
  }

  async function request() {
    const chosen = provider.value
    if (
      !chosen ||
      !available.value ||
      refused.value ||
      phase.value === 'checking' ||
      phase.value === 'confirm' ||
      phase.value === 'loading'
    )
      return
    const mine = ++run
    announcement.value = null
    withdrawn.value = null
    downloading.value = false
    phase.value = 'checking'
    options.focus('cancel', true)
    try {
      const bytes = (await chosen.pendingDownload?.()) ?? 0
      if (mine !== run) return
      if (bytes > 0) {
        pendingBytes.value = bytes
        phase.value = 'confirm'
        options.focus('confirm', true)
        return
      }
    } catch (error) {
      if (mine === run) fail(error)
      return
    }
    await ask(mine)
  }

  async function confirm() {
    if (phase.value !== 'confirm') return
    withdrawn.value = null
    downloading.value = true
    options.focus('cancel', true)
    await ask(++run)
  }

  function fail(error: unknown) {
    const kind = error instanceof TextSuggestionError ? error.failure : 'unavailable'
    if (REFUSALS.includes(kind)) {
      failure.value = { kind }
      const chosen = provider.value
      if (kind === 'unsupported' && chosen) unsupported.value = [...unsupported.value, chosen.id]
    } else {
      const errorId = errorIdOf(toApiError(error))
      console.error('text suggestion failed', error)
      failure.value = errorId === undefined ? { kind } : { kind, errorId }
    }
    phase.value = 'failed'
    options.focus('request', false)
  }

  async function ask(mine: number) {
    const chosen = provider.value
    const file = options.file()
    if (!chosen || !file) return
    const abort = new AbortController()
    controller = abort
    phase.value = 'loading'
    progress.value = null
    announcement.value = downloading.value ? 'download' : 'suggest'
    try {
      const answer = await chosen.suggest({
        file: { id: file.id, filename: file.filename, contentType: file.contentType, url: file.path },
        locale: options.locale(),
        fields: suggestedFieldsOf(chosen),
        signal: abort.signal,
        onProgress: (value) => {
          if (mine !== run) return
          const before = stage.value
          progress.value = value
          if (before !== stage.value && stage.value === 'suggest') announcement.value = 'suggest'
        },
      })
      if (mine !== run) return
      apply(answer, { tool: chosen.tool, model: chosen.model })
    } catch (error) {
      if (mine === run && !abort.signal.aborted) fail(error)
    } finally {
      if (controller === abort) controller = null
    }
  }

  function apply(answer: Partial<Record<SuggestedField, string>>, source: { tool: string; model: string }) {
    const filled: SuggestedField[] = []
    const offered: SuggestedField[] = []
    const same: SuggestedField[] = []
    for (const field of SUGGESTED_FIELDS) {
      const text = answer[field] ?? ''
      const current = options.texts[field].value
      if (text.trim() === '') continue
      if (text === current) {
        same.push(field)
        continue
      }
      if (current === '') {
        options.texts[field].value = text
        taken[field] = { text, ...source }
        filled.push(field)
      } else {
        offers[field] = { text, ...source }
        offered.push(field)
      }
    }
    const answered = filled.length + offered.length > 0
    stale.value = answered ? [] : stale.value.filter((field) => !same.includes(field))
    phase.value = answered ? 'idle' : same.length > 0 ? 'same' : 'empty'
    if (!answered) {
      announcement.value = null
      options.focus('request', false)
      return
    }
    announcement.value = filled.length === 0 ? 'offered' : offered.length === 0 ? 'filled' : 'filledAndOffered'
    const first = filled[0]
    options.focus(first ? { field: first } : 'request', false)
  }

  function cancel() {
    stop()
    phase.value = 'idle'
    progress.value = null
    announcement.value = null
    options.focus('request', true)
  }

  function accept(field: SuggestedField) {
    const offer = offers[field]
    if (!offer) return
    options.texts[field].value = offer.text
    taken[field] = offer
    Reflect.deleteProperty(offers, field)
    announcement.value = null
    void nextTick(() => {
      announcement.value = 'accepted'
    })
    options.focus({ field }, true)
  }

  function dismiss(field: SuggestedField) {
    Reflect.deleteProperty(offers, field)
    options.focus({ field }, true)
  }

  function originOf(field: SuggestedField): TextOriginKind | null {
    return originKind(options.texts[field].value, taken[field], options.stored()[field], options.loaded()[field])
  }

  function originsFor(changed: Partial<Record<SuggestedField, string | null>>): MediaTextOrigins {
    return originsForSave(changed, taken, options.stored())
  }

  const stops = [
    ...SUGGESTED_FIELDS.map((field) =>
      watch(options.texts[field], (value) => {
        if (value !== '') return
        Reflect.deleteProperty(taken, field)
        stale.value = stale.value.filter((other) => other !== field)
      }),
    ),
    watch([() => options.locale(), () => options.file()?.id, () => options.active()], reset),
    watch([() => options.file()?.id, () => options.file()?.size], ([id, size], [before, was]) => {
      const own = size !== undefined && size === replacedSize
      replacedSize = undefined
      if (id === before && size !== was && !own) outdate()
    }),
  ]
  onUnmounted(() => {
    for (const stopWatching of stops) stopWatching()
    stop()
  })

  return reactive({
    provider,
    available,
    refused,
    phase,
    failure,
    progress,
    stage,
    pendingBytes,
    announcement,
    taken,
    offers,
    hasSuggestions,
    outdated,
    request,
    confirm,
    cancel,
    accept,
    dismiss,
    reset,
    outdate,
    originOf,
    originsFor,
  })
}
