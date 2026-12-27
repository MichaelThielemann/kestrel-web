import type { TriggerConfig } from '@michaelthielemann/kestrel/defineConfig'
import type { PresetStep } from '../../module-registry'
import type { PresetContext } from '../base'
import { isRoutedCollection } from '../capabilities'
import { collectionNames, hasLocalizedField, DEFAULT_COLLECTIONS } from '../collections'
import type { PresetEntry } from '../compose'
import type { FeatureModule } from '../index'
import {
  EMIT_DUE_PIPELINE,
  resolveWorkflowDefinitions,
  transitionPipelineNames,
  WORKFLOW_DUE_EVENT,
  WORKFLOW_MODULE,
  WORKFLOW_REASSIGN_PIPELINE,
  WORKFLOW_REASSIGN_RETRY_PIPELINE,
  workflowPipelineNames,
} from '../workflow'
import type { WorkflowDefinitions } from '../workflow'

/** The author a scheduled run records its revision under; the admin names it "Schedule". */
export const WORKFLOW_SCHEDULE_AUTHOR = 'schedule'

type Steps = PresetEntry<PresetStep>[]

function collectionParts(
  collection: string,
  definitions: WorkflowDefinitions,
  context: PresetContext,
): { pipelines: Record<string, Steps>; triggers: TriggerConfig[]; patches: FeatureModule['patches'][number][] } {
  const definition = definitions[collection]
  const collections = context.collections ?? DEFAULT_COLLECTIONS
  const model = collections[collection]
  const pipelines: Record<string, Steps> = {}
  const triggers: TriggerConfig[] = []
  const patches: FeatureModule['patches'][number][] = []
  if (definition === undefined || model === undefined) return { pipelines, triggers, patches }

  const { singular, event } = collectionNames(collection)
  const names = workflowPipelineNames(collection)
  const routed = isRoutedCollection(collection, model)
  const write = (step: PresetStep): Steps =>
    routed ? [{ atomic: [step, `site.indexPath:${collection}`] }, 'site.announcePaths'] : [{ atomic: [step] }]
  const read = ['authn.requireUser', `authz.require:${collection}.manage`] as const

  pipelines[names.status] = [...read, `workflow.status:${collection}`]
  pipelines[names.history] = [...read, `workflow.history:${collection}`]
  triggers.push(
    { http: `GET /admin/${collection}/:id/workflow`, pipeline: names.status },
    { http: `GET /admin/${collection}/:id/workflow/history`, pipeline: names.history },
  )

  for (const [transition, { permission, schedulable }] of Object.entries(definition.transitions)) {
    const route = `/admin/${collection}/:id/transitions/${transition}`
    const pipeline = transitionPipelineNames(collection, transition)
    const argument = `${collection}?transition=${transition}`
    const who: PresetStep[] = ['authn.requireUser', `authz.require:${permission}`]
    pipelines[pipeline.run] = [...who, ...write(`workflow.apply:${argument}`), `events.emit:${event}.updated`]
    triggers.push({ http: `POST ${route}`, pipeline: pipeline.run })
    patches.push({
      pipeline: pipeline.run,
      steps: [`revisions.record:${collection}`],
      when: 'revisions',
      at: 'after',
      anchor: `workflow.apply:${argument}`,
    })
    if (!schedulable) continue
    pipelines[pipeline.schedule] = [...who, `workflow.schedule:${argument}`]
    pipelines[pipeline.unschedule] = [...who, `workflow.unschedule:${argument}`]
    triggers.push(
      { http: `PUT ${route}/schedule`, pipeline: pipeline.schedule },
      { http: `DELETE ${route}/schedule`, pipeline: pipeline.unschedule },
    )
  }

  pipelines[names.runScheduled] = [...write(`workflow.applyScheduled:${collection}`), `events.emit:${event}.updated`]
  triggers.push({ event: WORKFLOW_DUE_EVENT, pipeline: names.runScheduled })
  patches.push({
    pipeline: names.runScheduled,
    steps: [`revisions.record:${collection}?author=${WORKFLOW_SCHEDULE_AUTHOR}`],
    when: 'revisions',
    at: 'after',
    anchor: `workflow.applyScheduled:${collection}`,
  })

  patches.push(
    {
      pipeline: `create${singular}`,
      steps: [`workflow.guard:${collection}`],
      at: 'before',
      anchor: `content.create:${collection}`,
    },
    {
      pipeline: `update${singular}`,
      steps: [`workflow.guard:${collection}`],
      at: 'before',
      anchor: `content.update:${collection}`,
    },
    {
      pipeline: `delete${singular}`,
      steps: [`workflow.remove:${collection}`],
      at: 'after',
      anchor: `content.remove:${collection}`,
    },
  )
  if (hasLocalizedField(model)) {
    patches.push(
      {
        pipeline: `delete${singular}Translation`,
        steps: [`workflow.guard:${collection}?write=removeTranslation`],
        at: 'before',
        anchor: `content.removeTranslation:${collection}`,
      },
      {
        pipeline: `delete${singular}Translation`,
        steps: [`workflow.remove:${collection}`],
        at: 'after',
        anchor: `content.removeTranslation:${collection}`,
      },
    )
  }
  return { pipelines, triggers, patches }
}

export default function workflow(context: PresetContext): FeatureModule {
  const resolved = resolveWorkflowDefinitions(context.modules ?? [], context.collections ?? DEFAULT_COLLECTIONS)
  const definitions = resolved !== undefined && 'definitions' in resolved ? resolved.definitions : {}

  const pipelines: Record<string, Steps> = {
    [EMIT_DUE_PIPELINE]: ['workflow.emitDue'],
    [WORKFLOW_REASSIGN_PIPELINE]: ['authn.verifyUser:result.reassignTo', 'workflow.reassignActor'],
    [WORKFLOW_REASSIGN_RETRY_PIPELINE]: [
      'authn.requireUser',
      'authz.require:users.manage',
      'authn.requireAbsentUser',
      'authn.verifyUser:reassignTo',
      'workflow.reassignActor',
    ],
  }
  const triggers: TriggerConfig[] = [
    { http: 'POST /admin/users/:id/workflow/reassign', pipeline: WORKFLOW_REASSIGN_RETRY_PIPELINE },
    { event: 'user.deleted', pipeline: WORKFLOW_REASSIGN_PIPELINE },
  ]
  const patches: FeatureModule['patches'][number][] = []

  for (const collection of Object.keys(definitions)) {
    const parts = collectionParts(collection, definitions, context)
    Object.assign(pipelines, parts.pipelines)
    triggers.push(...parts.triggers)
    patches.push(...parts.patches)
  }
  return { modules: [WORKFLOW_MODULE], pipelines, patches, triggers }
}
