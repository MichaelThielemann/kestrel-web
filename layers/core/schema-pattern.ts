/** Whether a pattern of `patternProperties` occurs in the name of a member, as the browser's `RegExp` reads it. */
export function matchesPattern(pattern: string, name: string): boolean {
  try {
    return new RegExp(pattern, "u").test(name);
  } catch {
    return false;
  }
}
