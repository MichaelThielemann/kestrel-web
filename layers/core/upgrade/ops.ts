import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CONTENT_INSTANCE_STATE } from '@michaelthielemann/kestrel-content-default'
import { DELIVERY_INSTANCE_STATE } from '@michaelthielemann/kestrel-delivery-static'
import { IMAGES_INSTANCE_STATE } from '@michaelthielemann/kestrel-images-default'
import { LINKS_INSTANCE_STATE } from '@michaelthielemann/kestrel-links-default'
import { REFERENCES_INSTANCE_STATE } from '@michaelthielemann/kestrel-references-default'
import { SITE_INSTANCE_STATE } from '@michaelthielemann/kestrel-site-default'
import { isArrayExpression, isAstNode, parseTs, stringValue, walk } from '@michaelthielemann/kestrel-upgrade/codemods'
import type { AstNode } from '@michaelthielemann/kestrel-upgrade/codemods'
import type { OpsEnv, OpsFacts, OpsModuleEntry } from '@michaelthielemann/kestrel-upgrade/plugin'
import { envBlobstore, kestrelDataDir } from '../config'
import { DEVELOPMENT_ADMIN_PASSWORD_HASH, DEVELOPMENT_MFA_KEY } from '../config/development'
import { presetDatabaseFile } from '../pipelines/config'
import { contentMigrationIds } from './contentMigrations'
import { namedExportArray, unwrapTsWrapper } from './edits'
import { featuresUnreadable, resolvedArrayValues } from './ruleHelpers'

const LOOPBACK = '127.0.0.1'
const FEATURE_FILES: readonly string[] = [join('shared', 'model.ts'), 'kestrel.config.ts']
const CONTENT_MIGRATIONS_SWITCH = 'KESTREL_MIGRATIONS'
const STORAGE_MIGRATIONS_SWITCH = 'KESTREL_STORAGE_MIGRATIONS'
const SITE_ID_HINT =
  'set KESTREL_REPLICA_SITE_ID to the name of the site the replica belongs to, one value per environment, on the app or in the configuration of the release'
const BLOBSTORE_CHOICES: ReadonlySet<string> = new Set(['s3', 'filesystem'])

const SECRET_ENV_NAMES: readonly string[] = [
  'KESTREL_ADMIN_PASSWORD_HASH',
  'KESTREL_MFA_KEY',
  'KESTREL_DEVICE_KEY',
  'KESTREL_S3_ACCESS_KEY_ID',
  'KESTREL_S3_SECRET_ACCESS_KEY',
]
const STORED_DATA_SECRET_ENV_NAMES: readonly string[] = ['KESTREL_MFA_KEY', 'KESTREL_DEVICE_KEY']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function named(node: unknown, name: string): boolean {
  return isAstNode(node) && (node.name === name || node.value === name)
}

function readsProcessEnv(args: unknown): boolean {
  if (!Array.isArray(args) || args.length === 0) return true
  const env: unknown = args[0]
  return (
    args.length === 1 &&
    isAstNode(env) &&
    env.type === 'MemberExpression' &&
    named(env.object, 'process') &&
    named(env.property, 'env')
  )
}

function readsSiteIdFromEnv(root: string): boolean {
  const path = join(root, 'kestrel.config.ts')
  if (!existsSync(path)) return false
  const calls = new Set<AstNode>()
  const withFallback = new Set<unknown>()
  walk(parseTs(readFileSync(path, 'utf8')), (node) => {
    if (node.type === 'CallExpression' && named(node.callee, 'envReplication') && readsProcessEnv(node.arguments))
      calls.add(node)
    const { left, operator, properties } = node
    if (node.type === 'LogicalExpression' && operator !== '&&' && isAstNode(left) && named(left.property, 'siteId'))
      withFallback.add(left.object)
    if (
      node.type !== 'ObjectExpression' ||
      !Array.isArray(properties) ||
      !properties.some((property) => isAstNode(property) && named(property.key, 'siteId'))
    )
      return
    for (const property of properties)
      if (isAstNode(property) && property.type === 'SpreadElement') withFallback.add(property.argument)
  })
  return [...calls].some((call) => !withFallback.has(call))
}

function dataDir(env: OpsEnv, root: string): string {
  return resolve(root, kestrelDataDir(env, root))
}

interface DeclaredFeatures {
  values: string[]
  unreadable: boolean
}

function declaredFeatures(root: string): DeclaredFeatures {
  const declared: DeclaredFeatures = { values: [], unreadable: false }
  for (const file of FEATURE_FILES) {
    const path = join(root, file)
    if (!existsSync(path)) continue
    const source = readFileSync(path, 'utf8')
    const features = namedExportArray(source, 'features')
    if (features !== undefined) declared.values.push(...resolvedArrayValues(source, features))
    if (featuresUnreadable(source)) declared.unreadable = true
  }
  return declared
}

const SHIPPED_INSTANCE_STATE: readonly string[] = [
  CONTENT_INSTANCE_STATE,
  DELIVERY_INSTANCE_STATE,
  IMAGES_INSTANCE_STATE,
  LINKS_INSTANCE_STATE,
  REFERENCES_INSTANCE_STATE,
  SITE_INSTANCE_STATE,
].flatMap((tables) => Object.keys(tables))

