const REDIRECTED = /(\/\S*) responded 30\d\b/

/** The public path a stored delivery error names as answered with a redirect, so the page is not shown at its own address; `undefined` for any other error. */
export function redirectedAddress(error: string | null | undefined): string | undefined {
  return error === null || error === undefined ? undefined : REDIRECTED.exec(error)?.[1]
}
