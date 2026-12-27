import type { Translate } from '../actions/types'
import type { DisplayText } from './display-text'
import type { ReferenceTo, TranslationRefusal } from '../types/api'

/** The most pages a sentence names; the rest is counted. */
export const NAMED_PAGES = 5

const KNOWN = new Set([
  'lastTranslation',
  'live',
  'ownSlugMissing',
  'translationIncomplete',
  'ownParent',
  'parentMissing',
  'homeHasNoChildren',
  'homeHasNoParent',
  'cycle',
  'tooDeep',
  'taken',
  'reserved',
  'locale',
])

const BELOW = 'publishedBelowLosePath'

/** Whether `reason` has a sentence of its own that needs no values from the answer. */
export function isTranslationRefusalReason(reason: string): boolean {
  return KNOWN.has(reason)
}

/** Whether any of the refusals has a sentence that says why, beyond that the translation cannot be removed. */
export function namesReason(refusals: readonly TranslationRefusal[]): boolean {
  return refusals.some((refusal) => refusal.reason === BELOW || KNOWN.has(refusal.reason))
}

/** The records a refusal names as losing their address, at most `NAMED_PAGES`, to read their titles from. */
export function publishedBelowRefs(refusals: readonly TranslationRefusal[]): ReferenceTo[] {
  return refusals
    .filter((refusal) => refusal.reason === BELOW)
    .flatMap((refusal) => (refusal.ids ?? []).map((id) => ({ type: refusal.type, id, fields: [] })))
    .slice(0, NAMED_PAGES)
}

function listed(t: Translate, names: readonly string[], rest: number): string {
  const quoted = names.map((name) => t('translationRefusal.title', { name }))
  if (rest > 0)
    return t(rest === 1 ? 'translationRefusal.andOneMore' : 'translationRefusal.andMore', {
      names: quoted.join(', '),
      n: rest,
    })
  const last = quoted.at(-1) ?? ''
  return quoted.length === 1 ? last : t('translationRefusal.and', { names: quoted.slice(0, -1).join(', '), last })
}

function belowText(
  t: Translate,
  refusals: readonly TranslationRefusal[],
  locale: string,
  titleOf: (ref: ReferenceTo) => string | null,
): { key: string; params: Record<string, unknown> } {
  const total = refusals.reduce((sum, refusal) => sum + (refusal.count ?? refusal.ids?.length ?? 1), 0)
  const names = publishedBelowRefs(refusals).flatMap((ref) => titleOf(ref) ?? [])
  const params = { locale: locale.toUpperCase() }
  if (names.length === 0)
    return total === 1
      ? { key: 'translationRefusal.belowOne', params }
      : { key: 'translationRefusal.belowMany', params: { ...params, n: total } }
  const rest = total - names.length
  return {
    key: total === 1 ? 'translationRefusal.belowNamedOne' : 'translationRefusal.belowNamed',
    params: { ...params, names: listed(t, names, rest) },
  }
}

/**
 * One sentence per reason the removal of the `removed` translation is refused for, in the admin language.
 * `titleOf` answers the title of a record the reader may read and `null` otherwise; such a record is only counted.
 */
export function translationRefusalTexts(
  t: Translate,
  refusals: readonly TranslationRefusal[],
  removed: string,
  titleOf: (ref: ReferenceTo) => string | null,
): DisplayText[] {
  const texts = new Map<string, DisplayText>()
  const add = (key: string, params: Record<string, unknown>, message = t(key, params)): void => {
    texts.set(message, key === 'translationRefusal.other' ? message : { message, fix: t(`${key}.fix`, params) })
  }
  const below = refusals.filter((refusal) => refusal.reason === BELOW)
  for (const refusal of refusals) {
    if (refusal.reason === BELOW) {
      const locale = refusal.locale || removed
      const said = belowText(
        t,
        below.filter((entry) => (entry.locale || removed) === locale),
        locale,
        titleOf,
      )
      add(said.key, said.params)
      continue
    }
    const stays = refusal.reason === 'ownSlugMissing' || refusal.reason === 'translationIncomplete'
    const key =
      stays && refusal.locale === removed ? 'publishedInAll' : KNOWN.has(refusal.reason) ? refusal.reason : 'other'
    add(`translationRefusal.${key}`, {
      locale: (refusal.locale || removed).toUpperCase(),
      removed: removed.toUpperCase(),
    })
  }
  return [...texts.values()]
}
