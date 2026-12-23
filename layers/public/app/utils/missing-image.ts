import type { InjectionKey, Ref } from 'vue'

/** Provided by a preview that shows stored content as it was; `KestrelImage` then renders `KestrelMissingImage` for an image the library no longer has. */
export const MISSING_IMAGE_PLACEHOLDER: InjectionKey<Readonly<Ref<boolean>>> = Symbol('kestrel-missing-image')
