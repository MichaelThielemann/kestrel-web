import type { DataMedia, DataValue } from '@michaelthielemann/kestrel-delivery-static/data-format'
import type { Localized } from '../app/types/kestrel'

/** The part of the content types in `shared/model` the types of the data files are derived from. */
export type DataContentTypes = Readonly<Record<string, DataContentType>>

interface DataContentType {
  readonly kind: 'single' | 'multi'
  readonly mount?: boolean
  readonly fields: Readonly<Record<string, DataContentField>>
}

interface DataContentField {
  readonly type: string
  readonly required?: boolean
  readonly options?: readonly string[]
  readonly to?: string
}

type NameOf<Record> = keyof Record & string
type FieldsOf<Types extends DataContentTypes, Name extends NameOf<Types>> = Types[Name]['fields']
type TextStorage = 'text' | 'slug' | 'richtext' | 'time' | 'timeZone'
type PlainStorage = TextStorage | 'number' | 'date' | 'boolean' | 'enum' | 'dateRange'
type JsonPath<Field extends string> = `${Field}.${string}` | `${Field}[]` | `${Field}[].${string}`

type OwnPath<Fields extends DataContentType['fields']> = {
  [Field in NameOf<Fields>]: Fields[Field]['type'] extends 'json'
    ? JsonPath<Field>
    : Fields[Field]['type'] extends PlainStorage | 'ref'
      ? Field
      : Field | JsonPath<Field>
}[NameOf<Fields>]

type RelatedPath<Types extends DataContentTypes, Fields extends DataContentType['fields']> = {
  [Field in NameOf<Fields>]: Fields[Field] extends { readonly type: 'ref'; readonly to: infer Target extends string }
    ? string extends Target
      ? `${Field}.${string}`
      : Target extends NameOf<Types>
        ? `${Field}.${OwnPath<FieldsOf<Types, Target>>}`
        : never
    : never
}[NameOf<Fields>]

type FieldOfType<Fields extends DataContentType['fields'], Type extends string> = {
  [Field in NameOf<Fields>]: Fields[Field]['type'] extends Type ? Field : never
}[NameOf<Fields>]

type WholeField<Fields extends DataContentType['fields']> = {
  [Field in NameOf<Fields>]: Fields[Field]['type'] extends PlainStorage | 'ref' ? never : Field | JsonPath<Field>
}[NameOf<Fields>]

/** The path of a field a data file can publish: `name`, `openingHours[].day` for a member of a `json` field, `department.name` for a field of a referenced entry. */
export type DataFieldPath<Types extends DataContentTypes, Name extends NameOf<Types>> =
  OwnPath<FieldsOf<Types, Name>> | RelatedPath<Types, FieldsOf<Types, Name>>

/** What `fields` names: a {@link DataFieldPath}, or `{ whole: "openingHours" }` for everything in a `json` field, also what is added to it later. */
export type DataField<Types extends DataContentTypes, Name extends NameOf<Types>> =
  DataFieldPath<Types, Name> | { readonly whole: WholeField<FieldsOf<Types, Name>> }

type OrderedField<Fields extends DataContentType['fields']> = FieldOfType<
  Fields,
  'text' | 'slug' | 'time' | 'timeZone' | 'number' | 'date' | 'boolean' | 'enum'
>
type ConditionValue<Field extends DataContentField> = Field extends {
  readonly options: readonly (infer Option extends string)[]
}
  ? Option
  : Field['type'] extends 'boolean'
    ? boolean
    : Field['type'] extends 'number' | 'date'
      ? number
      : string

