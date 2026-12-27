import { existsSync, readFileSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import {
  isAstNode,
  objectProperty,
  parseTs,
  propertyKeyName,
  stringValue,
  walk,
} from '@michaelthielemann/kestrel-upgrade/codemods'
import type { AstNode } from '@michaelthielemann/kestrel-upgrade/codemods'
import { MIGRATIONS_DIR_DEFAULT, listMigrationFiles } from '../modules/migrations/scan'
import { unwrapTsWrapper } from './edits'

function plainTemplateText(node: AstNode): string | undefined {
  if (
    node.type !== 'TemplateLiteral' ||
    !Array.isArray(node.expressions) ||
    node.expressions.length > 0 ||
    !Array.isArray(node.quasis) ||
    node.quasis.length !== 1
  )
    return undefined
  const quasi: unknown = node.quasis[0]
  const value = isAstNode(quasi) ? quasi.value : undefined
  const cooked: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, 'cooked') : undefined
  return typeof cooked === 'string' ? cooked : undefined
}

/** The `kestrel.migrationsDir` of the project's `nuxt.config.ts`, relative to the root; the default directory without one. */
export function configuredMigrationsDir(root: string): string {
  const path = join(root, 'nuxt.config.ts')
  if (!existsSync(path)) return MIGRATIONS_DIR_DEFAULT
  let dir: string | undefined
  walk(parseTs(readFileSync(path, 'utf8')), (node) => {
    if (node.type !== 'ObjectProperty' || propertyKeyName(node) !== 'migrationsDir') return
    const value = unwrapTsWrapper(node.value)
    const text = value === undefined ? undefined : (stringValue(value) ?? plainTemplateText(value))
    if (text === undefined) throw new Error(`${relative(root, path)}: kestrel.migrationsDir must be a string literal`)
    dir = text
  })
  return dir ?? MIGRATIONS_DIR_DEFAULT
}

function defaultExportObject(program: AstNode): AstNode | undefined {
  let found: AstNode | undefined
  walk(program, (node) => {
    if (node.type !== 'ExportDefaultDeclaration' || !isAstNode(node.declaration)) return
    const declaration = node.declaration
    if (declaration.type === 'ObjectExpression') found = declaration
    else if (
      declaration.type === 'CallExpression' &&
      Array.isArray(declaration.arguments) &&
      isAstNode(declaration.arguments[0]) &&
      declaration.arguments[0].type === 'ObjectExpression'
    )
      found = declaration.arguments[0]
  })
  return found
}

function migrationId(file: string, root: string): string {
  const object = defaultExportObject(parseTs(readFileSync(file, 'utf8')))
  const idNode = object === undefined ? undefined : objectProperty(object, 'id')
  const id = idNode === undefined ? undefined : stringValue(idNode)
  if (id === undefined || id === '')
    throw new Error(
      `${relative(root, file)}: the id of the migration must be a string literal in the default export of ${basename(file)}`,
    )
  return id
}

/** The content migration files of the project at `root`, in file name order. */
export function contentMigrationFiles(root: string): string[] {
  return listMigrationFiles(resolve(root, configuredMigrationsDir(root)))
}

/** The ids of the content migration files of the project at `root`, in file name order. */
export function contentMigrationIds(root: string): string[] {
  return contentMigrationFiles(root).map((file) => migrationId(file, root))
}
