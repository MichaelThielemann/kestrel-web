import { omissionName, OMIT_FIELDS, type OmissionReason, type RestoreOmission } from '#kestrel-core/trash-restore'
import type { CatalogKey } from '../i18n/define'
import type { Translate } from '../actions/types'
import { inFormOrder, placeName, placeValue, type GapDocument, type GapSchema } from './gap-places'
import { namedValue } from './stray-note'
import { holdsNothing } from './stray-values'

/** What the person agreed to for one entry of the trash: that it is public again, and the parts it comes back without. */
export interface RestoreAgreement {
  confirmed?: boolean
  omit?: readonly RestoreOmission[]
}

/** The query of a restore the person agreed to; none without a consent. It names exactly the parts of the question, so that the server asks again about any other. */
export function agreementQuery({ confirmed, omit = [] }: RestoreAgreement): Record<string, unknown> | undefined {
  if (confirmed !== true && omit.length === 0) return undefined
  return {
    ...(confirmed === true ? { confirmed: true } : {}),
    ...(omit.length > 0 ? { [OMIT_FIELDS]: omit.map(omissionName).join(',') } : {}),
  }
}

const CAUSES: Record<OmissionReason, CatalogKey> = {
  'no-field': 'trash.omitted.no-field',
  'value-mismatch': 'trash.omitted.value-mismatch',
  'value-taken': 'trash.omitted.value-taken',
  'markup-too-deep': 'trash.omitted.markup-too-deep',
  'frames-too-complex': 'trash.omitted.frames-too-complex',
  'formatting-too-complex': 'trash.omitted.formatting-too-complex',
}

/** The catalog key of why a part cannot come back; a reason this admin does not know has a general one. */
export const omissionKey = (reason: string): CatalogKey =>
  new Map<string, CatalogKey>(Object.entries(CAUSES)).get(reason) ?? 'trash.omitted.other'

const pointerOf = ({ field, path }: RestoreOmission): string =>
  path ?? `/${field.replace(/~/g, '~0').replace(/\//g, '~1')}`

/** How to keep what an entry of the trash comes back without: the content of a removed field needs its field, anything else is entered again. `admin`: the reader sets up the fields. */
export function omissionFix(t: Translate, omissions: readonly RestoreOmission[], admin: boolean): string {
  const undeclared = ({ reason }: RestoreOmission): boolean => reason === 'no-field' || reason === 'value-taken'
  return [
    ...(omissions.some(undeclared) ? [t(admin ? 'trash.omit.adminFix' : 'trash.omit.fix')] : []),
    ...(omissions.every(undeclared) ? [] : [t('trash.omit.enterFix')]),
  ].join(' ')
}

/** What an entry of the trash comes back without: a line per cause, with all fields and blocks in the order of the form, a field with the value it had. `document` holds the fields the entry had, or `null` where they are not known. */
export function omissionLines(
  t: Translate,
  lang: string,
  omissions: readonly RestoreOmission[],
  document: GapDocument,
  schema: GapSchema,
): string[] {
  const causes = new Map<CatalogKey, RestoreOmission[]>()
  const named = (pointer: string): string => {
    const [name, value] = [
      placeName(pointer, document, schema, lang, t),
      placeValue(pointer, document, schema, lang, t),
    ]
    return holdsNothing(value) ? name : namedValue(t, lang, name, value)
  }
  for (const omission of omissions)
    causes.set(omissionKey(omission.reason), [...(causes.get(omissionKey(omission.reason)) ?? []), omission])
  return [...causes].map(([key, found]) => {
    const names = [
      ...new Set(
        inFormOrder(found, pointerOf, document, schema, lang, t).map((omission) => named(pointerOf(omission))),
      ),
    ]
    return t(key, { places: names.join(', ') })
  })
}
