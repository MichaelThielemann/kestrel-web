import { matchesPattern } from "@michaelthielemann/kestrel-validate-jsonschema/patterns";
import { installConditionMatcher } from "./condition-matcher";
import { UntranslatablePattern, re2Pattern } from "./condition-pattern";

export { matchesPattern };

const matchers = new Map<string, (value: string) => boolean>();

function matcherOf(pattern: string): (value: string) => boolean {
  let own: RegExp;
  try {
    own = new RegExp(pattern, "u");
  } catch {
    return () => false;
  }
  try {
    const translated = re2Pattern(pattern);
    return (value) => matchesPattern(translated, value);
  } catch (error) {
    if (!(error instanceof UntranslatablePattern)) throw error;
    return (value) => own.test(value);
  }
}

/**
 * Whether the `regexp` of a condition, a JavaScript pattern with the `u` flag, occurs in `value`, judged by the
 * engine the server checks with. A pattern that engine cannot state, which the server never judges, is read by
 * JavaScript, and one that is not valid matches nothing.
 */
export function matchesCondition(pattern: string, value: string): boolean {
  let matcher = matchers.get(pattern);
  if (matcher === undefined) {
    matcher = matcherOf(pattern);
    matchers.set(pattern, matcher);
  }
  return matcher(value);
}

installConditionMatcher(matchesCondition);
