import type { Kestrel } from "@michaelthielemann/kestrel";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { PERSISTENCE } from "@michaelthielemann/kestrel-contracts/persistence";
import { createValidator } from "@michaelthielemann/kestrel-validate-jsonschema/impl";
import { BODY_CHECK_LIMITS, blockBodyColumns, checkStoredBodies } from "../../upgrade/blockBodies";
import type { SchemaBundle } from "./bundled-schemas";

const BODY_SCHEMA = "pages.body";
const FAILED = "blocks: the stored page bodies could not be checked against the block schema of this build";

function schemaSource(schema: unknown): string | Record<string, unknown> {
  if (typeof schema === "string") return schema;
  if (typeof schema === "object" && schema !== null && !Array.isArray(schema)) return Object.fromEntries(Object.entries(schema));
  throw new Error(`the bundled ${BODY_SCHEMA} schema is neither a path nor an object`);
}

/** What the boot check of stored page bodies reads. */
export interface StoredBodiesInput {
  /** The schemas the build bundled (`#kestrel/schemas`); without `pages.body` there is nothing to check against. */
  bundle: SchemaBundle;
  /** The content model's collections (`contentTypes` of `shared/model`). */
  types: unknown;
  locales: readonly string[];
  /** The directory a schema path of the bundle is relative to. */
  root: string;
  logger: { warn?(message: string, fields?: Record<string, unknown>): void; error(message: string, fields?: Record<string, unknown>): void };
}

/**
 * Validates the stored body of `pages` and of every mounted collection without its own bundled schema against the
 * bundled `pages.body` schema, and warns once with the number of documents that do not match: the public site
 * leaves their unknown blocks out, and the admin cannot save them until they are corrected. Logs a failure of the
 * check itself and never throws. Returns without reading anything when the bundle has no `pages.body`.
 */
export async function warnAboutStoredBodies(kestrel: Pick<Kestrel, "contracts">, input: StoredBodiesInput): Promise<void> {
  const schema = input.bundle.schemas[BODY_SCHEMA];
  if (schema === undefined) return;
  try {
    const db = kestrel.contracts.find(PERSISTENCE);
    if (db === undefined) return;
    const columns = blockBodyColumns({ locales: input.locales, types: input.types }, (collection) => `${collection}.body` in input.bundle.schemas);
    if (columns.length === 0) return;
    const validator = await createValidator({ schemas: { [BODY_SCHEMA]: schemaSource(schema) }, ...BODY_CHECK_LIMITS }, input.root, silentLogger);
    try {
      const { documents, violations } = await checkStoredBodies(db, columns, (body) => validator.check(BODY_SCHEMA, body), { ensure: false });
      if (documents === 0) return;
      const collections = [...new Set(violations.map((violation) => violation.collection))];
      input.logger.warn?.(
        `blocks: ${documents} stored document(s) hold a body that does not match the block schema of this build – the public site leaves their unknown blocks out and the admin cannot save them until they are corrected; run kestrel upgrade data against a copy of the database for the list`,
        { documents, collections },
      );
    } finally {
      validator.close();
    }
  } catch (err) {
    input.logger.error(FAILED, { reason: err instanceof Error ? err.message : String(err) });
  }
}
