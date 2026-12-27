import { describe, expect, it } from 'vitest'
import { richtextOptionsProblem } from './richtext-options'

describe('richtextOptionsProblem', () => {
  it('accepts absent options, an empty object and valid lists', () => {
    for (const options of [
      undefined,
      null,
      {},
      { headings: [] },
      { formats: [] },
      { headings: [2, 3], formats: ['bold', 'link', 'horizontalRule'] },
    ]) {
      expect(richtextOptionsProblem(options)).toBeUndefined()
    }
  })

  it('names an unknown format, such as a capitalised one, and lists the known ones', () => {
    const problem = richtextOptionsProblem({ formats: ['bold', 'Bold'] })
    expect(problem).toContain('"Bold"')
    expect(problem).toContain('bulletList')
  })

  it('names an unknown heading level', () => {
    expect(richtextOptionsProblem({ headings: [2, 7] })).toContain('7')
    expect(richtextOptionsProblem({ headings: ['2'] })).toContain('"2"')
  })

  it('rejects a list that is not an array and options that are not an object', () => {
    expect(richtextOptionsProblem({ headings: 'h2' })).toContain('"headings" must be an array')
    expect(richtextOptionsProblem({ formats: 'bold' })).toContain('"formats" must be an array')
    expect(richtextOptionsProblem('bold')).toContain('must be an object')
    expect(richtextOptionsProblem(['bold'])).toContain('must be an object')
  })
})
