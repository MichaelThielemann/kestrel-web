import { join, relative } from 'node:path'
import type { Finding, SourceRule } from '@michaelthielemann/kestrel-upgrade/plugin'
import { docsAnchor, lineOf, sourceFilesUnder } from './ruleHelpers'

const SOURCE_FILE = /\.(ts|mts|js|mjs)$/
const CALLS = /(?<![\w$])(projectStatusFilterFailure|statusFilterWarning)(?![\w$])/g

/** Project code under `server/` that names `projectStatusFilterFailure` or `statusFilterWarning`, which the layer's `server/utils` no longer provides since 4.0. */
export const statusFilterFailureRule: SourceRule = {
  id: 'server/status-filter-failure',
  since: '4.0.0',
  needs: 'source',
  check(ctx) {
    const files = sourceFilesUnder(join(ctx.root, 'server'), SOURCE_FILE)
    const findings: Finding[] = []
    for (const file of files) {
      const source = ctx.readFile(file)
      if (source === undefined) continue
      const calls = [...source.matchAll(CALLS)].map(
        (match) => `${match[1] ?? ''} at line ${lineOf(source, match.index)}`,
      )
      if (calls.length === 0) continue
      const relativeFile = relative(ctx.root, file)
      findings.push({
        id: `server/status-filter-failure:${relativeFile}`,
        rule: 'server/status-filter-failure',
        severity: 'error',
        tier: 'source',
        where: { file },
        message: `${relativeFile} calls ${calls.join(', ')}, which the layer no longer provides`,
        suggestion:
          'call projectStatusFilter() with the names of the pipelines an HTTP trigger reaches; its failure also covers the pipelines of your own, which no longer warn but fail',
        fix: { kind: 'manual' },
        docs: docsAnchor('server-status-filter-failure'),
      })
    }
    return findings
  },
}
