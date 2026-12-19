/** Splits `text` after every slash and hyphen, so a long path or file name can wrap at those points with a `<wbr>` between the parts. */
export const breakParts = (text: string): string[] => text.split(/(?<=[/-])/)
