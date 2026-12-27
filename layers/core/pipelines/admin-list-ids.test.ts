import { describe, expect, it } from 'vitest'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { collectionPipelines } from './collections'
import { workingCopyPatches } from './features/workingCopies'
import { syntheticContentTypes } from './__fixtures__/synthetic-collections'

const multi = Object.entries(syntheticContentTypes).filter(
  ([name, model]) => model.kind === 'multi' && name !== 'settings',
)

describe('the admin list of a collection', () => {
  it('takes the ids of the entries to answer', () => {
    expect(multi.length).toBeGreaterThan(0)
    for (const [name, model] of multi) {
      const { listAll, list } = collectionPipelines(name, model) as {
        listAll?: { steps: Parameters<typeof pipelineSteps>[0] }
        list?: { steps: Parameters<typeof pipelineSteps>[0] }
      }
      expect(pipelineSteps(listAll?.steps ?? [])).toContain(`content.list:${name}?filter=id`)
      expect(pipelineSteps(list?.steps ?? []).some((step) => step.includes('filter='))).toBe(false)
    }
  })

  it('is what the patches and the list of working copies are built on', () => {
    expect(workingCopyPatches('blog').find((patch) => patch.pipeline === 'listAllBlog')).toMatchObject({
      anchor: 'content.list:blog?filter=id',
    })
  })
})
