import type { ApiErrorDetails, ApiSchemaProblem } from '#kestrel-admin/types/api'

/**
 * The `details.problems` of an answer refused by the JSON-schema check of `target` (`<collection>.<field>`), as
 * the check's step names it; `null` when another step refused it or the answer carries no problems.
 */
export function schemaProblemsOf(
  failure: { step?: string; details?: ApiErrorDetails },
  target: string,
): ApiSchemaProblem[] | null {
  const problems = failure.details?.problems
  if (failure.step !== `validate.check:${target}` || !Array.isArray(problems) || problems.length === 0) return null
  return withoutNullBranch(
    problems.filter((problem) => typeof problem?.path === 'string' && typeof problem.message === 'string'),
  )
}

const within = (path: string, place: string): boolean =>
  path === place || path.startsWith(place === '/' ? place : `${place}/`)

/**
 * `problems` without the `null` alternative of an `anyOf` check where another problem says what is wrong with the value
 * or with part of it: for a value that is there, "must be null" is no second cause.
 */
export function withoutNullBranch<P extends { path: string; message: string }>(problems: readonly P[]): P[] {
  return problems.filter(
    (problem) =>
      problem.message !== 'must be null' ||
      !problems.some((other) => other !== problem && within(other.path, problem.path)),
  )
}
