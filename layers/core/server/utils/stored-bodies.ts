import type { Kestrel } from '@michaelthielemann/kestrel'
import { PERSISTENCE } from '@michaelthielemann/kestrel-contracts/persistence2'
import { VALIDATE } from '@michaelthielemann/kestrel-contracts/validate'
import { bodyColumnsOf, checkStoredBodies } from '../../upgrade/blockBodies'

const BODY_TARGET = /^([a-z][a-z0-9_]*)\.body$/
const FAILED = 'blocks: the stored page bodies could not be checked against the schemas of this build'

/** What the boot check of stored page bodies reads. */
export interface StoredBodiesInput {
  /** The content model's collections (`contentTypes` of `shared/model`). */
  types: unknown
  locales: readonly string[]
  logger: {
    warn?(message: string, fields?: Record<string, unknown>): void
    error(message: string, fields?: Record<string, unknown>): void
  }
}

/**
 * Validates the stored body of every collection the running validator has a `<collection>.body` target for, in
 * every locale, with that validator, and warns once with the number of documents that do not match: the public
 * site leaves their unknown blocks out, and the admin cannot save them until they are corrected. Logs a failure of
 * the check itself and never throws. Reads nothing without a validator or without a `*.body` target.
 */
export async function warnAboutStoredBodies(
  kestrel: Pick<Kestrel, 'contracts'>,
  input: StoredBodiesInput,
): Promise<void> {
  try {
    const validator = kestrel.contracts.find(VALIDATE)
    const db = kestrel.contracts.find(PERSISTENCE)
    if (validator === undefined || db === undefined) return
    const model = { locales: input.locales, types: input.types }
    const targets = validator.targets().flatMap((target) => {
      const collection = BODY_TARGET.exec(target)?.[1]
      return collection === undefined ? [] : [{ target, collection }]
    })
    const columns = targets.flatMap(({ collection }) => bodyColumnsOf(model, collection))
    if (columns.length === 0) return
    const { documents, violations } = await checkStoredBodies(
      db,
      columns,
      (collection, body) => validator.check(`${collection}.body`, body),
      { ensure: false },
    )
    if (documents === 0) return
    const collections = [...new Set(violations.map((violation) => violation.collection))]
    input.logger.warn?.(
      `blocks: ${documents} stored document(s) hold a body that does not match the schema of this build – the public site leaves their unknown blocks out and the admin cannot save them until they are corrected; run kestrel upgrade data against a copy of the database for the list`,
      { documents, collections },
    )
  } catch (err) {
    input.logger.error(FAILED, { reason: err instanceof Error ? err.message : String(err) })
  }
}
