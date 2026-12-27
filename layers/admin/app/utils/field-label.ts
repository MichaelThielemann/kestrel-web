import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import { BLOCK_ALIASES_FIELD } from './block-fields'
import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'
import { subFieldsOf } from './sub-fields'

/**
 * The name of a field of a collection in the admin: the label the site gives it, else the admin's own word for the block
 * aliases, which no site declares, else the name of the field as words.
 */
export function fieldLabel(
  t: Translate,
  lang: string,
  name: string,
  field: Pick<SerializedField, 'label'> | undefined,
): string {
  return (
    resolveLocalized(field?.label, lang) ??
    (name === BLOCK_ALIASES_FIELD ? t('blocks.aliasesLabel') : humanizeFieldName(name))
  )
}

/** The heading a field has in the form, where the SEO area has a heading of its own. */
export function headingLabel(t: Translate, lang: string, name: string, field: SerializedField | undefined): string {
  return name === 'seo' && !Object.keys(subFieldsOf(field)).length
    ? t('seo.sectionLabel')
    : fieldLabel(t, lang, name, field)
}
