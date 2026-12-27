import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { slugFromWire, type StartPage } from './edit-form'
import { isTextField } from './field-content'
import { fitAddress } from './kestrel/address'

/**
 * The localized values of `source` to write into another translation. A text the default language leaves empty is copied
 * as an empty text; the `null` of any other language is a text never entered there and stays `null`.
 */
export function translationSourceValues(
  fields: Record<string, SerializedField>,
  source: Record<string, unknown>,
  startPage?: StartPage,
  fromDefault = true,
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [name, field] of Object.entries(fields)) {
    if (!field.localized || !Object.prototype.hasOwnProperty.call(source, name)) continue
    out[name] =
      field.type === 'slug'
        ? fitAddress(slugFromWire(source[name], startPage?.field === name ? startPage.slug : undefined))
        : fromDefault && isTextField(field)
          ? (source[name] ?? '')
          : source[name]
  }
  return out
}
