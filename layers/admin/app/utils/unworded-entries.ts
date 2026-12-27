import type { ApiFieldError, ApiSchemaProblem } from '#kestrel-admin/types/api'
import { schemaMessageProblem } from './schema-messages'

/** The entries of a refusal the admin has no words for and `message` does not repeat, each as the server wrote it: a text for who manages the system, never for a sentence. */
export function unwordedEntries(
  fields: readonly Pick<ApiFieldError, 'field' | 'message'>[],
  problems: readonly ApiSchemaProblem[],
  message: string,
): string[] {
  const unsaid = (text: string) => schemaMessageProblem(text) === null && !(message && message.includes(text))
  return [
    ...fields.filter((entry) => unsaid(entry.message)).map((entry) => `${entry.field}: ${entry.message}`),
    ...problems.filter((problem) => unsaid(problem.message)).map((problem) => `${problem.path} ${problem.message}`),
  ]
}
