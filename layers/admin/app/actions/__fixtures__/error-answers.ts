import { boundaryCast } from '#kestrel/cast'
import type { ApiErrorBody, PathPreview } from '#kestrel-admin/types/api'
import type { SaveFailure } from '../types'
import blockRowLink from './errors/block-row-link.json'
import blockSchema from './errors/block-schema.json'
import blockUnknownProperty from './errors/block-unknown-property.json'
import entryRows from './errors/entry-rows.json'
import navigationLink from './errors/navigation-link.json'
import navigationRows from './errors/navigation-rows.json'
import pageRowFile from './errors/page-row-file.json'
import pageRows from './errors/page-rows.json'
import pathLocale from './errors/path-locale.json'
import pathParentWithoutSlug from './errors/path-parent-without-slug.json'
import pathTaken from './errors/path-taken.json'
import pathTakenHidden from './errors/path-taken-hidden.json'
import previewLocale from './errors/preview-locale.json'
import previewParentMissing from './errors/preview-parent-missing.json'
import previewParentWithoutSlug from './errors/preview-parent-without-slug.json'
import previewReserved from './errors/preview-reserved.json'
import previewTaken from './errors/preview-taken.json'
import previewTakenHidden from './errors/preview-taken-hidden.json'
import redirectRule from './errors/redirect-rule.json'
import redirectSchema from './errors/redirect-schema.json'
import settingsRows from './errors/settings-rows.json'
import singleRows from './errors/single-rows.json'
import unknownField from './errors/unknown-field.json'

const failures = { blockRowLink, blockSchema, blockUnknownProperty, entryRows, navigationLink, navigationRows, pageRowFile, pageRows, pathLocale, pathParentWithoutSlug, pathTaken, pathTakenHidden, redirectRule, redirectSchema, settingsRows, singleRows, unknownField }
const previews = { previewLocale, previewParentMissing, previewParentWithoutSlug, previewReserved, previewTaken, previewTakenHidden }

/** A refused write as a booted kestrel answered it (`pnpm generate:error-fixtures`), in the form the admin's save steps receive it. */
export function answeredFailure(name: keyof typeof failures): SaveFailure {
  const { status, body } = failures[name]
  const answer = boundaryCast<ApiErrorBody>(structuredClone(body), 'json')
  return { status, code: answer.code, retryable: answer.retryable, message: answer.error, step: answer.step, details: answer.details }
}

/** A path preview as a booted kestrel answered it (`pnpm generate:error-fixtures`). */
export function answeredPreview(name: keyof typeof previews): PathPreview {
  return boundaryCast<PathPreview>(structuredClone(previews[name].body), 'json')
}
