import { computed } from 'vue'
import { nestedRowErrorsOf, rowFieldErrors, rowMessage, scalarErrorsOf, type RowErrorMap } from '../utils/row-errors'

const NO_SCALAR_ERRORS: Record<string, string> = {}
const NO_NESTED_ERRORS: Record<string, RowErrorMap> = {}

/** The errors of each repeater row, split into the row's own alert, its scalar field errors and its nested repeater errors. */
export function useRepeaterRowErrors(rowErrors: () => RowErrorMap | undefined) {
  const scalarByRow = computed<Record<number, Record<string, string>>>(() => {
    const out: Record<number, Record<string, string>> = {}
    for (const key of Object.keys(rowErrors() ?? {})) {
      const i = Number(key)
      out[i] = scalarErrorsOf(rowFieldErrors(rowErrors()?.[i]))
    }
    return out
  })
  const nestedByRow = computed<Record<number, Record<string, RowErrorMap>>>(() => {
    const out: Record<number, Record<string, RowErrorMap>> = {}
    for (const key of Object.keys(rowErrors() ?? {})) {
      const i = Number(key)
      out[i] = nestedRowErrorsOf(rowFieldErrors(rowErrors()?.[i]))
    }
    return out
  })

  return {
    rowAlert: (i: number): string | null => rowMessage(rowErrors()?.[i]),
    rowScalarErrors: (i: number): Record<string, string> => scalarByRow.value[i] ?? NO_SCALAR_ERRORS,
    rowNestedErrors: (i: number): Record<string, RowErrorMap> => nestedByRow.value[i] ?? NO_NESTED_ERRORS,
  }
}
