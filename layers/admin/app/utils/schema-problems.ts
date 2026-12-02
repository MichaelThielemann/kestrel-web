import type { ApiErrorDetails, ApiSchemaProblem } from '#kestrel-admin/types/api'

/**
 * The `details.problems` of an answer refused by the JSON-schema check of `target` (`<collection>.<field>`), as
 * the check's step names it; `null` when another step refused it or the answer carries no problems.
 */
export function schemaProblemsOf(failure: { step?: string, details?: ApiErrorDetails }, target: string): ApiSchemaProblem[] | null {
  const problems = failure.details?.problems
  if (failure.step !== `validate.check:${target}` || !Array.isArray(problems) || problems.length === 0) return null
  return problems.filter((problem) => typeof problem?.path === 'string' && typeof problem.message === 'string')
}
