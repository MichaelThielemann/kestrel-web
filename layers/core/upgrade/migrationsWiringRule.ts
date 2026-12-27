import type { Rule } from '@michaelthielemann/kestrel-upgrade/plugin'
import { migrationsNotWired } from '../server/utils/migrations-wiring'
import { contentMigrationFiles } from './contentMigrations'
import { docsAnchor } from './ruleHelpers'

const RULE = 'migrations/wiring'

/**
 * Migration files in the project's migrations directory while the `kestrel-migrations-default` entry of
 * `kestrel.config.ts` lists no migration: the start refuses to boot in that case.
 */
export const migrationsWiringRule: Rule = {
  id: RULE,
  since: '4.0.0',
  check(ctx) {
    const message = migrationsNotWired(ctx.project.input.config.modules, contentMigrationFiles(ctx.root))
    if (message === undefined) return []
    return [
      {
        id: RULE,
        rule: RULE,
        severity: 'error',
        tier: 'source',
        where: { module: '@michaelthielemann/kestrel-migrations-default', file: ctx.project.configFile },
        message,
        suggestion:
          'pass the list from #kestrel/migrations to the migrations module entry, or remove the files the project does not run',
        fix: { kind: 'manual' },
        docs: docsAnchor('migrations-wiring'),
      },
    ]
  },
}