/** How the site search finds the entries of a collection without pages, and where a hit leads. */
export interface CollectionDataSearch<Types extends DataContentTypes, Name extends NameOf<Types>> {
  /** The text or rich text field that titles a hit; an entry without a value in it is no hit. Required unless the collection is a single, whose hit is titled by its name. */
  readonly title?: DataFieldPath<Types, Name>
  /** The text and rich text fields that are searched besides the title. */
  readonly text?: readonly DataFieldPath<Types, Name>[]
  /** The page that shows the entries, by its path in the default language as it is delivered, such as `/team`; the other languages follow the same page. */
  readonly page?: `/${string}`
  /** The field that refers to the page an entry has of its own, which comes before `page`. */
  readonly pageField?: FieldOfType<FieldsOf<Types, Name>, 'ref'>
  /** The id of an entry's element on `page`, with `{id}` in the place of the entry's id: `team-{id}`. */
  readonly anchor?: `${string}{id}${string}`
  /** The name visitors read for the collection, in every language of the site; without it the plural in `collectionsUi` is used. */
  readonly label?: Localized
}

/** What `shared/data.ts` says about one collection. */
export interface CollectionDataOptions<Types extends DataContentTypes, Name extends NameOf<Types>> {
  /** The fields everyone may read under `/_data/`, each by name. `id` is always written. */
  readonly fields: readonly DataField<Types, Name>[]
  /** The fields the entries are ordered by, `-date` for descending. */
  readonly sort?: readonly (OrderedField<FieldsOf<Types, Name>> | `-${OrderedField<FieldsOf<Types, Name>>}`)[]
  /** Field values an entry needs to be published, besides the live state of its workflow: `{ active: true }`. */
  readonly where?: {
    readonly [Field in OrderedField<FieldsOf<Types, Name>>]?: ConditionValue<FieldsOf<Types, Name>[Field]>
  }
  /** Splits the entries into files of this many; `useCollectionData()` reads them the same way. */
  readonly itemsPerFile?: number
  /** Fills an empty field from the default language, while the entry is public there too. */
  readonly fallback?: boolean
  /**
   * Confirms what the data files publish although visitors may not read it through the API: `true` for a collection
   * visitors have no public read of, the fields by name for a collection whose grant leaves them out.
   */
  readonly confirmPublic?: true | readonly (OwnPath<FieldsOf<Types, Name>> | NameOf<FieldsOf<Types, Name>>)[]
  /** Offers the entries to the site search as hits. Leave it out to publish the file without searching it there. */
  readonly search?: CollectionDataSearch<Types, Name>
}

/** The collections of a `shared/data.ts`, each checked against the content types it was declared with. */
export type CollectionDataMap<Types extends DataContentTypes, Named> = {
  readonly [Name in keyof Named]: Name extends NameOf<Types> ? CollectionDataOptions<Types, Name> : never
}

/** What `defineCollectionData()` returns: the content types and the collections that are published as data files. */
export interface CollectionData<
  Types extends DataContentTypes = DataContentTypes,
  Collections = Readonly<Record<string, AnyCollectionDataOptions>>,
> {
  readonly contentTypes: Types
  readonly collections: Collections
  /** The uncompressed size of a data file above which an export logs a warning; delivery-static's 4 MiB when left out. */
  readonly warnBytes?: number
}

/** The options of one collection with the names left open, as the preset reads them. */
export interface AnyCollectionDataOptions {
  readonly fields: readonly (string | { readonly whole: string })[]
  readonly sort?: readonly string[]
  readonly where?: Readonly<Record<string, string | number | boolean | undefined>>
  readonly itemsPerFile?: number
  readonly fallback?: boolean
  readonly confirmPublic?: true | readonly string[]
  readonly search?: {
    readonly title?: string
    readonly text?: readonly string[]
    readonly page?: string
    readonly pageField?: string
    readonly anchor?: string
    readonly label?: Localized
  }
}

type HeadOf<Path extends string> = Path extends `${infer Field}.${string}`
  ? Field extends `${infer List}[]`
    ? List
    : Field
  : Path extends `${infer List}[]`
    ? List
    : Path
type NamedPath<Field> = Field extends string
  ? Field
  : Field extends { readonly whole: infer Path extends string }
    ? Path
    : never
type RestOf<Path extends string, Field extends string> = Path extends Field
  ? ''
  : Path extends `${Field}[]${infer Rest}`
    ? `[]${Rest}`
    : Path extends `${Field}.${infer Rest}`
      ? `.${Rest}`
      : never

