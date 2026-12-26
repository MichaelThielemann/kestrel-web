import type { MediaNameState } from '../composables/useMediaNames'

/** What is known about the name of a file or record: the name once it is read, else how far the reading is. */
export interface ValueName {
  name?: string
  state: MediaNameState
}

/**
 * What the person calls the file or record behind an id. With a `collection` the id is a record of it, named by
 * `labelField` or by its title; without one it is a file.
 */
export type ValueNames = (id: string, collection?: string, labelField?: string) => ValueName
