import { shallowRef } from 'vue'
import type { PatternMatcher } from '@michaelthielemann/kestrel-contracts/helpers/value-rules'

/** Judges a pattern rule, once the engine for it is loaded; absent until then, and a pattern rule is not judged. */
export const ruleMatcher = shallowRef<PatternMatcher>()
