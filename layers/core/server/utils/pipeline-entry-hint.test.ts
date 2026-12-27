import { describe, expect, it } from 'vitest'
import { KestrelBootError } from '@michaelthielemann/kestrel'
import { pipelineEntryHint, withPipelineEntryHint } from './pipeline-entry-hint'

describe('pipelineEntryHint', () => {
  it('points a trigger on an unknown pipeline at pipelines/index.ts and the restart', () => {
    const hint = pipelineEntryHint('kestrel', 'unknown-trigger-pipeline') ?? ''
    expect(hint).toContain('pipelines/index.ts')
    expect(hint).toContain('pipelines')
    expect(hint).toContain('restart')
  })

  it('answers nothing for any other code and for the same code of another owner', () => {
    expect(pipelineEntryHint('kestrel', 'duplicate-route')).toBeUndefined()
    expect(pipelineEntryHint('kestrel', undefined)).toBeUndefined()
    expect(pipelineEntryHint('authz/roles', 'unknown-trigger-pipeline')).toBeUndefined()
  })
})

describe('withPipelineEntryHint', () => {
  it('appends the hint to the boot error and keeps its module and code', () => {
    const err = new KestrelBootError(
      'kestrel',
      'trigger references unknown pipeline "greet"',
      'unknown-trigger-pipeline',
    )
    const hinted = withPipelineEntryHint(err)
    if (!(hinted instanceof KestrelBootError)) throw new Error('expected a boot error')
    expect(hinted.module).toBe('kestrel')
    expect(hinted.code).toBe('unknown-trigger-pipeline')
    expect(hinted.reason).toContain('trigger references unknown pipeline "greet"')
    expect(hinted.reason).toContain('pipelines/index.ts')
  })

  it('returns any other error unchanged', () => {
    const other = new KestrelBootError(
      'kestrel',
      'http triggers for pipelines "a" and "b" both resolve to "GET /x"',
      'duplicate-route',
    )
    expect(withPipelineEntryHint(other)).toBe(other)
    const plain = new Error('boom')
    expect(withPipelineEntryHint(plain)).toBe(plain)
  })
})
