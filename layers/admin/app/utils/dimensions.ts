/** A width and a height as the admin writes them, never broken across two lines. */
export const formatDimensions = (width: number | string, height: number | string): string =>
  `${width}\u00a0×\u00a0${height}`
