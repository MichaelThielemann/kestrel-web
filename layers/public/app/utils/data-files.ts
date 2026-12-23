import type { DataFile } from '@michaelthielemann/kestrel-delivery-static/data-format'
import { parseDataFile } from './collection-items'
import { exportedFileAt, isFreshFile, jsonObject, loadExportedFile, releaseExportedFile, type ExportedFile } from './exported-file'

const heldFiles = new WeakMap<object, Map<string, ExportedFile<DataFile>>>()

/** Reads the data files of a site in the browser and keeps them for the tab, for all readers of one app together. */
export interface DataFileReader {
  /** The data file at a path from the root of the site, such as `/_data/team/de.json`; `null` when the site serves none. `renew` fetches one that is held already. */
  read: (path: string, renew?: boolean) => Promise<DataFile | null>
  /** Ends the requests nobody else waits for. */
  release: () => void
}

/** A reader for one user of the data files of `app`, whose pages lie below `baseURL`. */
export function dataFileReader(app: object, baseURL: string): DataFileReader {
  const files = heldFiles.get(app) ?? new Map<string, ExportedFile<DataFile>>()
  heldFiles.set(app, files)
  const user = Symbol('data-files')
  const used = new Set<ExportedFile<DataFile>>()
  return {
    async read(path, renew = false) {
      const url = `${baseURL.replace(/\/+$/, '')}${path}`
      const file = exportedFileAt(files, url)
      used.add(file)
      if (renew || !isFreshFile(file)) {
        await loadExportedFile(file, url, user, (text, known) => {
          const read = parseDataFile(jsonObject(text))
          return known && read?.revision === known.revision ? known : read
        })
      }
      return file.data ?? null
    },
    release() {
      for (const file of used) releaseExportedFile(file, user)
      used.clear()
    },
  }
}
