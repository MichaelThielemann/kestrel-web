const ALIASES: Readonly<Record<string, string>> = {
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'image/x-png': 'image/png',
  'application/x-pdf': 'application/pdf',
}

function essence(type: string): string {
  const bare = (type.split(';')[0] ?? '').trim().toLowerCase()
  return ALIASES[bare] ?? bare
}

/**
 * Whether the type a browser reports for a chosen file is certainly not the stored one. A file whose type the browser
 * does not know, or one that names the same type under another spelling, is never reported: the server decides by the bytes.
 */
export function certainlyOtherType(stored: string, chosen: string): boolean {
  const reported = essence(chosen)
  return reported !== '' && reported !== 'application/octet-stream' && reported !== essence(stored)
}
