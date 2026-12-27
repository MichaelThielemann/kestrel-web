import { dataFilePath, type DataFile } from '@michaelthielemann/kestrel-delivery-static/data-format'
import type { MissingDataCode } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import { apiErrorCode, apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { parseDataFile } from './collection-items'

/** A collection the site has no data of, by its wiring or by the language asked for and not for a data source that is down; `code` tells which. */
export class MissingDataError extends Error {
  constructor(
    public readonly code: MissingDataCode,
    message: string,
    cause?: unknown,
  ) {
    super(message, { cause })
    this.name = 'MissingDataError'
  }
}

const quoted = (names: readonly string[]): string => names.map((name) => JSON.stringify(name)).join(', ')

function missingData(
  name: string,
  locale: string,
  locales: readonly string[],
  path: string,
  cause?: unknown,
): MissingDataError {
  if (locales.length > 0 && !locales.includes(locale)) {
    return new MissingDataError(
      'ERR_DATA_LOCALE',
      `the site has no language ${JSON.stringify(locale)}, its languages are ${quoted(locales)} (fix: name one of them in the option locale of useCollectionData('${name}'))`,
      cause,
    )
  }
  if (cause !== undefined && apiErrorCode(cause) === 'NOT_FOUND') {
    return new MissingDataError(
      'ERR_DATA_COLLECTION',
      `delivery-static publishes no data files of ${JSON.stringify(name)} (fix: name ${JSON.stringify(name)} in shared/data.ts and pass the file to presetModuleConfig() and definePreset() as data)`,
      cause,
    )
  }
  return new MissingDataError(
    'ERR_DATA_ROUTE',
    `nothing answers GET ${path} with a data file (fix: compose the pipeline "serveData", and let no route or middleware of the project answer below /_data)`,
    cause,
  )
}

/**
 * Reads the parts of the collection `name` in the language `locale` while the server renders a page. The server answers
 * them from the database, so a first part it does not have was never published: that rejects with a
 * {@link MissingDataError}. A further part that is gone is `null`, since the collection shrank between two reads.
 */
export function servedDataReader(
  name: string,
  locale: string,
  locales: readonly string[],
  request: (path: string) => Promise<unknown>,
): (part: number) => Promise<DataFile | null> {
  return async (part) => {
    const path = dataFilePath(name, locale, part)
    const answer = await request(path).catch((error: unknown) => {
      if (apiErrorStatus(error) !== 404) throw error
      if (part > 1) return null
      throw missingData(name, locale, locales, path, error)
    })
    const file = parseDataFile(typeof answer === 'object' && answer !== null ? { ...answer } : null)
    if (file === null && part === 1) throw missingData(name, locale, locales, path)
    return file
  }
}
