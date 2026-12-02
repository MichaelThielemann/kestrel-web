const ID = /(?<![0-9a-f-])(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{12})(?![0-9a-f-])/

/** The run or request id a stored delivery error names, for a support request; `undefined` when it names none. */
export function deliveryReference(error: string | null | undefined): string | undefined {
  return error === null || error === undefined ? undefined : ID.exec(error)?.[0]
}
