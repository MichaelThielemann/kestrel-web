/** Whether the `regexp` of a condition occurs in `value`. */
export type ConditionMatcher = (pattern: string, value: string) => boolean

let installed: ConditionMatcher | undefined

/** Sets the matcher `evaluateCondition` judges a `regexp` with; `condition-engine` does it when it is imported. */
export function installConditionMatcher(matcher: ConditionMatcher): void {
  installed = matcher
}

/** Whether a matcher is installed, so that a `regexp` can be judged. */
export function hasConditionMatcher(): boolean {
  return installed !== undefined
}

/** The installed matcher. Throws while there is none, so that no condition is judged by another reading of its pattern. */
export function conditionMatcher(): ConditionMatcher {
  if (installed === undefined)
    throw new Error(
      'A regexp condition was judged before the pattern engine was loaded. Fix: import condition-engine first.',
    )
  return installed
}
