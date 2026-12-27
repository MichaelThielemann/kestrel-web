import type { InjectionKey, Ref } from 'vue'

/** The id of a line outside a field's frame that describes its control, such as a note under it. */
export const fieldDescriptionKey: InjectionKey<Ref<string | undefined> | undefined> =
  Symbol('kestrel-field-description')