type JsonMembers<Path extends string> = { [Member in HeadOf<Path>]: JsonValue<RestOf<Path, Member>> }
type JsonElement<Rest extends string> = [Rest] extends [`.${string}`]
  ? JsonMembers<Rest extends `.${infer Path}` ? Path : never>
  : DataValue
type JsonValue<Rest extends string> = [Rest] extends [`[]${string}`]
  ? JsonElement<Rest extends `[]${infer Inner}` ? Inner : never>[] | null
  : [Rest] extends [`.${string}`]
    ? JsonElement<Rest> | null
    : DataValue

type StoredValue<Type, Storage> = Type extends TextStorage
  ? string
  : Type extends 'number' | 'date'
    ? number
    : Type extends 'boolean'
      ? boolean
      : Type extends 'dateRange'
        ? { from: number | string | null; to: number | string | null }
        : Type extends keyof Storage
          ? StoredValue<Storage[Type], unknown>
          : DataValue

type EnumValue<Field extends DataContentField> = Field extends {
  readonly options: readonly (infer Option extends string)[]
}
  ? Option
  : string

type RoutedMembers<Types extends DataContentTypes, Name extends NameOf<Types>> = Name extends 'pages'
  ? { _path: string }
  : Types[Name] extends { readonly kind: 'multi'; readonly mount: true }
    ? { _path: string }
    : unknown

type RelatedItem<Types extends DataContentTypes, Target extends string, Rest extends string, Storage> =
  Target extends NameOf<Types>
    ? { id: string; _lang?: Record<string, string> } & RoutedMembers<Types, Target> &
        Members<Types, Target, Rest extends `.${infer Path}` ? Path : never, Storage>
    : { id: string; [member: string]: DataValue }

type FieldValue<
  Types extends DataContentTypes,
  Field extends DataContentField,
  Rest extends string,
  Storage,
> = Field extends { readonly type: 'ref'; readonly to: infer Target extends string }
  ? Target extends 'media'
    ? (Target extends NameOf<Types> ? RelatedItem<Types, Target, Rest, Storage> : DataMedia) | null
    : RelatedItem<Types, Target, Rest, Storage> | null
  : Field['type'] extends 'enum'
    ? EnumValue<Field> | (Field extends { readonly required: true } ? never : null)
    : [Rest] extends ['']
      ? Field['type'] extends 'json'
        ? DataValue
        : StoredValue<Field['type'], Storage> | (Field extends { readonly required: true } ? never : null)
      : JsonValue<Rest>

type Members<Types extends DataContentTypes, Name extends NameOf<Types>, Path extends string, Storage> = {
  [Field in HeadOf<Path> & NameOf<FieldsOf<Types, Name>>]: FieldValue<
    Types,
    FieldsOf<Types, Name>[Field],
    RestOf<Path, Field>,
    Storage
  >
}

type StorageOf<FieldTypes> = {
  [Type in keyof FieldTypes]: FieldTypes[Type] extends { readonly storage: infer Stored } ? Stored : never
}

type NamedFields<Options> = Options extends { readonly fields: readonly (infer Field)[] } ? NamedPath<Field> : never

type FallbackMembers<Options> = Options extends { readonly fallback: true }
  ? { _lang?: Record<string, string> }
  : unknown

type Flat<Item> = Item extends infer Member ? { [Key in keyof Member]: Member[Key] } : never

/**
 * One entry of a data file, with the members `shared/data.ts` names. A required field holds a value, any other can be
 * `null`; a member of a `json` field is a `DataValue`, since the model does not say what it holds. `FieldTypes` are the
 * project's own field types, whose fields hold what their storage type holds.
 */
export type DataItemOf<Data, Name extends string, FieldTypes = unknown> =
  Data extends CollectionData<infer Types extends DataContentTypes, infer Collections>
    ? Name extends NameOf<Collections> & NameOf<Types>
      ? Flat<
          { id: string } & RoutedMembers<Types, Name> &
            FallbackMembers<Collections[Name]> &
            Members<Types, Name, NamedFields<Collections[Name]>, StorageOf<FieldTypes>>
        >
      : never
    : never
