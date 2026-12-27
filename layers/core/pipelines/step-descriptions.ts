import { stepPrefix, type ModuleDefinition, type StepDescription } from '@michaelthielemann/kestrel/defineModule'

type Descriptions = ReturnType<NonNullable<ModuleDefinition['describe']>>

function descriptionsOf(definition: Pick<ModuleDefinition, 'describe'>): Descriptions {
  try {
    return definition.describe?.(undefined) ?? {}
  } catch {
    return {}
  }
}

/**
 * Reads the description of a step spec before the boot, as the module in `definitions` that has the step declares it.
 * Answers `undefined` for a step none of them declares, and for a module that describes its steps only once it is set up.
 */
export function declaredStepDescriptions(
  definitions: readonly Pick<ModuleDefinition, 'name' | 'describe'>[],
): (spec: string) => StepDescription | undefined {
  const byStep = new Map<string, Descriptions[string]>(
    definitions.flatMap((definition) =>
      Object.entries(descriptionsOf(definition)).map(
        ([step, description]) => [`${stepPrefix(definition.name)}.${step}`, description] as const,
      ),
    ),
  )
  return (spec) => {
    const colon = spec.indexOf(':')
    const description = byStep.get(colon === -1 ? spec : spec.slice(0, colon))
    if (typeof description !== 'function') return description
    try {
      return description(colon === -1 ? '' : spec.slice(colon + 1))
    } catch {
      return undefined
    }
  }
}
