import { computed, ref, shallowRef } from 'vue'
import type { Ref } from 'vue'
import type { Document, TranslationState } from '#kestrel-admin/types/api'
import type { ActionDeps } from '../actions/types'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay, isAnsweredRefusal } from '../utils/api-failure'
import type { DisplayText } from '../utils/display-text'
import { recordTitle } from '../utils/record-title'

export interface UseEditFormLocaleOptions {
  deps: ActionDeps
  collection: string
  id: string
  mode: Ref<'multi' | 'single'>
  translatable: Ref<boolean>
  locale: Ref<string>
  primaryLocale: Ref<string>
  contentLocales: Ref<string[]>
  /** The collection's fields, which tell how a record is named; without them the name is the `title`. */
  fields?: Ref<Record<string, { type: string }>>
}

export function useEditFormLocale(opts: UseEditFormLocaleOptions) {
  const { deps, collection, id, mode, translatable, locale, primaryLocale, contentLocales } = opts
  const { api, capabilities } = deps

  const translations = ref<Record<string, boolean>>({})
  const copied = ref(false)
  const source = shallowRef<Document | null>(null)
  const sourceFailure = ref<DisplayText>('')
  const staleByLocale = ref<Record<string, boolean>>({})
  const primaryTitle = computed(() => recordTitle(opts.fields?.value ?? { title: { type: 'text' } }, source.value ?? {}))

  const missingTranslation = computed(
    () => mode.value === 'multi' && id !== 'new' && translatable.value && translations.value[locale.value] === false,
  )

  const copySourceLocales = computed(() =>
    contentLocales.value.filter((l) => l !== locale.value && translations.value[l] === true),
  )
  const copySourceDefault = computed(() =>
    copySourceLocales.value.includes(primaryLocale.value) ? primaryLocale.value : (copySourceLocales.value[0] ?? ''),
  )
  const showCopyTranslation = computed(() => missingTranslation.value && !copied.value && copySourceLocales.value.length > 0)

  function readTranslations(row: Document | null): Record<string, boolean> {
    if (!row) return {}
    return row._translations ? { ...row._translations } : { [locale.value]: row.title != null }
  }

  function setTranslations(row: Document | null) {
    translations.value = readTranslations(row)
  }

  async function readSource() {
    source.value = null
    sourceFailure.value = ''
    if (!translatable.value || locale.value === primaryLocale.value || (mode.value === 'multi' && id === 'new')) return
    const route = mode.value === 'single'
      ? capabilities.verbRoute(collection, capabilities.hasVerb(collection, 'getAny') ? 'getAny' : 'get')
      : capabilities.verbRoute(collection, 'readAny', { id })
    try {
      source.value = await api<Document>(route, { query: { locale: primaryLocale.value } })
    } catch (error) {
      source.value = null
      const failure = toApiError(error)
      if (!isAnsweredRefusal(failure)) sourceFailure.value = apiErrorDisplay(deps.t, error, deps.t('editor.translationSourceFailed', { locale: primaryLocale.value.toUpperCase() }))
    }
  }

  function applyState(state: TranslationState) {
    staleByLocale.value = Object.fromEntries(Object.entries(state.locales).map(([loc, entry]) => [loc, entry.stale]))
  }

  async function refreshState() {
    if ((mode.value === 'multi' && id === 'new') || !translatable.value || !capabilities.hasVerb(collection, 'translationState')) {
      staleByLocale.value = {}
      return
    }
    try {
      applyState(await api<TranslationState>(capabilities.verbRoute(collection, 'translationState', { id })))
    } catch {
      staleByLocale.value = {}
    }
  }

  function loadTranslationContext() {
    return Promise.all([readSource(), refreshState()]).then(() => undefined)
  }

  const currentStale = computed(() => staleByLocale.value[locale.value] === true)

  function markCopied() {
    copied.value = true
  }

  return {
    translations,
    copied,
    source,
    sourceFailure,
    retrySource: readSource,
    staleByLocale,
    currentStale,
    applyState,
    refreshState,
    primaryTitle,
    missingTranslation,
    copySourceLocales,
    copySourceDefault,
    showCopyTranslation,
    setTranslations,
    loadTranslationContext,
    markCopied,
  }
}
