import { describe, expect, it } from 'vitest'
import type { DataFile } from '@michaelthielemann/kestrel-delivery-static/data-format'
import { errorCode } from '#kestrel-core/app/utils/source-error'
import { requestFailure } from './render-problems'
import { MissingDataError, servedDataReader } from './served-data'

const FILE: DataFile = {
  version: 1,
  collection: 'team',
  locale: 'de',
  total: 1,
  files: 1,
  revision: 'r1',
  items: [{ id: 'ada', name: 'Ada' }],
}
const answered = (status: number, data?: unknown) =>
  Object.assign(new Error(`[GET] "/_data/team/de.json": ${status}`), {
    status,
    statusCode: status,
    data,
    options: {},
    response: { status, headers: new Headers() },
  })
const reader = (answer: unknown, locale = 'de', asked: string[] = []) =>
  servedDataReader('team', locale, ['de', 'en'], (path) => {
    asked.push(path)
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)
  })
const thrown = (read: Promise<unknown>): Promise<unknown> =>
  read.then(
    () => {
      throw new Error('expected the read to fail')
    },
    (error: unknown) => error,
  )

describe('the data files of a collection read while the server renders a page', () => {
  it('reads the part it is asked for', async () => {
    const asked: string[] = []
    const read = reader(FILE, 'de', asked)
    expect(await read(1)).toEqual(FILE)
    await read(2)
    expect(asked).toEqual(['/_data/team/de.json', '/_data/team/de.2.json'])
  })

  it('names why the site has no file when the answer is 404, each cause by a code of its own and with its fix', async () => {
    const refused = answered(404, {
      error: 'delivery.readData: no data file of this name',
      code: 'NOT_FOUND',
      retryable: false,
    })
    const failures = await Promise.all(
      [
        reader(refused)(1),
        reader(refused, 'fr')(1),
        reader(answered(404, { statusCode: 404, statusMessage: 'Not Found' }))(1),
        reader('<!DOCTYPE html>')(1),
      ].map(thrown),
    )
    for (const failure of failures) expect(failure).toBeInstanceOf(MissingDataError)
    expect(failures.map(errorCode)).toEqual([
      'ERR_DATA_COLLECTION',
      'ERR_DATA_LOCALE',
      'ERR_DATA_ROUTE',
      'ERR_DATA_ROUTE',
    ])
    expect(failures.map(requestFailure)).toEqual([
      'delivery-static publishes no data files of "team" (fix: name "team" in shared/data.ts and pass the file to presetModuleConfig() and definePreset() as data)',
      'the site has no language "fr", its languages are "de", "en" (fix: name one of them in the option locale of useCollectionData(\'team\'))',
      'nothing answers GET /_data/team/de.json with a data file (fix: compose the pipeline "serveData", and let no route or middleware of the project answer below /_data)',
      'nothing answers GET /_data/team/de.json with a data file (fix: compose the pipeline "serveData", and let no route or middleware of the project answer below /_data)',
    ])
  })

  it('takes a further part that is gone for one of an older export', async () => {
    expect(await reader(answered(404))(2)).toBeNull()
  })

  it('hands on any other failure as it is', async () => {
    const down = answered(503, { error: 'the database does not answer', code: 'UNAVAILABLE', retryable: true })
    expect(await thrown(reader(down)(1))).toBe(down)
    expect(errorCode(down)).toBe('HTTP 503')
    expect(await thrown(reader(down)(2))).toBe(down)
  })
})
