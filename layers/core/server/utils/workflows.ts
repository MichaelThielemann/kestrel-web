import type { WorkflowDefinitions } from "#kestrel/pipelines";
import { resolveWorkflowDefinitions } from "#kestrel/pipelines";
import type { ContentType } from "../../collections-ui";

/** The workflow definitions of the booted configuration: those of the `workflow` module entry in `modules`, none without the entry. */
export function workflowsOf(modules: readonly { use: string; config?: unknown }[], types: Record<string, ContentType>): WorkflowDefinitions | undefined {
  const resolved = resolveWorkflowDefinitions(modules, types);
  return resolved === undefined || "problem" in resolved ? undefined : resolved.definitions;
}
