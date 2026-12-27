import type { MaybeRef, MaybeRefOrGetter } from 'vue'

type NameOf<Item> = Exclude<keyof Item & string, `_${string}` | 'id'>
type FieldHolding<Item, Value> = {
  [Field in NameOf<Item>]: NonNullable<Item[Field]> extends Value ? Field : never
}[NameOf<Item>]
type NestedText<Item> = {
  [Field in NameOf<Item>]: NonNullable<Item[Field]> extends { id: string }
    ? `${Field}.${FieldHolding<NonNullable<Item[Field]>, string>}`
    : never
}[NameOf<Item>]

/** A text of an entry by its path: a text or rich text field, or `department.name` for one of a referenced entry. */
export type CollectionTextPath<Item> = FieldHolding<Item, string> | NestedText<Item>

/** The fields entries can be ordered by, `-date` for descending. */
export type CollectionOrder<Item> =
  FieldHolding<Item, string | number | boolean> | `-${FieldHolding<Item, string | number | boolean>}`

/** What `useCollectionData()` takes besides the name of the collection. */
export interface CollectionDataUse<Item> {
  /** The language of the entries; the one of the current page by default. */
  locale?: MaybeRefOrGetter<string>
  /** Which entries are listed. A ref it reads is followed. */
  filter?: (item: Item) => boolean
  /** Empties what `filter` reads. It is called when a link leads to an entry `filter` leaves out. */
  clearFilter?: () => void
  /** The order: a field, `-field` for descending, a ref to one, or a function that compares two entries. Without one, or with `''`, the order of `shared/data.ts`. */
  sort?: MaybeRef<CollectionOrder<Item> | '' | undefined> | ((a: Item, b: Item) => number)
  /** Entries listed at first and added by each `showMore()`; all of them by default. */
  limit?: number
  /** The texts `query` is looked up in; a match in the first one counts most. */
  search?: readonly CollectionTextPath<Item>[]
  /** The id of an entry's element, with `{id}` in the place of the entry's id, as in `search.anchor` of `shared/data.ts`: `team-{id}`. An address that ends in it shows the entry, listed before or not, and moves the focus there. `anchorOf()` gives the id to put on the element. */
  anchor?: `${string}{id}${string}`
}

/** `loading`: entries are on their way, `items` holds those already there; `unavailable`: the site serves no data file of the collection; `error`: it could not be loaded. */
export type CollectionDataStatus = 'loading' | 'ready' | 'unavailable' | 'error'
