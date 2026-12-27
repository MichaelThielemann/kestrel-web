import type { Document } from '#kestrel-admin/types/api'
import { preparePatterns } from '../../composables/usePatternEngine'
import type { SerializedBlock, SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import type { ActionStep } from '#kestrel-core/app/utils/actions'
import type { FieldTypes } from '#kestrel-core/field-types'
import { failureText, outcomeWords } from '../../utils/api-failure'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import {
  copyBody,
  hasTranslation,
  MAX_SLUG_ATTEMPTS,
  skippedUniqueFields,
  slugFieldsOf,
} from '../../utils/duplicate-record'
import { numberedAddress } from '../../utils/kestrel/address'
import { fieldErrorsFromDetails } from '../../utils/edit-form'
import { humanizeFieldName } from '../../utils/humanize'
import { mediaTypeText } from '../../utils/media-type-text'
import { BLOCKS_FIELD } from '../../utils/block-fields'
import { missingText } from '../../utils/refusal-lines'
import { strayLine, strayPlaces } from '../../utils/stray-note'
import { withoutStrays } from '../../utils/stray-values'
import { defineUiStep } from '../define'
import type { ActionDeps, ApiFailure, Translate, WithDeps } from '../types'
import { toastFailure } from './notify'

/** What `duplicateRecord` collects on its way: the record as read and the copy as created. */
export interface DuplicateOutcome {
  source?: Record<string, unknown>
  copy?: Document
  /** Labels of the unique fields the copy left empty. */
  skipped?: string[]
  /** What the copy leaves out because the website no longer knows it, each with its place. */
  leftOut?: string[]
}

export interface DuplicateTarget extends WithDeps {
  collection: string
  locale: string
  translatable: boolean
  fields: Record<string, SerializedField>
  workflow?: Workflow
  blocksEnabled: boolean
  blocks: readonly SerializedBlock[]
  fieldTypes: FieldTypes
  titleSuffix: string
  genId: () => string
}

type Failure = Pick<ApiFailure, 'status' | 'code' | 'reached' | 'details'>

function fieldLabel(fields: Record<string, SerializedField>, name: string, lang: string | undefined): string {
  return resolveLocalized(fields[name]?.label, lang ?? 'en') ?? humanizeFieldName(name)
}

function failureLead(
  t: Translate,
  failure: Failure,
  fields: Record<string, SerializedField>,
  lang: string | undefined,
): string {
  switch (failure.code) {
    case 'NOT_FOUND':
      return t('duplicate.gone')
    case 'FORBIDDEN':
      return t('duplicate.forbidden')
    case 'VALIDATION': {
      const first = fieldErrorsFromDetails(failure.details, Object.keys(fields))[0]
      return first
        ? t('duplicate.fieldInvalid', { field: fieldLabel(fields, first.field, lang) })
        : t('duplicate.failed')
    }
    case 'MEDIA_TYPE_NOT_ACCEPTED': {
      const ref = (failure.details?.refs ?? []).find(
        (entry) => entry.contentType !== undefined && entry.accept !== undefined,
      )
      if (!ref) return t('duplicate.failed')
      return `${t('duplicate.fieldInvalid', { field: fieldLabel(fields, ref.field, lang) })} ${mediaTypeText(t, ref.accept ?? [], ref.contentType ?? '')}`
    }
    default:
      return t('duplicate.failed')
  }
}

/**
 * Toasts why a record could not be read or copied and returns the text. An answered 4xx refusal, such as a record that
 * is gone or a refused permission, reads as its sentence alone; a lost answer to the create request adds that the
 * copy may exist.
 */
export function toastDuplicateFailure(
  deps: ActionDeps,
  failure: Failure,
  fields: Record<string, SerializedField>,
  creating: boolean,
): string {
  const lead = failureLead(deps.t, failure, fields, deps.lang?.())
  const sent = creating ? { ...failure, outcome: outcomeWords(deps.t, 'duplicate') } : failure
  toastFailure(deps, lead, sent)
  return failureText(deps.t, lead, sent)
}

const isPathConflict = (failure: Failure): boolean =>
  failure.code === 'CONFLICT' && (failure.details?.conflicts?.length ?? 0) > 0

/**
 * Creates the copy of the record read before. Its slugs are numbered from `-2` on until the server accepts them;
 * only a path conflict moves on to the next number. A field that points at a deleted file or entry is empty in the copy and
 * named in `leftOut`. Any other refusal stops the action with a toast and creates
 * nothing.
 */
export function duplicateCreate<I extends DuplicateTarget>(): ActionStep<I, DuplicateOutcome> {
  return defineUiStep<I, DuplicateOutcome>('duplicate.create', async (ctx) => {
    const {
      deps,
      collection,
      locale,
      translatable,
      fields,
      workflow,
      blocksEnabled,
      blocks,
      fieldTypes,
      titleSuffix,
      genId,
    } = ctx.input
    const source = ctx.result?.source
    if (!source) throw new Error('duplicate.create needs the record read first')

    if (!hasTranslation(source, locale, translatable)) {
      const text = deps.t('duplicate.untranslated', { locale: locale.toUpperCase() })
      deps.toast.info({ message: text, fix: deps.t('duplicate.untranslated.fix') })
      ctx.fail(text)
    }

    const skipped = skippedUniqueFields(fields, source).map((name) => fieldLabel(fields, name, deps.lang?.()))
    const preparing = preparePatterns(fields, blocks)
    if (preparing) await preparing
    const { values: known, strays } = withoutStrays(
      source,
      Object.keys(source),
      blocksEnabled ? BLOCKS_FIELD : '',
      { fields, blocks, fieldTypes },
      { dropBlocks: true },
    )
    const leftOut = strayPlaces(deps.t, deps.lang?.() ?? 'en', strays, source, { fields, blocks }).map((place) =>
      strayLine(deps.t, place),
    )
    const body = copyBody({ fields, source: known, locale, translatable, workflow, blocksEnabled, titleSuffix, genId })
    const slugFields = slugFieldsOf(fields).filter((name) => typeof body[name] === 'string' && body[name] !== '')
    const bases = new Map(slugFields.map((name) => [name, String(body[name])]))
    const route = deps.capabilities.verbRoute(collection, 'create')
    const attempts = slugFields.length > 0 ? MAX_SLUG_ATTEMPTS : 1
    let gone: readonly { field: string; to: string }[] = []

    for (let attempt = 1; attempt <= attempts; attempt++) {
      const attemptBody = {
        ...body,
        ...Object.fromEntries(gone.map(({ field }) => [field, null])),
        ...Object.fromEntries([...bases].map(([name, base]) => [name, numberedAddress(base, attempt + 1)])),
      }
      try {
        const copy = await deps.api<Document>(route, { body: attemptBody })
        const emptied = gone.map(({ field, to }) =>
          deps.t('duplicate.missing', {
            field: fieldLabel(fields, field, deps.lang?.()),
            cause: missingText(deps.t, to),
          }),
        )
        ctx.result = { ...ctx.result, skipped, leftOut: [...leftOut, ...emptied], copy }
        return
      } catch (e) {
        const failure = toApiError(e)
        if (isPathConflict(failure) && attempt < attempts) continue
        const refs = failure.code === 'DANGLING_REF' ? (failure.details?.refs ?? []) : []
        if (gone.length === 0 && refs.length > 0) {
          gone = refs
          attempt -= 1
          continue
        }
        if (isPathConflict(failure)) {
          const text = deps.t('duplicate.slugTaken')
          deps.toast.info({ message: text, fix: deps.t('duplicate.slugTaken.fix') })
          ctx.fail(text)
        }
        ctx.fail(toastDuplicateFailure(deps, failure, fields, true))
      }
    }
  })
}
