import type { WorkflowDefinitions } from '#kestrel/pipelines'
import { liveWriteRule, resolveWorkflowDefinitions, workingCopiesOf } from '#kestrel/pipelines'
import type { ContentType } from '../../collections-ui'

/** The workflow definitions of the booted configuration: those of the `workflow` module entry in `modules`, none without the entry. */
export function workflowsOf(
  modules: readonly { use: string; config?: unknown }[],
  types: Record<string, ContentType>,
): WorkflowDefinitions | undefined {
  const resolved = resolveWorkflowDefinitions(modules, types)
  return resolved === undefined || 'problem' in resolved ? undefined : resolved.definitions
}

/** For each collection that keeps working copies, whether applying one needs a second person, as the live transitions' `notBy` conditions say. */
export function workingCopyRulesOf(
  modules: readonly { use: string; config?: unknown }[],
  types: Record<string, ContentType>,
): Record<string, { fourEyes: boolean }> {
  const rules: Record<string, { fourEyes: boolean }> = {}
  for (const name of workingCopiesOf(modules)) {
    const rule = liveWriteRule(modules, types, name)
    rules[name] = { fourEyes: rule !== undefined && 'distinctEditor' in rule && rule.distinctEditor }
  }
  return rules
}
