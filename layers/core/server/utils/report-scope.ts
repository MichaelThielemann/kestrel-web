import type { AdminReports } from '../../app/types/api'

const REPORTS = {
  links: { report: 'brokenLinks', scope: 'linksReportScope' },
  references: { report: 'brokenReferences', scope: 'referencesReportScope' },
} as const satisfies Record<keyof AdminReports, { report: string; scope: string }>

interface ScopeRun {
  status: number
  result?: unknown
}

function hidesNothing(run: ScopeRun): boolean {
  const { result } = run
  return (
    run.status < 400 &&
    typeof result === 'object' &&
    result !== null &&
    'filtered' in result &&
    result.filtered === false
  )
}

/**
 * The reports whose module leaves rows out for the caller, asked of the `…ReportScope` pipeline of each composed
 * report. Anything but an answer that says nothing is filtered counts as filtered, since the list may be incomplete.
 */
export async function reportScopesOf(
  pipelines: ReadonlySet<string>,
  run: (pipeline: string) => Promise<ScopeRun>,
): Promise<AdminReports | undefined> {
  const reports: AdminReports = {}
  for (const name of ['links', 'references'] as const) {
    const { report, scope } = REPORTS[name]
    if (!pipelines.has(report)) continue
    const answer = pipelines.has(scope) ? await run(scope).catch(() => undefined) : undefined
    if (answer === undefined || !hidesNothing(answer)) reports[name] = true
  }
  return Object.keys(reports).length === 0 ? undefined : reports
}
