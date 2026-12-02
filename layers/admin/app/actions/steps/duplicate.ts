import type { Document } from '#kestrel-admin/types/api'
import type { SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import type { ActionStep } from '#kestrel-core/app/utils/actions'
import { failureText, toApiError } from '../../composables/useApi'
import { copyBody, hasTranslation, MAX_SLUG_ATTEMPTS, numberedSlug, slugFieldsOf } from '../../utils/duplicate-record'
import { fieldErrorsFromDetails } from '../../utils/edit-form'
import { humanizeFieldName } from '../../utils/humanize'
import { defineUiStep } from '../define'
import type { ApiFailure, Translate, WithDeps } from '../types'

/** What `duplicateRecord` collects on its way: the record as read and the copy as created. */
export interface DuplicateOutcome {
  source?: Record<string, unknown>
  copy?: Document
}

export interface DuplicateTarget extends WithDeps {
  collection: string
  locale: string
  translatable: boolean
  fields: Record<string, SerializedField>
  workflow?: Workflow
  blocksEnabled: boolean
  titleSuffix: string
  genId: () => string
}

type Failure = Pick<ApiFailure, 'status' | 'code' | 'reached' | 'details'>

function fieldLabel(fields: Record<string, SerializedField>, name: string, lang: string | undefined): string {
  return resolveLocalized(fields[name]?.label, lang ?? 'en') ?? humanizeFieldName(name)
}

/** What an editor reads when a record could not be read or copied: wording by the kind of failure, never a status code, an error id or the server's own text. */
export function duplicateFailureText(t: Translate, failure: Failure, fields: Record<string, SerializedField>, lang: string | undefined): string {
  if (failure.reached === false) return t('duplicate.unreached')
  switch (failure.code) {
    case 'UNAUTHENTICATED': return failureText(t, '', failure)
    case 'NOT_FOUND': return t('duplicate.gone')
    case 'FORBIDDEN': return t('duplicate.forbidden')
    case 'VALIDATION': {
      const first = fieldErrorsFromDetails(failure.details, Object.keys(fields))[0]
      return first ? t('duplicate.fieldInvalid', { field: fieldLabel(fields, first.field, lang) }) : t('duplicate.failed')
    }
    default: return t('duplicate.failed')
  }
}

const isPathConflict = (failure: Failure): boolean => failure.code === 'CONFLICT' && (failure.details?.conflicts?.length ?? 0) > 0

/**
 * Creates the copy of the record read before. Its slugs are numbered from `-2` on until the server accepts them;
 * only a path conflict moves on to the next number, any other refusal stops the action with a toast and creates
 * nothing.
 */
export function duplicateCreate<I extends DuplicateTarget>(): ActionStep<I, DuplicateOutcome> {
  return defineUiStep<I, DuplicateOutcome>('duplicate.create', async (ctx) => {
    const { deps, collection, locale, translatable, fields, workflow, blocksEnabled, titleSuffix, genId } = ctx.input
    const source = ctx.result?.source
    if (!source) throw new Error('duplicate.create needs the record read first')

    if (!hasTranslation(source, locale, translatable)) {
      deps.toast.error(deps.t('duplicate.untranslated', { locale: locale.toUpperCase() }))
      ctx.fail('duplicate.untranslated')
    }

    const body = copyBody({ fields, source, locale, translatable, workflow, blocksEnabled, titleSuffix, genId })
    const slugFields = slugFieldsOf(fields).filter((name) => typeof body[name] === 'string' && body[name] !== '')
    const bases = new Map(slugFields.map((name) => [name, String(body[name])]))
    const route = deps.capabilities.verbRoute(collection, 'create')
    const attempts = slugFields.length > 0 ? MAX_SLUG_ATTEMPTS : 1

    for (let attempt = 1; attempt <= attempts; attempt++) {
      const attemptBody = { ...body, ...Object.fromEntries([...bases].map(([name, base]) => [name, numberedSlug(base, attempt + 1)])) }
      try {
        ctx.result = { ...ctx.result, copy: await deps.api<Document>(route, { body: attemptBody }) }
        return
      } catch (e) {
        const failure = toApiError(e)
        if (isPathConflict(failure) && attempt < attempts) continue
        const text = isPathConflict(failure) ? deps.t('duplicate.slugTaken') : duplicateFailureText(deps.t, failure, fields, deps.lang?.())
        deps.toast.error(text)
        ctx.fail(text)
      }
    }
  })
}
