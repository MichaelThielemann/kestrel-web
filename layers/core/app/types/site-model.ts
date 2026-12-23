import type { BuiltinFieldType, StorageFieldType } from '../../field-types'

/** What a navigation link points to: a page of the site, a URL, an e-mail address or a phone number. */
export type NavigationLinkType = 'internal' | 'external' | 'email' | 'tel'

/** A link of the site navigation as the settings answer it, an internal one with its resolved `path`. */
export interface NavigationLink {
  type: NavigationLinkType
  path?: string
  broken?: boolean
  url?: string
  email?: string
  tel?: string
  hash?: string
  label?: string
}

/** One entry of the site navigation, with its children one level down. */
export interface NavigationItem {
  label: string
  link: NavigationLink
  target?: '_self' | '_blank'
  children?: NavigationItem[]
}

/** What the public site does with a page that has no translation into the visited locale: answer 404, or redirect to its default-locale path. */
export type UntranslatedPagesPolicy = 'notFound' | 'redirect'

/** Any text; written this way, TypeScript keeps the literal a model declares, such as the `'team'` of `to: 'team'`. */
export type ModelText = 'media' | (string & Record<never, never>)

/**
 * A field of the content model in `shared/model`: a storage type, a field type kestrel-web builds in (`dateRange`), or one of `Custom`, the names of the
 * project's own field types (`keyof typeof fieldTypes`).
 */
export interface ContentModelField<Custom extends string = never> {
  type: StorageFieldType | BuiltinFieldType | Custom
  required?: boolean
  unique?: boolean
  localized?: boolean
  options?: ModelText[]
  to?: ModelText
}

/** A collection of the content model in `shared/model`; `mount: true` places a multi collection's documents under a page. */
export interface ContentModelType<Custom extends string = never> {
  kind: 'single' | 'multi'
  fields: Record<string, ContentModelField<Custom>>
  mount?: boolean
  /**
   * Secondary indexes of the collection's table, each a list of field names of the collection or `createdAt` and
   * `updatedAt`: `[['slug'], ['status', 'updatedAt']]`. An index never changes a result, only what a read costs. A
   * localized field in an index is built once per locale. `presetModuleConfig()` passes the lists to `content-default`
   * as its `indexes`; none exists unless declared.
   */
  indexes?: readonly (readonly string[])[]
}