const INSTANCE_STATE_EXPORT = 'instanceStateTables'

const nodesOf = (value: unknown): AstNode[] => (Array.isArray(value) ? value.filter(isAstNode) : [])

function exportedInstanceState(source: string): string[] | undefined {
  const names: string[] = []
  let unreadable = false
  walk(parseTs(source), (node) => {
    if (node.type !== 'ExportNamedDeclaration') return
    if (
      nodesOf(node.specifiers).some(
        (specifier) => isAstNode(specifier.exported) && specifier.exported.name === INSTANCE_STATE_EXPORT,
      )
    )
      unreadable = true
    for (const declarator of isAstNode(node.declaration) ? nodesOf(node.declaration.declarations) : []) {
      if (!isAstNode(declarator.id) || declarator.id.name !== INSTANCE_STATE_EXPORT) continue
      const array = unwrapTsWrapper(declarator.init)
      const values =
        array !== undefined && isArrayExpression(array)
          ? nodesOf(array.elements).map((element) => stringValue(element))
          : [undefined]
      if (values.every((value) => value !== undefined)) names.push(...values)
      else unreadable = true
    }
  })
  return unreadable ? undefined : names
}

function namedInstanceState(root: string): string[] {
  return FEATURE_FILES.flatMap((file) => {
    const path = join(root, file)
    if (!existsSync(path)) return []
    const names = exportedInstanceState(readFileSync(path, 'utf8'))
    if (names === undefined) throw new Error(`${file}: instanceStateTables must be an array of string literals`)
    return names
  })
}

function blobstoreFromEnv(env: OpsEnv, root: string): OpsModuleEntry | undefined {
  const choice = env.KESTREL_BLOBSTORE
  if (choice === undefined || !BLOBSTORE_CHOICES.has(choice)) return undefined
  const blobsDir = env.KESTREL_BLOBS_DIR
  const entry = envBlobstore(
    dataDir(env, root),
    blobsDir === undefined || blobsDir === '' ? env : { ...env, KESTREL_BLOBS_DIR: resolve(root, blobsDir) },
  )
  if (!isRecord(entry.config))
    throw new Error(`kestrel.config: the blob store entry for KESTREL_BLOBSTORE=${choice} has no config object`)
  return { use: entry.use, config: entry.config }
}

/**
 * The operations facts of the project at `root` built on this layer: the environment of a local start of a copy, on
 * loopback, on the filesystem store, with storage migrations checked, content migrations applied and the public
 * development stand-ins for the admin password hash and the second-factor key, to which `KESTREL_DATABASE_FILE` and
 * `KESTREL_BLOBS_DIR` add the database copy and blob directory of that start; the ids of the content migration files,
 * when the `features` that `shared/model.ts` or `kestrel.config.ts` declare include `migrations` or cannot be read
 * statically (an element that is no string literal and no spread of an array declared in the file, or a value that is
 * no array literal); the blob store and database file a deployed environment's variables select, read from the given
 * map and resolved against `root`; the variables that hold secrets; and among them the keys that seal second factors
 * (`KESTREL_MFA_KEY`) and known devices (`KESTREL_DEVICE_KEY`, which falls back to the second-factor key), which a
 * restore compares with the backup's; `KESTREL_REPLICA_SITE_ID` as a required variable, when those `features` can be read,
 * include `replication` and `kestrel.config.ts` calls `envReplication()` or `envReplication(process.env)` without a written `siteId` to fall back on; and the tables that hold only instance state: those of every shipped
 * module and those `kestrel.config.ts` or `shared/model.ts` name in `export const instanceStateTables`, an array of
 * string literals. The answer holds no value of this process's environment.
 */
export function layerOpsFacts(root: string): OpsFacts {
  const declared = declaredFeatures(root)
  const features = declared.values
  const siteIdRequired = !declared.unreadable && features.includes('replication') && readsSiteIdFromEnv(root)
  const contentMigrations = features.includes('migrations') || declared.unreadable ? contentMigrationIds(root) : []
  return {
    localBootEnv: {
      NODE_ENV: 'production',
      HOST: LOOPBACK,
      NITRO_HOST: LOOPBACK,
      KESTREL_BLOBSTORE: 'filesystem',
      [STORAGE_MIGRATIONS_SWITCH]: 'check',
      [CONTENT_MIGRATIONS_SWITCH]: 'apply',
      KESTREL_ROBOTS_POLICY: 'disallow',
      KESTREL_ADMIN_PASSWORD_HASH: DEVELOPMENT_ADMIN_PASSWORD_HASH,
      KESTREL_MFA_KEY: DEVELOPMENT_MFA_KEY,
    },
    ...(contentMigrations.length > 0 ? { contentMigrations } : {}),
    ...(siteIdRequired ? { requiredEnv: { KESTREL_REPLICA_SITE_ID: SITE_ID_HINT } } : {}),
    blobstoreFromEnv: (env) => blobstoreFromEnv(env, root),
    databaseFile: (env) => presetDatabaseFile(dataDir(env, root), env, root),
    secretEnvNames: SECRET_ENV_NAMES,
    storedDataSecretEnvNames: STORED_DATA_SECRET_ENV_NAMES,
    instanceStateTables: [...new Set([...SHIPPED_INSTANCE_STATE, ...namedInstanceState(root)])],
  }
}
