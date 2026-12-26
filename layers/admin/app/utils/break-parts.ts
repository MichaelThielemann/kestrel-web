/** Splits `text` after every slash and hyphen but one at its start, after a space or after a quote, so a long path or file name can wrap at those points with a `<wbr>` between the parts. */
export const breakParts = (text: string): string[] => text.split(/(?<=[^\s„“"][/-])/)

/**
 * Splits `text` after every slash only. A hyphen is not a break point for an identifier: a `<wbr>` after it would let the
 * hyphen end a line on its own when the next piece does not fit beside it, so the browser's own break-anywhere rule wraps the rest.
 */
export const breakIdParts = (text: string): string[] => text.split(/(?<=\/)/)
